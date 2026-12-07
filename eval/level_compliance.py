"""How well the AI replies kept to the learner's level, per language and level (FR-CHAT-07).

Answers the supervisor's question "how do we know the AI follows each certificate and level?"
with what the app actually recorded. Every AI reply is stored with the level checker's verdict
(``level_check``): ok (in level first time), retried (in level after a retry), fallback (still
out of level, so replaced by an authored in-level line), glossed, reported (English: checked,
not changed) or off (Korean: no licensed TOPIK list, L-51). See docs/level-control.md.

Reads the conversations in the database configured in backend/.env. Only the verdicts and
counts are read; no message text leaves the database and only aggregates are written.

Usage (backend venv, repository root):
  python eval/level_compliance.py [--since YYYY-MM-DD]
Output: eval/results/level_compliance.csv
"""

import argparse
import csv
import datetime as dt
import math
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
RESULTS = REPO / "eval" / "results"
OUTCOMES = ["ok", "retried", "fallback", "glossed", "reported", "off"]


def wilson(successes: int, n: int, z: float = 1.96) -> tuple[float | None, float | None]:
    """95% Wilson score interval for a proportion."""
    if n == 0:
        return None, None
    p = successes / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return round(centre - half, 3), round(centre + half, 3)


def summarise(replies: list[tuple]) -> list[dict]:
    """replies: (language, level, level_check, words still above the level[, model]) per reply.

    Grouped by model too, so the laptop (local model) and the hosted demo (Groq) stay apart.
    """
    groups: dict[tuple[str, str, str], Counter] = defaultdict(Counter)
    for language, level, verdict, left, *rest in replies:
        counts = groups[(language, level, rest[0] if rest else "")]
        counts[verdict] += 1
        counts["n"] += 1
        if verdict == "reported" and left == 0:
            counts["reported_clean"] += 1
    rows = []
    for (language, level, model), c in sorted(groups.items()):
        n = c["n"]
        # What the model wrote by itself, before any retry or replacement.
        first_try = c["ok"] + c["reported_clean"]
        judged = n - c["off"]
        # What the learner was shown: in level unless a reply was glossed or only reported.
        shown = c["ok"] + c["retried"] + c["fallback"] + c["reported_clean"]
        low, high = wilson(first_try, judged)
        rows.append(
            {
                "language": language,
                "level": level,
                "model": model,
                "replies": n,
                **{o: c[o] for o in OUTCOMES},
                "model_in_level_first_try": round(first_try / judged, 3) if judged else "",
                "first_try_ci95": f"{low}-{high}" if judged else "",
                "shown_in_level": round(shown / judged, 3) if judged else "",
            }
        )
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--since", type=dt.date.fromisoformat)
    args = parser.parse_args()

    sys.path.insert(0, str(REPO / "backend"))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    import django

    django.setup()
    from dialogue.models import Conversation

    conversations = Conversation.objects.only("language", "transcript", "created_at")
    if args.since:
        conversations = conversations.filter(created_at__date__gte=args.since)
    replies = []
    for conversation in conversations.iterator():
        for m in conversation.transcript:
            if m.get("role") == "assistant" and m.get("level_check"):
                left = len(m.get("out_of_level") or [])
                level = m.get("level") or ""
                model = m.get("model") or ""
                replies.append((conversation.language, level, m["level_check"], left, model))
    rows = summarise(replies)
    RESULTS.mkdir(parents=True, exist_ok=True)
    out = RESULTS / "level_compliance.csv"
    fields = ["language", "level", "model", "replies", *OUTCOMES, "model_in_level_first_try",
              "first_try_ci95", "shown_in_level"]  # fmt: skip
    with out.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(replies)} AI replies -> {out}")
    for row in rows:
        print(row)


if __name__ == "__main__":
    main()

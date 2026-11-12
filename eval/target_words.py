"""Memory-aware chat: compliance and recall after exposure (FR-CHAT-05).

1. Compliance: the share of free-chat replies, asked to reuse target words, that used
   at least one (``targets_used`` stored with each reply).
2. Recall after exposure (observational): for every review of a card in the Review
   state, was the word used by the chat partner since the card's previous review?
   Recall (not rated Again) is compared between exposed and not-exposed reviews,
   each with a 95% Wilson interval and n.

This is not a controlled experiment: learners who chat more may also revise more.
It is reported as an association, next to the controlled scheduler comparison
(NFR-EVAL-02). Pooled, no learner identified.

Usage (backend venv):  python eval/target_words.py
Output: eval/results/target_words.csv
"""

import csv
import datetime as dt
import os
import sys
from bisect import bisect_left
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
RESULTS = REPO / "eval" / "results"
sys.path.insert(0, str(REPO / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from dashboard.stats import wilson_interval  # noqa: E402
from dialogue.models import Conversation  # noqa: E402
from learning.models import Card, ReviewLog  # noqa: E402


def exposures():
    """{(user_id, word): sorted [times the partner used it]} and compliance counts."""
    seen = defaultdict(list)
    asked = used = 0
    for user_id, transcript in Conversation.objects.filter(mode="chat").values_list(
        "user_id", "transcript"
    ):
        for entry in transcript or []:
            if entry.get("role") != "assistant" or not entry.get("targets"):
                continue
            asked += 1
            words = entry.get("targets_used") or []
            used += bool(words)
            at = dt.datetime.fromisoformat(entry["created_at"])
            for word in words:
                seen[(user_id, word)].append(at)
    for times in seen.values():
        times.sort()
    return seen, asked, used


def recall_by_exposure(seen):
    groups = {"exposed": [0, 0], "not_exposed": [0, 0]}  # [n, recalled]
    logs = (
        ReviewLog.objects.filter(state_before=Card.State.REVIEW)
        .select_related("card__item")
        .order_by("card_id", "reviewed_at")
    )
    previous = {}
    for log in logs:
        word = log.card.item.content.get("expression", "")
        since = previous.get(log.card_id)
        previous[log.card_id] = log.reviewed_at
        if since is None:
            continue
        times = seen.get((log.user_id, word), [])
        i = bisect_left(times, since)
        exposed = i < len(times) and times[i] <= log.reviewed_at
        group = groups["exposed" if exposed else "not_exposed"]
        group[0] += 1
        group[1] += log.rating != ReviewLog.Rating.AGAIN
    return groups


def main():
    seen, asked, used = exposures()
    groups = recall_by_exposure(seen)
    today = dt.date.today().isoformat()
    rows = [
        {
            "measure": "compliance",
            "group": "replies asked to use targets",
            "n": asked,
            "rate": round(used / asked, 4) if asked else "",
            "ci_low": "",
            "ci_high": "",
            "date": today,
        }
    ]
    for name, (n, recalled) in groups.items():
        interval = wilson_interval(recalled, n)
        rows.append(
            {
                "measure": "recall_next_review",
                "group": name,
                "n": n,
                "rate": round(recalled / n, 4) if n else "",
                "ci_low": round(interval[0], 4) if interval else "",
                "ci_high": round(interval[1], 4) if interval else "",
                "date": today,
            }
        )
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / "target_words.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    for row in rows:
        print(row)


if __name__ == "__main__":
    main()

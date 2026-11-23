"""Build the JLPT fine-tuning dataset from the teacher model's raw output (FR-CHAT-08).

Runs on the laptop with the project's own checks, so the data is filtered by exactly the
code that guards the app (ADR-019): the language filter (L-14), the level checker and the
grammar-JSON parser (ADR-004).

    python training/build_dataset.py words
        Write training/data/jlpt_words.json (upload it with the notebook, Part A).
    python training/build_dataset.py build training/data/raw/raw.jsonl
        Filter, split by topic and write train.jsonl, val.jsonl,
        eval/data/level_prompts.jsonl, training/review/review_sample.csv and stats.json.
    python training/build_dataset.py review training/review/review_sample.csv
        After you fill the "ok" column (y/n): record the review and drop rejected examples.

No participant data is read or written; every line comes from the teacher model.
Run from the repository root with the signed venv (``python -m`` not needed).
"""

from __future__ import annotations

import argparse
import collections
import csv
import json
import os
import re
import sys
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "training" / "data"
REVIEW = ROOT / "training" / "review"
EVAL_PROMPTS = ROOT / "eval" / "data" / "level_prompts.jsonl"
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "training"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.test_settings")

import django  # noqa: E402

django.setup()

import lotl_training as lt  # noqa: E402

from core import languages  # noqa: E402
from dialogue import grammar, level  # noqa: E402
from dialogue.prompts import GRAMMAR_SYSTEM_PROMPT  # noqa: E402

PACK = languages.get("ja")
MAX_PARTNER_CHARS = 60  # replies are one or two short sentences (chat prompt)
MAX_SENTENCES = 2
MAX_SAME_REPLY = 3  # the same partner line at most 3 times, so short stock replies don't dominate
GRAMMAR_SHARE = 0.15  # grammar-check examples as a share of chat examples, per level
SENTENCE_END = re.compile(r"[。！？!?]+")
STRIP = re.compile(r"[\s、。！？!?「」]")


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


def _read_jsonl(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


# --- words ----------------------------------------------------------------------------
def jlpt_words() -> dict[str, list[str]]:
    """The first written form of every N5 and N4 word, for the teacher prompt."""
    cur_dir = ROOT / "backend" / "content" / "ja" / "curriculum"
    with (ROOT / "backend" / "learning" / "data" / "n5_vocab.csv").open(encoding="utf-8") as f:
        n5 = [r["expression"].split(";")[0].strip() for r in csv.DictReader(f)]
    n4 = json.loads((cur_dir / "N4.json").read_text(encoding="utf-8"))["vocabulary"]
    return {
        "N5": list(dict.fromkeys(w for w in n5 if w)),
        "N4": list(dict.fromkeys(w["expression"][0] for w in n4 if w["expression"])),
    }


def cmd_words(_args) -> None:
    path = DATA / "jlpt_words.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    words = jlpt_words()
    path.write_text(json.dumps(words, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)}: N5 {len(words['N5'])}, N4 {len(words['N4'])} words")


# --- filtering ------------------------------------------------------------------------
def partner_problem(text: str, lvl: str, learner_texts: list[str]) -> str | None:
    """Why a partner line cannot be a training target, or None. Same checks as the app."""
    language = PACK.reply_problem(text)
    if language:
        return f"language:{language}"
    if len(text) > MAX_PARTNER_CHARS:
        return "too_long"
    if len([s for s in SENTENCE_END.split(text) if s.strip()]) > MAX_SENTENCES:
        return "too_many_sentences"
    result = level.check(text, lvl, PACK, level.allow_keys(PACK, learner_texts))
    if not result.ok:
        return "level"
    return None


def system_prompt(lvl: str) -> str:
    return PACK.chat_prompt(lvl) + "\n" + level.level_tag(lvl)


def segments(raw: dict, reasons: collections.Counter, out_words: collections.Counter):
    """Split a conversation at every rejected partner line; each clean run is one example."""
    lvl = raw["level"]
    current, learner_texts = [], []
    for turn in lt.chat_turns(raw):
        learner_texts.append(turn["learner"])
        problem = partner_problem(turn["partner"], lvl, learner_texts)
        if problem is None and PACK.reply_problem(turn["learner"]) is not None:
            problem = "learner_language"
        if problem:
            reasons[problem] += 1
            if problem == "level":
                allow = level.allow_keys(PACK, learner_texts)
                for item in level.check(turn["partner"], lvl, PACK, allow).out_of_level:
                    out_words[f"{item['surface']} ({item['level'] or 'unlisted'})"] += 1
            if current:
                yield current
            current, learner_texts = [], []
            continue
        reasons["kept"] += 1
        current.append(turn)
    if current:
        yield current


def chat_example(raw: dict, n: int, turns: list[dict]) -> dict:
    messages = [{"role": "system", "content": system_prompt(raw["level"])}]
    for turn in turns:
        messages += [
            {"role": "user", "content": turn["learner"]},
            {"role": "assistant", "content": turn["partner"]},
        ]
    return {
        "id": f"{raw['id']}-s{n}",
        "kind": "chat",
        "level": raw["level"],
        "topic": raw["topic"],
        "messages": messages,
    }


def grammar_examples(raw: dict, reasons: collections.Counter) -> list[dict]:
    out = []
    for i, item in enumerate(lt.grammar_items(raw)):
        sentence, errors = item["sentence"], item["check"]["errors"]
        if PACK.reply_problem(sentence) is not None:
            reasons["grammar_language"] += 1
            continue
        parsed = grammar.parse_llm_findings(sentence, json.dumps(item["check"], ensure_ascii=False))
        if len(parsed) != len(errors):  # a span not in the sentence, or a no-op fix
            reasons["grammar_unverifiable"] += 1
            continue
        reasons["grammar_kept"] += 1
        answer = {"errors": [{k: e[k] for k in ("span", "fix", "explain")} for e in parsed]}
        out.append(
            {
                "id": f"{raw['id']}-g{i}",
                "kind": "grammar",
                "level": raw["level"],
                "topic": raw["topic"],
                "messages": [
                    {"role": "system", "content": GRAMMAR_SYSTEM_PROMPT},
                    {"role": "user", "content": sentence},
                    {"role": "assistant", "content": json.dumps(answer, ensure_ascii=False)},
                ],
            }
        )
    return out


def eval_prompts(raw: dict) -> list[dict]:
    """Held-out prompts (NFR-EVAL-03): every learner line of a test-topic conversation, with
    the clean exchanges before it as history (a rejected partner line starts a new history)."""
    out, history, learner_texts = [], [], []
    for i, turn in enumerate(lt.chat_turns(raw)):
        if PACK.reply_problem(turn["learner"]) is not None:
            history, learner_texts = [], []
            continue
        out.append(
            {
                "id": f"{raw['id']}-t{i}",
                "level": raw["level"],
                "topic": raw["topic"],
                "history": list(history),
                "learner": turn["learner"],
            }
        )
        learner_texts.append(turn["learner"])
        if partner_problem(turn["partner"], raw["level"], learner_texts) is None:
            history += [
                {"role": "user", "content": turn["learner"]},
                {"role": "assistant", "content": turn["partner"]},
            ]
        else:
            history, learner_texts = [], []
    return out


def cap_repeats(examples: list[dict], reasons: collections.Counter) -> list[dict]:
    seen: collections.Counter = collections.Counter()
    out = []
    for ex in examples:
        replies = [STRIP.sub("", m["content"]) for m in ex["messages"] if m["role"] == "assistant"]
        if any(seen[r] >= MAX_SAME_REPLY for r in replies):
            reasons["repeated_reply"] += 1
            continue
        seen.update(replies)
        out.append(ex)
    return out


def cmd_build(args) -> None:
    raws = _read_jsonl(Path(args.raw))
    reasons: collections.Counter = collections.Counter()
    out_words: collections.Counter = collections.Counter()
    by_split: dict[str, list[dict]] = {"train": [], "val": [], "test": []}
    grammar_by_split: dict[str, list[dict]] = {"train": [], "val": []}
    for raw in raws:
        if raw["kind"] == "chat":
            if not lt.chat_turns(raw):
                reasons["unparsable_output"] += 1
                continue
            if raw["split"] == "test":
                continue  # held out: only evaluation prompts are made from these (below)
            for n, turns in enumerate(segments(raw, reasons, out_words)):
                by_split[raw["split"]].append(chat_example(raw, n, turns))
        elif raw["split"] in grammar_by_split:
            grammar_by_split[raw["split"]] += grammar_examples(raw, reasons)

    stats = {"built": _now(), "raw_jobs": len(raws), "filter": dict(reasons)}
    for split in ("train", "val"):
        chat = cap_repeats(by_split[split], reasons)
        mixed = list(chat)
        for lvl in lt.LEVELS:
            n_chat = sum(1 for e in chat if e["level"] == lvl)
            pool = [g for g in grammar_by_split[split] if g["level"] == lvl]
            mixed += lt.sample(pool, round(n_chat * GRAMMAR_SHARE), seed=list(lt.LEVELS).index(lvl))
        mixed.sort(key=lambda e: e["id"])
        _write_jsonl(DATA / f"{split}.jsonl", mixed)
        stats[split] = _counts(mixed)
    prompts = [p for raw in raws if raw["kind"] == "chat" and raw["split"] == "test"
               for p in eval_prompts(raw)]  # fmt: skip
    _write_jsonl(EVAL_PROMPTS, prompts)
    stats["test_prompts"] = dict(collections.Counter(p["level"] for p in prompts))
    stats["filter"] = dict(reasons)
    stats["top_out_of_level"] = out_words.most_common(30)
    _write_review_sample()
    (DATA / "stats.json").write_text(
        json.dumps(stats, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    print(json.dumps({k: stats[k] for k in ("train", "val", "test_prompts")}, ensure_ascii=False))


def _counts(examples: list[dict]) -> dict:
    out: dict = {}
    for ex in examples:
        key = f"{ex['level']}_{ex['kind']}"
        out[key] = out.get(key, 0) + 1
        if ex["kind"] == "chat":
            turns = sum(1 for m in ex["messages"] if m["role"] == "assistant")
            out[f"{ex['level']}_replies"] = out.get(f"{ex['level']}_replies", 0) + turns
    return out


REVIEW_PER_LEVEL = 25


def _write_review_sample() -> None:
    """50 random chat replies from train (25 per level) for the developer to review."""
    train = [e for e in _read_jsonl(DATA / "train.jsonl") if e["kind"] == "chat"]
    rows = []
    for lvl in lt.LEVELS:
        pairs = []
        for ex in (e for e in train if e["level"] == lvl):
            msgs = ex["messages"][1:]
            for i in range(0, len(msgs), 2):
                pairs.append((ex, i))
        for ex, i in lt.sample(pairs, REVIEW_PER_LEVEL, seed=7):
            msgs = ex["messages"][1:]
            rows.append(
                {
                    "example_id": ex["id"],
                    "level": lvl,
                    "topic": ex["topic"],
                    "learner": msgs[i]["content"],
                    "partner": msgs[i + 1]["content"],
                    "ok": "",
                    "note": "",
                }
            )
    REVIEW.mkdir(parents=True, exist_ok=True)
    with (REVIEW / "review_sample.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]) if rows else ["example_id"])
        writer.writeheader()
        writer.writerows(rows)


def cmd_review(args) -> None:
    with Path(args.csv).open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    marked = [r for r in rows if r["ok"].strip().lower() in ("y", "n")]
    if len(marked) < len(rows):
        sys.exit(f"{len(rows) - len(marked)} rows have no y/n in the ok column")
    rejected = {r["example_id"] for r in marked if r["ok"].strip().lower() == "n"}
    review = {
        "reviewed": len(marked),
        "rejected": len([r for r in marked if r["ok"].strip().lower() == "n"]),
        "by_level": {
            lvl: {
                "reviewed": sum(1 for r in marked if r["level"] == lvl),
                "rejected": sum(
                    1 for r in marked if r["level"] == lvl and r["ok"].strip().lower() == "n"
                ),
            }
            for lvl in lt.LEVELS
        },
        "notes": [r["note"] for r in marked if r["note"].strip()],
        "date": _now(),
    }
    train = [e for e in _read_jsonl(DATA / "train.jsonl") if e["id"] not in rejected]
    _write_jsonl(DATA / "train.jsonl", train)
    stats = json.loads((DATA / "stats.json").read_text(encoding="utf-8"))
    stats["review"] = review
    stats["train"] = _counts(train)
    (DATA / "stats.json").write_text(
        json.dumps(stats, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    rate = review["rejected"] / max(review["reviewed"], 1)
    print(f"review: {review['rejected']}/{review['reviewed']} rejected ({rate:.0%})")
    if rate > 0.10:
        print("More than 10% rejected: tighten the teacher prompt and regenerate (DATA_CARD.md).")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the JLPT fine-tuning dataset.")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("words").set_defaults(func=cmd_words)
    build = sub.add_parser("build")
    build.add_argument("raw", help="raw.jsonl downloaded from the notebook (Part A)")
    build.set_defaults(func=cmd_build)
    review = sub.add_parser("review")
    review.add_argument("csv", help="training/review/review_sample.csv with ok = y/n")
    review.set_defaults(func=cmd_review)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()

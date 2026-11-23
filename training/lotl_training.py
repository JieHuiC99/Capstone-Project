"""Shared, dependency-free code for the certificate fine-tune (FR-CHAT-08, ADR-019).

Used in two places:

* the notebook ``training/jlpt_lora.ipynb`` (on a free GPU) to build the teacher prompts and
  parse what the teacher model writes;
* ``training/build_dataset.py`` (on the laptop, with Django) to read the raw output back.

Only the Python standard library is used, so the same file runs in Colab, Kaggle and the
laptop. Nothing here contains or produces participant data: every line is generated.
"""

from __future__ import annotations

import json
import random
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
CHAT_CONVERSATIONS_PER_TOPIC = 20  # per level; 6 exchanges each
TURNS_PER_CONVERSATION = 6
GRAMMAR_ITEMS_PER_TOPIC = 10  # per level; mixed in so the JSON grammar check is not forgotten
LEVELS = {"N5": ["N5"], "N4": ["N5", "N4"]}  # each level includes the ones below (JLPT)


def load_topics(path: Path | None = None) -> dict:
    return json.loads((path or HERE / "topics.json").read_text(encoding="utf-8"))


def topics_in(split: str, path: Path | None = None) -> list[dict]:
    return [t for t in load_topics(path)["topics"] if t["split"] == split]


def persona(index: int, path: Path | None = None) -> str:
    personas = load_topics(path)["personas"]
    return personas[index % len(personas)]


def word_list(words: dict[str, list[str]], level: str) -> list[str]:
    """Every listed word up to ``level`` (``words`` = {"N5": [...], "N4": [...]})."""
    return [w for lv in LEVELS[level] for w in words[lv]]


def chat_job(level: str, topic: dict, index: int, words: dict[str, list[str]]) -> dict:
    """One conversation for the teacher model to write."""
    allowed = "、".join(word_list(words, level))
    levels = " and ".join(f"JLPT {lv}" for lv in LEVELS[level])
    prompt = (
        f"You write practice conversations for a learner of Japanese at JLPT {level}.\n"
        f"Topic: {topic['en']}. The learner talks with {persona(index)}.\n"
        f"Write {TURNS_PER_CONVERSATION} exchanges. In each exchange:\n"
        "- the learner says one short sentence in Japanese. About one line in five has a small "
        "beginner mistake (a wrong particle or verb form); the partner does not correct it;\n"
        "- the partner answers in one or two short, natural sentences and often asks a simple "
        "question to keep the conversation going.\n"
        f"The partner must use only words and grammar from {levels}: polite です/ます style, "
        "particles, numbers and names are fine. No English, no romaji, no furigana, no "
        "brackets. Here is the word list the partner may use:\n"
        f"{allowed}\n"
        'Answer with JSON only: {"turns": [{"learner": "...", "partner": "..."}]}'
    )
    return {
        "id": f"chat-{level}-{topic['id']}-{index:02d}",
        "kind": "chat",
        "level": level,
        "topic": topic["id"],
        "split": topic["split"],
        "prompt": prompt,
    }


def grammar_job(level: str, topic: dict, index: int) -> dict:
    """A batch of learner sentences with the JSON grammar check (ADR-004 format)."""
    prompt = (
        f"Write {GRAMMAR_ITEMS_PER_TOPIC} different short Japanese sentences that a JLPT "
        f"{level} learner might write about this topic: {topic['en']}.\n"
        "About half of them contain exactly one clear grammar mistake: a particle, a verb or "
        "adjective form, the copula, a counter or the tense. The others are correct.\n"
        "For each sentence give the grammar check in this exact form: "
        '{"errors": [{"span": "<exact wrong part copied from the sentence>", '
        '"fix": "<corrected part>", "explain": "<one short English sentence>"}]}, '
        'or {"errors": []} if it is correct.\n'
        'Answer with JSON only: {"items": [{"sentence": "...", "check": {"errors": [...]}}]}'
    )
    return {
        "id": f"grammar-{level}-{topic['id']}-{index:02d}",
        "kind": "grammar",
        "level": level,
        "topic": topic["id"],
        "split": topic["split"],
        "prompt": prompt,
    }


def all_jobs(words: dict[str, list[str]], path: Path | None = None) -> list[dict]:
    """Every generation job, in a fixed order (so an interrupted run can resume)."""
    jobs = []
    for topic in load_topics(path)["topics"]:
        for level in LEVELS:
            for i in range(CHAT_CONVERSATIONS_PER_TOPIC):
                jobs.append(chat_job(level, topic, i, words))
            if topic["split"] != "test":  # test topics are only used for evaluation prompts
                jobs.append(grammar_job(level, topic, 0))
    return jobs


JSON_OBJECT = re.compile(r"\{.*\}", re.S)


def parse_json(text: str) -> dict | None:
    """The first JSON object in a model answer (models sometimes wrap it in ``` fences)."""
    match = JSON_OBJECT.search(text or "")
    if not match:
        return None
    try:
        value = json.loads(match.group())
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def chat_turns(raw: dict) -> list[dict]:
    """Clean exchanges from a teacher answer: both sides present and non-empty strings."""
    data = parse_json(raw.get("output", "")) or {}
    turns = data.get("turns") if isinstance(data.get("turns"), list) else []
    out = []
    for turn in turns:
        if not isinstance(turn, dict):
            continue
        learner, partner = turn.get("learner"), turn.get("partner")
        if isinstance(learner, str) and isinstance(partner, str):
            if learner.strip() and partner.strip():
                out.append({"learner": learner.strip(), "partner": partner.strip()})
    return out


def grammar_items(raw: dict) -> list[dict]:
    data = parse_json(raw.get("output", "")) or {}
    items = data.get("items") if isinstance(data.get("items"), list) else []
    out = []
    for item in items:
        if isinstance(item, dict) and isinstance(item.get("sentence"), str):
            check = item.get("check")
            if isinstance(check, dict) and isinstance(check.get("errors"), list):
                out.append({"sentence": item["sentence"].strip(), "check": check})
    return out


def sample(items: list, n: int, seed: int = 0) -> list:
    rng = random.Random(seed)
    return rng.sample(items, min(n, len(items)))

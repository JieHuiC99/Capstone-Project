"""Building and scoring mock certification tests (FR-CERT-01, FR-CERT-02).

A test has 20 objective questions, each worth 1 point:

* 10 vocabulary questions generated from the curated JLPT item bank
  (5 "choose the reading", 5 "choose the meaning"), with distractors taken
  from other items of the same level;
* 10 grammar questions sampled from the authored bank (data/questions.json).

It also has 2 free-text translation questions, scored by meaning similarity
(FR-CERT-02). The questions, including the answer key, are stored with the
attempt, so scoring never depends on content that changes later; the answer
key is never sent to the app before submission.
"""

import json
import random
from pathlib import Path

from core.languages import content
from learning.models import Item

from . import similarity

BANK = json.loads((Path(__file__).parent / "data" / "questions.json").read_text(encoding="utf-8"))
# Questions of the other language packs (content/<code>/questions.json, ADR-011).
for _kind, _extra in content.questions().items():
    BANK[_kind] = BANK[_kind] + _extra
VOCAB_READING, VOCAB_MEANING, GRAMMAR = 5, 5, 10
FREE_TEXT = 2
SCORER_VERSION = "cert-scorer-1"


class NotEnoughContent(Exception):
    """The item bank for this level is too small to build a test."""


def _has_kanji(text: str) -> bool:
    return any("一" <= c <= "鿿" for c in text)


def _options(correct: str, pool: list[str], rng: random.Random) -> tuple[list[str], int]:
    distractors = rng.sample([p for p in set(pool) if p and p != correct], 3)
    options = [correct, *distractors]
    rng.shuffle(options)
    return options, options.index(correct)


def _vocab_questions(level: str, rng: random.Random) -> list[dict]:
    items = list(
        Item.objects.filter(kind=Item.Kind.VOCAB, level=level, added_by__isnull=True).values(
            "id", "content"
        )
    )
    with_kanji = [
        i for i in items if _has_kanji(i["content"]["expression"]) and i["content"].get("reading")
    ]
    if len(items) < VOCAB_MEANING + VOCAB_READING + 4:
        raise NotEnoughContent(f"Not enough {level} vocabulary to build a test.")
    meanings = [i["content"].get("meaning", "") for i in items]
    questions = []
    if len(with_kanji) < VOCAB_READING + 4:
        # Korean and English have no character readings to test (ADR-011): ask for the
        # word that has a given meaning instead.
        words = [i["content"]["expression"] for i in items]
        for item in rng.sample(items, VOCAB_READING):
            options, answer = _options(item["content"]["expression"], words, rng)
            questions.append(
                {
                    "id": f"vw{item['id']}",
                    "type": "vocab_word",
                    "prompt": f"Which word means “{item['content'].get('meaning', '')}”?",
                    "options": options,
                    "answer": answer,
                    "explain": f"{item['content']['expression']} = "
                    f"{item['content'].get('meaning', '')}",
                }
            )
        with_kanji = []
    readings = [i["content"]["reading"] for i in items]
    for item in rng.sample(with_kanji, VOCAB_READING if with_kanji else 0):
        options, answer = _options(item["content"]["reading"], readings, rng)
        questions.append(
            {
                "id": f"vr{item['id']}",
                "type": "vocab_reading",
                "prompt": f"How is 「{item['content']['expression']}」 read?",
                "options": options,
                "answer": answer,
                "explain": f"{item['content']['expression']} = {item['content']['reading']} "
                f"({item['content'].get('meaning', '')})",
            }
        )
    chosen_ids = {int(q["id"][2:]) for q in questions}  # vr/vw prefixes are two characters
    candidates = [i for i in items if i["id"] not in chosen_ids and i["content"].get("meaning")]
    for item in rng.sample(candidates, VOCAB_MEANING):
        options, answer = _options(item["content"]["meaning"], meanings, rng)
        questions.append(
            {
                "id": f"vm{item['id']}",
                "type": "vocab_meaning",
                "prompt": f"What does 「{item['content']['expression']}」 mean?",
                "options": options,
                "answer": answer,
                "explain": f"{item['content']['expression']} ({item['content'].get('reading', '')})"
                f" = {item['content']['meaning']}",
            }
        )
    return questions


def _from_bank(kind: str, level: str, count: int, rng: random.Random) -> list[dict]:
    from core import languages

    # Top up from other levels of the *same language* only (never Japanese in a Korean test).
    siblings = set(languages.levels_of(languages.language_of_level(level)))
    same = [q for q in BANK[kind] if q["level"] == level]
    others = [q for q in BANK[kind] if q["level"] != level and q["level"] in siblings]
    pool = same if len(same) >= count else same + others
    return [dict(q) for q in rng.sample(pool, min(count, len(pool)))]


def build_test(level: str, seed: int | None = None) -> list[dict]:
    rng = random.Random(seed)
    questions = _vocab_questions(level, rng)
    for q in _from_bank("grammar", level, GRAMMAR, rng):
        questions.append({**q, "type": "grammar"})
    for q in _from_bank("free_text", level, FREE_TEXT, rng):
        questions.append({**q, "type": "free_text"})
    return questions


def _best_similarity(text: str, q: dict) -> tuple[float, str]:
    """Japanese uses the configured engine (kana/BERT, FR-CERT-02); other languages compare
    with their own pack's sound units (jamo, pinyin, words), as in speech scoring."""
    from core import languages

    language = languages.language_of_level(q.get("level", ""))
    if language == languages.DEFAULT:
        return similarity.best_similarity(text, q["references"])
    pack = languages.get(language)
    scored = [(pack.feedback(ref, text).score / 100, ref) for ref in q["references"]]
    return max(scored) if scored else (0.0, "")


def public(questions: list[dict]) -> list[dict]:
    """Questions as sent to the app: no answers, explanations or reference translations."""
    hidden = {"answer", "explain", "references", "level"}
    return [{k: v for k, v in q.items() if k not in hidden} for q in questions]


def score(questions: list[dict], answers: dict) -> dict:
    """Score submitted answers; returns score, max_score and the per-question breakdown."""
    breakdown, total, maximum = [], 0.0, 0.0
    for q in questions:
        given = answers.get(q["id"])
        maximum += 1
        if q["type"] == "free_text":
            text = given.strip() if isinstance(given, str) else ""
            sim, closest = _best_similarity(text, q) if text else (0.0, "")
            points = similarity.points_for(sim) if text else 0.0
            breakdown.append(
                {
                    "id": q["id"],
                    "type": q["type"],
                    "given": text,
                    "points": points,
                    "similarity": round(sim, 3),
                    "reference": closest or q["references"][0],
                }
            )
        else:
            chosen = given if isinstance(given, int) and 0 <= given < len(q["options"]) else None
            points = 1.0 if chosen == q["answer"] else 0.0
            breakdown.append(
                {
                    "id": q["id"],
                    "type": q["type"],
                    "given": chosen,
                    "answer": q["answer"],
                    "points": points,
                    "explain": q.get("explain", ""),
                }
            )
        total += points
    return {
        "score": total,
        "max_score": maximum,
        "breakdown": breakdown,
        "similarity_engine": similarity.engine().name,
    }

"""The mock test as an exam (Phase 6, FR-CERT-01): its sections, time limit and pass mark.

All of it comes from the real exam's own layout in ``content/<code>/exams.json``, the same file
the past-paper marking uses (FR-CERT-03), so the mock test and a real paper follow the same rules:

* time limit: the exam's pace for its written sections (minutes per question) times the
  questions here, with a translation counting as two questions;
* pass mark: the exam's total pass score as a share of its maximum (for TOPIK, the grade that
  belongs to the learner's level), and, where the reading/knowledge group has a minimum score,
  that share too. Exams without a published pass rule (the Cambridge exam in the English pack)
  give no pass or fail.

The mock test has no listening part, so the comparison is made on the share of questions
answered correctly. Like the paper marking, it is an estimate: the exams publish scaled scores.
"""

import math
import re
from collections import Counter

from django.db import IntegrityError, transaction

from core import languages
from learning.models import Item
from learning.vocab import card_for_item

from . import papers
from .mock_tests import SECTIONS, section_of

MIN_MINUTES = 5
BLANK = re.compile(r"[（(][\s　]*[）)]")  # the gap in a grammar question, wide or narrow brackets


def exam_for(level: str) -> dict | None:
    language = languages.language_of_level(level)
    return next((e for e in papers.exams(language) if level in e["levels"]), None)


def pace(exam: dict | None) -> float:
    """Minutes per question over the exam's written sections (listening left out)."""
    written = [s for s in (exam or {}).get("sections", []) if s["id"] != "listening"]
    count = sum(s["questions"] for s in written)
    return sum(s["minutes"] for s in written) / count if count else 1.0


def minutes_for(exam: dict | None, questions: list[dict]) -> int:
    weight = sum(2 if q["type"] == "free_text" else 1 for q in questions)
    return max(MIN_MINUTES, math.ceil(weight * pace(exam)))


def pass_rule(exam: dict | None, level: str) -> dict:
    """The share of questions needed overall, and the minimum for the knowledge group."""
    if not exam:
        return {"percent": None, "min_percent": None}
    scoring = exam["scoring"]
    top = scoring["total_max"]
    need = None
    if "total_pass" in scoring:
        need = scoring["total_pass"] / top
    elif scoring.get("grades"):
        grades = scoring["grades"]
        need = grades[min(exam["levels"].index(level), len(grades) - 1)]["min"] / top
    knowledge = next((g for g in scoring["groups"] if "listening" not in g["sections"]), None)
    minimum = knowledge["min"] / knowledge["max"] if knowledge and knowledge.get("min") else None
    return {"percent": need, "min_percent": minimum}


def describe(level: str, questions: list[dict]) -> dict:
    """What the cover page shows: exam name, sections, time limit and pass mark."""
    exam = exam_for(level)
    counts = Counter(section_of(q) for q in questions)
    need = pass_rule(exam, level)["percent"]
    note = (
        "Listening is not part of the mock test, so your score is compared with the pass mark "
        "as a share of the questions. It is an estimate: the exam reports scaled scores."
        if need is not None
        else "No official pass mark is published for this exam, so no pass or fail is shown."
    )
    return {
        "id": exam["id"] if exam else None,
        "name": exam["name"] if exam else level,
        "minutes": minutes_for(exam, questions),
        "sections": [
            {"id": sid, "name": name, "questions": counts[sid]}
            for sid, name in SECTIONS
            if counts[sid]
        ],
        "pass_percent": round(100 * need) if need is not None else None,
        "note": note,
    }


def result(level: str, questions: list[dict], breakdown: list[dict]) -> dict:
    """Points per section, the overall share and, where the exam has a rule, pass or fail."""
    points = {b["id"]: b["points"] for b in breakdown}
    sections, total, maximum = [], 0.0, 0
    for sid, name in SECTIONS:
        in_section = [q for q in questions if section_of(q) == sid]
        if not in_section:
            continue
        got = sum(points.get(q["id"], 0.0) for q in in_section)
        sections.append(
            {
                "id": sid,
                "name": name,
                "points": got,
                "max": len(in_section),
                "percent": round(100 * got / len(in_section)),
            }
        )
        total, maximum = total + got, maximum + len(in_section)
    share = total / maximum if maximum else 0.0
    rule = pass_rule(exam_for(level), level)
    passed = None
    if rule["percent"] is not None:
        passed = share >= rule["percent"] and (
            rule["min_percent"] is None or share >= rule["min_percent"]
        )
    return {
        "sections": sections,
        "points": total,
        "max": maximum,
        "percent": round(100 * share),
        "pass_percent": round(100 * rule["percent"]) if rule["percent"] is not None else None,
        "passed": passed,
    }


def _card_text(question: dict) -> tuple[str, str]:
    """Front and back of the review card made from a question the learner missed."""
    options = question.get("options") or []
    right = options[question["answer"]] if options and "answer" in question else ""
    if question["type"] == "grammar":
        return BLANK.sub(right, question["prompt"], count=1), question.get("explain", "")
    if question["type"] == "reading":
        return question["prompt"], f"{right}. {question.get('explain', '')}".strip()
    return question["references"][0], question["prompt"]  # free text: the model answer


def _item_for(profile, attempt, question: dict) -> Item | None:
    if question["type"].startswith("vocab_"):
        # The question's id carries the course word it was made from (vr12, vw12, vm12).
        item = Item.objects.filter(pk=int(question["id"][2:]), added_by__isnull=True).first()
        if item:
            return item
    front, back = _card_text(question)
    key = f"mock:{attempt.pk}:{question['id']}"
    try:
        with transaction.atomic():
            item, _ = Item.objects.get_or_create(
                added_by=profile,
                kind=Item.Kind.VOCAB,
                key=key,
                defaults={
                    "level": attempt.level,
                    "content": {
                        "expression": front,
                        "reading": "",
                        "meaning": back,
                        "tags": ["mock-test"],
                    },
                    "source": "Learner's missed question in a mock test (FR-CERT-01)",
                    "licence": "Learner's own note",
                },
            )
    except IntegrityError:  # made at the same moment by another request
        item = Item.objects.get(added_by=profile, kind=Item.Kind.VOCAB, key=key)
    return item


def add_missed_cards(profile, attempt) -> dict:
    """Make a review card for each question the learner got wrong or left blank (idempotent)."""
    points = {b["id"]: b["points"] for b in attempt.breakdown}
    missed = [q for q in attempt.questions if points.get(q["id"], 0.0) < 1.0]
    added = already = 0
    for question in missed:
        item = _item_for(profile, attempt, question)
        if item is None:
            continue
        _, created = card_for_item(profile, item)
        added, already = added + created, already + (not created)
    return {"missed": len(missed), "added": added, "already": already}

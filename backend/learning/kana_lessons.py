"""Guided kana lessons for complete beginners (FR-CONT-03, Could, DRAFT).

Lessons are authored in ``data/kana_lessons.json`` (one row of kana each, hiragana then
katakana). Progress is not stored separately: a lesson is *completed* when the learner has
a flashcard for every kana in it, so it can never disagree with the cards themselves.
Completing a lesson creates those cards, so learners only ever review kana they were taught.
"""

import json
from functools import cache
from pathlib import Path

from django.db import transaction
from django.utils import timezone

from accounts.models import Profile

from .models import Card, Item

DATA = Path(__file__).resolve().parent / "data" / "kana_lessons.json"


class LessonLocked(Exception):
    """The previous lesson in the same script is not completed yet."""


@cache
def lessons() -> list[dict]:
    return json.loads(DATA.read_text(encoding="utf-8"))["lessons"]


def lesson_by_id(lesson_id: str) -> dict | None:
    return next((lesson for lesson in lessons() if lesson["id"] == lesson_id), None)


def _kana_items(chars: list[str], script: str) -> list[Item]:
    keys = [f"kana:{script}:{c}" for c in chars]
    by_key = {
        i.key: i
        for i in Item.objects.filter(kind=Item.Kind.KANA, key__in=keys, added_by__isnull=True)
    }
    return [by_key[k] for k in keys if k in by_key]


def lesson_statuses(user_id) -> list[dict]:
    """Every lesson with locked / available / completed, in teaching order per script."""
    owned = set(
        Card.objects.filter(user_id=user_id, item__kind=Item.Kind.KANA).values_list(
            "item__key", flat=True
        )
    )
    out = []
    previous_done = {"hiragana": True, "katakana": True}
    for lesson in lessons():
        script = lesson["script"]
        keys = [f"kana:{script}:{c}" for c in lesson["kana"]]
        learnt = sum(key in owned for key in keys)
        done = learnt == len(keys)
        status = "completed" if done else ("available" if previous_done[script] else "locked")
        previous_done[script] = done
        out.append({**lesson, "status": status, "learnt": learnt, "total": len(keys)})
    return out


def complete_lesson(user_id, lesson_id: str) -> list[str]:
    """Create the lesson's kana cards (idempotent). Returns the kana newly added."""
    status = next((s for s in lesson_statuses(user_id) if s["id"] == lesson_id), None)
    if status is None:
        raise KeyError(lesson_id)
    if status["status"] == "locked":
        raise LessonLocked(lesson_id)
    now = timezone.now()
    with transaction.atomic():
        profile, _ = Profile.objects.select_for_update().get_or_create(user_id=user_id)
        items = _kana_items(status["kana"], status["script"])
        have = set(
            Card.objects.filter(user=profile, item__in=items).values_list("item_id", flat=True)
        )
        new = [i for i in items if i.pk not in have]
        Card.objects.bulk_create(
            [Card(user=profile, item=i, state=Card.State.LEARNING, step=0, due=now) for i in new],
            ignore_conflicts=True,
        )
    return [i.content.get("char", "") for i in new]

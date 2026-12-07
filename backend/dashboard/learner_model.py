"""Learner model (FR-DASH-03, Could, DRAFT; ADR-010): an explainable view of memory and skills.

All figures are computed from existing tables, for the language being learnt:

* **Forecast**: for each of the next 7 local days, how many cards fall due. FSRS sets
  a card's due date to when its predicted recall drops to the learner's desired
  retention, so "due that day" means "about to be forgotten that day".
* **Expected recall now**: mean FSRS retrievability over studied cards.
* **At risk**: the vocabulary cards with the lowest retrievability.
* **Skills (0-100, each with n)**. A skill with too little data is null, never
  a made-up number:
  - vocabulary: measured retention on Review-state reviews (n >= 10);
  - grammar: share of the learner's messages in the last 14 days without a
    rule-based error (n >= 5 messages);
  - listening / speaking: mean score of attempts in the last 30 days (n >= 3);
  - alphabet: share of kana lessons completed (Japanese only).
"""

from datetime import datetime, timedelta, tzinfo

from django.db.models import Avg, Count
from django.utils import timezone

from accounts.models import Profile
from core import languages
from dialogue.models import Conversation
from learning import kana_lessons
from learning.models import Card, Item
from learning.scheduling import scheduler_for, to_fsrs
from voice.models import VoiceAttempt

from .stats import local_midnight, retention

MIN_N = {"vocabulary": 10, "grammar": 5, "listening": 3, "speaking": 3}
AT_RISK = 10


def _skill(value, n, minimum):
    return {"value": round(value) if value is not None and n >= minimum else None, "n": n}


def learner_model(user_id, tz: tzinfo, now: datetime | None = None) -> dict:
    now = now or timezone.now()
    profile = Profile.objects.filter(user_id=user_id).first()
    language = profile.target_language if profile else Profile.Language.JAPANESE
    levels = languages.levels_of(language)
    cards = list(
        Card.objects.filter(user_id=user_id, item__level__in=levels).select_related("item")
    )

    today = now.astimezone(tz).date()
    forecast = []
    for offset in range(7):
        day = today + timedelta(days=offset)
        end = local_midnight(day + timedelta(days=1), tz)
        start = local_midnight(day, tz)
        due = sum(1 for c in cards if (c.due < end if offset == 0 else start <= c.due < end))
        forecast.append({"date": day.isoformat(), "due": due})

    scheduler = scheduler_for(profile) if profile else None
    recalls = []
    for card in cards:
        if card.last_review and scheduler:
            recalls.append((scheduler.get_card_retrievability(to_fsrs(card), now), card))
    expected = sum(r for r, _ in recalls) / len(recalls) if recalls else None
    at_risk = [
        {
            "card_id": card.pk,
            "expression": card.item.content.get("expression", ""),
            "reading": card.item.content.get("reading", ""),
            "recall": round(r, 3),
        }
        for r, card in sorted(
            (x for x in recalls if x[1].item.kind == Item.Kind.VOCAB), key=lambda x: x[0]
        )[:AT_RISK]
    ]

    ret = retention(user_id, levels=levels)
    vocabulary = _skill(
        100 * ret["rate"] if ret["rate"] is not None else None, ret["n"], MIN_N["vocabulary"]
    )

    since = now - timedelta(days=14)
    messages = errors = 0
    for transcript in Conversation.objects.filter(
        user_id=user_id, language=language, updated_at__gte=since
    ).values_list("transcript", flat=True):
        for entry in transcript or []:
            if entry.get("role") != "user":
                continue
            try:
                at = datetime.fromisoformat(entry.get("created_at", ""))
            except ValueError:
                continue
            if at < since:
                continue
            messages += 1
            errors += any(
                f.get("source") == "rule" and f.get("severity") == "error"
                for f in entry.get("feedback") or []
            )
    grammar = _skill(
        100 * (1 - errors / messages) if messages else None, messages, MIN_N["grammar"]
    )

    month = now - timedelta(days=30)

    def mean_score(*kinds):
        agg = VoiceAttempt.objects.filter(
            user_id=user_id, kind__in=kinds, created_at__gte=month, sentence__level__in=levels
        ).aggregate(n=Count("id"), mean=Avg("score"))
        return agg["mean"], agg["n"]

    listening = _skill(*mean_score(VoiceAttempt.Kind.LISTENING), MIN_N["listening"])
    # Speaking includes shadowing repeats (FR-VOICE-06).
    speaking = _skill(
        *mean_score(VoiceAttempt.Kind.PRACTICE, VoiceAttempt.Kind.SHADOWING), MIN_N["speaking"]
    )

    alphabet = {"value": None, "n": 0}
    # Kana for Japanese, Hangul for Korean, Pinyin for Mandarin (English has no lessons).
    if languages.get(language).has_alphabet_lessons:
        statuses = kana_lessons.lesson_statuses(user_id)
        done = sum(s["status"] == "completed" for s in statuses)
        alphabet = {"value": round(100 * done / len(statuses)) if statuses else None, "n": done}

    return {
        "language": language,
        "forecast": forecast,
        "expected_recall": round(expected, 3) if expected is not None else None,
        "studied_cards": len(recalls),
        "at_risk": at_risk,
        "skills": {
            "vocabulary": vocabulary,
            "grammar": grammar,
            "listening": listening,
            "speaking": speaking,
            "alphabet": alphabet,
        },
    }

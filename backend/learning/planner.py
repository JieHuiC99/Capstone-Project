"""Exam-date planner (FR-CERT-04, ADR-013).

Given the learner's exam date for the current language, FSRS predicts how much of the level's
vocabulary they will recall on that day, and how many new words a day they need to cover the
rest. It is an explainable heuristic, not a score prediction:

* **coverage on exam day** = (words started + new_per_day × days left) / words in the level,
  capped at 1;
* **recall if you keep reviewing** ≈ the deck's desired retention, because FSRS schedules each
  started word to be recalled with that probability when it is due;
* **recall if you stop today** = mean FSRS retrievability of the started words on the exam
  date with no further reviews (a lower bound);
* **predicted words known on exam day** = coverage × recall-if-you-keep-reviewing;
* **new words needed per day** = words not started / days left.

The review load is projected from the cards' due dates for the next 14 days.
"""

from datetime import date, datetime, time, timedelta
from math import ceil

from django.conf import settings
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core import languages

from .decks import deck_for, local_day_start, parse_tz, scheduler_from
from .models import Card, Item
from .scheduling import to_fsrs

WORKLOAD_DAYS = 14


def plan(profile: Profile, today: date, tz) -> dict:
    language = profile.target_language
    deck = deck_for(profile, language)
    exam_date = deck.exam_date
    new_per_day = deck.new_per_day if deck.pk else settings.FSRS_NEW_CARDS_PER_DAY
    retention = deck.desired_retention or profile.desired_retention
    levels = languages.levels_of(language)

    words = (
        Item.objects.filter(
            added_by__isnull=True, level=profile.level, kind=Item.Kind.VOCAB
        ).count()
        if profile.level
        else 0
    )
    cards = list(
        Card.objects.filter(
            user=profile,
            item__level__in=levels,
            template=Card.Template.RECOGNITION,
            item__kind=Item.Kind.VOCAB,
        ).select_related("item")
    )
    started = sum(1 for c in cards if c.item.added_by_id is None and c.item.level == profile.level)
    remaining = max(words - started, 0)

    now = datetime.now(tz)
    workload = []
    start = local_day_start(now, tz)
    for offset in range(WORKLOAD_DAYS):
        day_start, day_end = start + timedelta(days=offset), start + timedelta(days=offset + 1)
        due = sum(
            1 for c in cards if (offset == 0 and c.due < day_end) or day_start <= c.due < day_end
        )
        workload.append(
            {
                "date": (today + timedelta(days=offset)).isoformat(),
                "reviews": due,
                "new": new_per_day,
            }
        )

    result = {
        "language": language,
        "level": profile.level,
        "exam_date": exam_date.isoformat() if exam_date else None,
        "new_per_day": new_per_day,
        "desired_retention": retention,
        "words_in_level": words,
        "words_started": started,
        "words_remaining": remaining,
        "workload": workload,
    }
    if exam_date is None:
        return result

    days_left = (exam_date - today).days
    result["days_left"] = days_left
    if days_left <= 0:
        result["message"] = "Your exam date has passed. Set your next one to plan again."
        return result

    reviewed = [c for c in cards if c.last_review and c.stability]
    exam_moment = datetime.combine(exam_date, time(9, 0), tzinfo=tz)
    scheduler = scheduler_from(profile, deck, fuzzing=False)
    stop_today = (
        sum(scheduler.get_card_retrievability(to_fsrs(c), exam_moment) for c in reviewed)
        / len(reviewed)
        if reviewed
        else None
    )
    coverage = min(1.0, (started + new_per_day * days_left) / words) if words else None
    needed = ceil(remaining / days_left) if remaining else 0
    result.update(
        {
            "coverage_on_exam_day": round(coverage, 3) if coverage is not None else None,
            "recall_if_you_keep_reviewing": retention,
            "recall_if_you_stop_today": round(stop_today, 3) if stop_today is not None else None,
            "predicted_known_on_exam_day": round(coverage * retention, 3)
            if coverage is not None
            else None,
            "new_per_day_needed": needed,
        }
    )
    if words and needed > new_per_day:
        result["message"] = (
            f"To start every {profile.level} word before your exam, raise new cards to "
            f"{needed} a day "
            f"(now {new_per_day})."
        )
    elif words:
        result["message"] = f"At {new_per_day} new cards a day you will start every word in time."
    return result


class PlanView(APIView):
    """GET the caller's exam plan for the current language (set the date in deck options)."""

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        tz = parse_tz(request.query_params.get("tz"))
        today = datetime.now(tz).date()
        return Response(plan(profile, today, tz))

"""Progress statistics computed from the source tables (FR-DASH-01, FR-DASH-02).

There is no stored "progress" table (data-model change 10): every figure is a
query over review_logs, cards, voice_attempts and cert_attempts, so it can
never disagree with the underlying data.

Definitions:

* **Measured retention**: of the reviews where the card was in the Review
  state before rating (``state_before = 2``), the share not rated Again.
  This matches FSRS's definition of retention (NFR-EVAL-01). A 95% Wilson
  interval is reported with n.
* **Predicted recall**: the mean of ``retrievability_before`` over the same
  reviews, i.e. what FSRS expected. Comparing it with measured retention shows
  how well the scheduler is calibrated for this learner.
* **Readiness** (FR-DASH-02, an estimate, not a pass prediction), on a 0–100 scale:
  100 × weighted mean of the available components:
  - coverage (weight 0.4): share of the level's curated items whose card is in
    the Review state;
  - retention (weight 0.3): measured retention, used once n ≥ 10;
  - mock (weight 0.3): latest mock-test score ÷ maximum.
  Missing components are left out and the remaining weights renormalised.
* **Streak** (FR-UI-02): consecutive days, in the learner's own time zone, with at
  least one review, counting back from today; if nothing is reviewed yet today the
  streak still stands from yesterday (it is not broken until the day ends).
* **Today** (FR-UI-02, daily goal): since local midnight, the number of reviews,
  learner messages in conversations and roleplays (typed or spoken), and speaking
  practice attempts.
* **This week** (Progress summary): the same three counts over the last seven local
  days, today included, for the language being learnt. A "talk" is a conversation
  or roleplay in which the learner wrote or spoke at least one message that week.
"""

import math
from datetime import UTC as UTC_TZ
from datetime import date, datetime, timedelta, tzinfo

from django.db.models import Avg, Count, Q
from django.db.models.functions import TruncDate
from django.utils import timezone

from accounts.models import Profile
from cert.models import CertAttempt
from core import languages
from dialogue.models import Conversation
from learning.models import Card, Item, ReviewLog, not_course_kinds
from voice.models import VoiceAttempt

from .badges import badges

REVIEW = Card.State.REVIEW
AGAIN = ReviewLog.Rating.AGAIN
READINESS_WEIGHTS = {"coverage": 0.4, "retention": 0.3, "mock": 0.3}
MIN_RETENTION_N = 10
STREAK_LOOKBACK_DAYS = 400
DAILY_GOAL = {"reviews": 10, "speaking_or_chat": 1}


def wilson_interval(successes: int, n: int, z: float = 1.96) -> tuple[float, float] | None:
    if n == 0:
        return None
    p = successes / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return max(0.0, centre - half), min(1.0, centre + half)


def _in_levels(queryset, levels, field="card__item__level"):
    """Restrict to one language's levels (ADR-011); None means all languages."""
    return queryset if levels is None else queryset.filter(**{f"{field}__in": levels})


def retention(user_id, since: datetime | None = None, levels=None) -> dict:
    logs = _in_levels(ReviewLog.objects.filter(user_id=user_id, state_before=REVIEW), levels)
    if since:
        logs = logs.filter(reviewed_at__gte=since)
    agg = logs.aggregate(
        n=Count("id"),
        recalled=Count("id", filter=~Q(rating=AGAIN)),
        predicted=Avg("retrievability_before"),
    )
    n, recalled = agg["n"], agg["recalled"]
    interval = wilson_interval(recalled, n)
    return {
        "n": n,
        "recalled": recalled,
        "rate": round(recalled / n, 4) if n else None,
        "ci95": [round(interval[0], 4), round(interval[1], 4)] if interval else None,
        "predicted_recall": round(agg["predicted"], 4) if agg["predicted"] is not None else None,
    }


def local_midnight(day: date, tz: tzinfo) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=tz)


def reviews_per_day(
    user_id, days: int, today: date, tz: tzinfo = UTC_TZ, levels=None
) -> list[dict]:
    start = today - timedelta(days=days - 1)
    logs = ReviewLog.objects.filter(user_id=user_id, reviewed_at__gte=local_midnight(start, tz))
    rows = (
        _in_levels(logs, levels)
        .annotate(day=TruncDate("reviewed_at", tzinfo=tz))
        .values("day")
        .annotate(count=Count("id"), again=Count("id", filter=Q(rating=AGAIN)))
    )
    by_day = {r["day"]: r for r in rows}
    out = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        row = by_day.get(day, {})
        out.append(
            {"date": day.isoformat(), "count": row.get("count", 0), "again": row.get("again", 0)}
        )
    return out


def streak(user_id, now: datetime, tz: tzinfo = UTC_TZ) -> int:
    """Consecutive local days with >= 1 review, ending today (or yesterday)."""
    today = now.astimezone(tz).date()
    since = local_midnight(today - timedelta(days=STREAK_LOOKBACK_DAYS), tz)
    days = {
        t.astimezone(tz).date()
        for t in ReviewLog.objects.filter(user_id=user_id, reviewed_at__gte=since).values_list(
            "reviewed_at", flat=True
        )
    }
    day = today if today in days else today - timedelta(days=1)
    count = 0
    while day in days:
        count += 1
        day -= timedelta(days=1)
    return count


def _turns_per_conversation(user_id, start: datetime, language: str | None = None) -> list[int]:
    """Per conversation touched since ``start``: how many learner messages it has since then."""
    conversations = Conversation.objects.filter(user_id=user_id, updated_at__gte=start)
    if language:
        conversations = conversations.filter(language=language)
    counts = []
    for transcript in conversations.values_list("transcript", flat=True):
        turns = 0
        for entry in transcript or []:
            if entry.get("role") != "user":
                continue
            try:
                at = datetime.fromisoformat(entry.get("created_at", ""))
            except ValueError:
                continue
            if at.tzinfo is not None and at >= start:
                turns += 1
        counts.append(turns)
    return counts


def activity_week(
    user_id, now: datetime, tz: tzinfo = UTC_TZ, language: str | None = None, levels=None
) -> dict:
    """The last seven local days, today included (the Progress summary line)."""
    start = local_midnight(now.astimezone(tz).date() - timedelta(days=6), tz)
    reviews = _in_levels(
        ReviewLog.objects.filter(user_id=user_id, reviewed_at__gte=start), levels
    ).count()
    talks = sum(1 for n in _turns_per_conversation(user_id, start, language) if n > 0)
    practice = _in_levels(
        VoiceAttempt.objects.filter(
            user_id=user_id, kind=VoiceAttempt.Kind.PRACTICE, created_at__gte=start
        ),
        levels,
        "sentence__level",
    ).count()
    return {"days": 7, "reviews": reviews, "talks": talks, "practice_attempts": practice}


def activity_today(user_id, now: datetime, tz: tzinfo = UTC_TZ) -> dict:
    """What the learner has done since local midnight (daily goal, FR-UI-02)."""
    start = local_midnight(now.astimezone(tz).date(), tz)
    reviews = ReviewLog.objects.filter(user_id=user_id, reviewed_at__gte=start).count()
    turns = sum(_turns_per_conversation(user_id, start))
    practice = VoiceAttempt.objects.filter(
        user_id=user_id, kind=VoiceAttempt.Kind.PRACTICE, created_at__gte=start
    ).count()
    goal_met = (
        reviews >= DAILY_GOAL["reviews"] and (turns + practice) >= DAILY_GOAL["speaking_or_chat"]
    )
    return {
        "reviews": reviews,
        "conversation_turns": turns,
        "practice_attempts": practice,
        "goal": DAILY_GOAL,
        "goal_met": goal_met,
    }


def card_counts(user_id, now: datetime, levels=None) -> dict:
    cards = _in_levels(Card.objects.filter(user_id=user_id), levels, "item__level")
    by_state = dict(cards.values_list("state").annotate(n=Count("id")))
    return {
        "total": cards.count(),
        "due_now": cards.filter(due__lte=now).count(),
        "learning": by_state.get(Card.State.LEARNING, 0),
        "review": by_state.get(Card.State.REVIEW, 0),
        "relearning": by_state.get(Card.State.RELEARNING, 0),
    }


def coverage(user_id, level: str) -> dict:
    # Level vocabulary only: kana (FR-CONT-02) are a prerequisite and camera-AR words
    # (ADR-017) are extras, so neither counts as JLPT coverage.
    bank = Item.objects.filter(level=level, added_by__isnull=True).exclude(
        kind__in=not_course_kinds()
    )
    total = bank.count()
    mastered = Card.objects.filter(user_id=user_id, item__in=bank, state=REVIEW).count()
    return {"level": level, "items": total, "in_review": mastered,
            "rate": round(mastered / total, 4) if total else None}  # fmt: skip


def readiness(cov: dict, ret: dict, latest_mock: dict | None) -> dict:
    components = {
        "coverage": cov["rate"],
        "retention": ret["rate"] if ret["n"] >= MIN_RETENTION_N else None,
        "mock": (latest_mock["score"] / latest_mock["max_score"]) if latest_mock else None,
    }
    available = {k: v for k, v in components.items() if v is not None}
    weight = sum(READINESS_WEIGHTS[k] for k in available)
    value = (
        round(100 * sum(READINESS_WEIGHTS[k] * v for k, v in available.items()) / weight)
        if weight
        else None
    )
    return {
        "value": value,
        "components": {k: (round(v, 4) if v is not None else None) for k, v in components.items()},
        "weights": READINESS_WEIGHTS,
        "formula": "100 x weighted mean of available components (coverage 0.4, retention 0.3 "
        "when n >= 10, latest mock 0.3); an estimate, not a pass prediction",
    }


def learner_stats(
    user_id, days: int = 30, now: datetime | None = None, tz: tzinfo = UTC_TZ
) -> dict:
    now = now or timezone.now()
    profile = Profile.objects.filter(user_id=user_id).first()
    language = profile.target_language if profile else Profile.Language.JAPANESE
    levels = languages.levels_of(language)
    level = (profile.level if profile else "") or levels[0]
    ret_all = retention(user_id, levels=levels)
    practice = VoiceAttempt.objects.filter(
        user_id=user_id,
        kind=VoiceAttempt.Kind.PRACTICE,
        created_at__gte=now - timedelta(days=days),
        sentence__level__in=levels,
    ).aggregate(n=Count("id"), mean_score=Avg("score"))
    mocks = [
        {
            "id": a.pk,
            "date": a.submitted_at.isoformat(),
            "level": a.level,
            "score": float(a.score),
            "max_score": float(a.max_score),
        }
        for a in CertAttempt.objects.filter(
            user_id=user_id, submitted_at__isnull=False, level__in=levels
        ).order_by("submitted_at")
    ]
    cov = coverage(user_id, level)
    return {
        "generated_at": now.isoformat(),
        "days": days,
        "time_zone": str(tz),
        "language": language,
        "reviews_per_day": reviews_per_day(
            user_id, days, now.astimezone(tz).date(), tz, levels=levels
        ),
        "streak": streak(user_id, now, tz),
        "today": activity_today(user_id, now, tz),
        "week": activity_week(user_id, now, tz, language, levels),
        "badges": badges(user_id, tz),
        "retention": ret_all,
        "retention_recent": retention(user_id, since=now - timedelta(days=days), levels=levels),
        "desired_retention": profile.desired_retention if profile else 0.9,
        "cards": card_counts(user_id, now, levels=levels),
        "coverage": cov,
        "voice_practice": {
            "n": practice["n"],
            "mean_score": round(practice["mean_score"], 1) if practice["mean_score"] else None,
        },
        "mock_tests": mocks,
        "readiness": readiness(cov, ret_all, mocks[-1] if mocks else None),
    }

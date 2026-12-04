from datetime import UTC, timedelta

from django.conf import settings
from django.db.models import Q
from django.http import Http404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core.languages import levels_of
from core.languages.learner import learner_levels

from . import kana_lessons
from .decks import deck_for, local_day_start, parse_tz, preview, scheduler_from
from .models import Card, Item, ReviewLog
from .scheduling import apply_rating, introduce_new_cards
from .serializers import AddWordSerializer, CardSerializer, ReviewInputSerializer
from .vocab import add_word

QUEUE_LIMIT = 100
# Anki's learn-ahead limit: a card in its learning steps (e.g. Hard = 5 min) that falls due within
# this window is shown again in the same session instead of waiting for the next one.
LEARN_AHEAD = timedelta(minutes=20)
MAX_OFFLINE_AGE = timedelta(days=7)


def studyable(cards, now):
    """Cards that may be shown now: not suspended, not buried until later (FR-FSRS-09)."""
    return cards.filter(suspended=False).exclude(buried_until__gt=now)


def offline_review_time(reviewed_at):
    """When an offline rating happened: never in the future, at most 7 days back."""
    now = timezone.now()
    if reviewed_at is None or reviewed_at > now:
        return now
    # py-fsrs needs datetime.UTC itself, not an equivalent zone such as ZoneInfo("UTC").
    return max(reviewed_at.astimezone(UTC), now - MAX_OFFLINE_AGE)


class DueQueueView(APIView):
    """GET the learner's cards due now, oldest first (FR-FSRS-01).

    Also introduces today's new cards (up to FSRS_NEW_CARDS_PER_DAY) for the
    learner's level. Only the caller's own cards are ever returned.
    """

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        now = timezone.now()
        tz = parse_tz(request.query_params.get("tz"))
        deck = deck_for(profile)
        introduce_new_cards(profile, now, tz)
        mine = studyable(Card.objects.filter(user=profile), now).filter(
            item__level__in=levels_of(profile.target_language)
        )
        due = (
            mine.filter(
                Q(state=Card.State.REVIEW, due__lte=now)
                | (~Q(state=Card.State.REVIEW) & Q(due__lte=now + LEARN_AHEAD))
            )
            .select_related("item")
            .order_by("due", "id")
        )
        # FR-FSRS-07: at most max_reviews_per_day Review-state cards a local day (learning and
        # relearning steps are never held back, as in Anki).
        reviewed_today = ReviewLog.objects.filter(
            user=profile,
            reviewed_at__gte=local_day_start(now, tz),
            state_before=Card.State.REVIEW,
            card__item__level__in=levels_of(profile.target_language),
        ).count()
        room = max(deck.max_reviews_per_day - reviewed_today, 0)
        reviews = list(due.filter(state=Card.State.REVIEW)[: min(room, QUEUE_LIMIT)])
        steps = list(due.exclude(state=Card.State.REVIEW)[:QUEUE_LIMIT])
        cards = sorted(reviews + steps, key=lambda c: (c.due, c.id))[:QUEUE_LIMIT]
        total = (
            min(due.filter(state=Card.State.REVIEW).count(), room)
            + due.exclude(state=Card.State.REVIEW).count()
        )
        exact = scheduler_from(profile, deck, fuzzing=False)
        previews = {c.id: preview(c, exact, now) for c in cards}
        upcoming = (
            Card.objects.filter(
                user=profile, due__gt=now, item__level__in=levels_of(profile.target_language)
            )
            .order_by("due")
            .values_list("due", flat=True)
            .first()
        )
        return Response(
            {
                "due_count": total,
                "new_per_day": deck.new_per_day if deck.pk else settings.FSRS_NEW_CARDS_PER_DAY,
                "max_reviews_per_day": deck.max_reviews_per_day,
                "desired_retention": deck.desired_retention or profile.desired_retention,
                # Earliest future due time: lets the app schedule a reminder (FR-FSRS-04).
                "next_due": upcoming,
                "cards": CardSerializer(cards, many=True, context={"previews": previews}).data,
            }
        )


class ReviewView(APIView):
    """POST a rating for one of the learner's cards (FR-FSRS-02)."""

    def post(self, request):
        data = ReviewInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            card, log = apply_rating(
                user_id=request.user.id,
                card_id=data.validated_data["card_id"],
                rating=data.validated_data["rating"],
                duration_ms=data.validated_data.get("duration_ms"),
                now=offline_review_time(data.validated_data.get("reviewed_at")),
                client_review_id=data.validated_data.get("client_review_id"),
            )
        except Card.DoesNotExist:
            # Another learner's card and a missing card look the same (ADR-001).
            raise Http404 from None
        # The interval labels for the card's next rating, so the app can show it again in this
        # session when it is still in its learning steps (Anki's learn-ahead).
        profile = Profile.objects.get(user_id=request.user.id)
        exact = scheduler_from(profile, deck_for(profile), fuzzing=False)
        previews = {card.id: preview(card, exact, timezone.now())}
        return Response(
            {
                "card": CardSerializer(card, context={"previews": previews}).data,
                "review_id": log.pk,
                "next_due": card.due,
                "leech": getattr(card, "became_leech", False),  # FR-FSRS-10
            },
            status=201,
        )


class AddWordView(APIView):
    """POST a word from a conversation to create (or find) the learner's card (FR-CHAT-03)."""

    def post(self, request):
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        data = AddWordSerializer(data=request.data, context={"language": profile.target_language})
        data.is_valid(raise_exception=True)
        added = add_word(profile, **data.validated_data)
        return Response(
            {
                "card": CardSerializer(added.card).data,
                "created": added.card_created,
                "from_bank": added.from_bank,
            },
            status=201 if added.card_created else 200,
        )


class KanaView(APIView):
    """GET the hiragana/katakana chart with the caller's own progress (FR-CONT-02).

    Each kana says whether the learner has a card for it and its FSRS state, so the
    chart can show per-row progress. Only the caller's cards are looked at.
    """

    def get(self, request):
        states = dict(
            Card.objects.filter(user_id=request.user.id, item__kind=Item.Kind.KANA).values_list(
                "item_id", "state"
            )
        )
        kana = [
            {
                "id": item.pk,
                **{
                    k: item.content.get(k)
                    for k in ("char", "romaji", "script", "row", "group", "example", "hint", "say")
                },
                "state": states.get(item.pk),
            }
            for item in Item.objects.filter(
                kind=Item.Kind.KANA,
                added_by__isnull=True,
                level__in=learner_levels(request.user.id),
            ).order_by("sequence", "id")
        ]
        return Response({"kana": kana})


class KanaLessonsView(APIView):
    """GET the kana lessons with the caller's status for each (FR-CONT-03)."""

    def get(self, request):
        return Response({"lessons": kana_lessons.lesson_statuses(request.user.id)})


class KanaLessonCompleteView(APIView):
    """POST: the caller finished a lesson; its kana become flashcards (FR-CONT-03)."""

    def post(self, request, lesson_id: str):
        try:
            added = kana_lessons.complete_lesson(request.user.id, lesson_id)
        except KeyError:
            raise Http404 from None
        except kana_lessons.LessonLocked:
            return Response(
                {"detail": "Finish the previous lesson first.", "code": "lesson_locked"}, status=409
            )
        lesson = next(
            s for s in kana_lessons.lesson_statuses(request.user.id) if s["id"] == lesson_id
        )
        return Response({"lesson": lesson, "added": added})


class WeakPointsView(APIView):
    """GET the learner's recurring grammar errors and most-missed words (FR-FSRS-06)."""

    def get(self, request):
        from .weak_points import weak_points

        return Response(weak_points(request.user.id))

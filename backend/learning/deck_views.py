"""Decks, own flashcards and Anki-style study sessions (FR-FSRS-14..18, ADR-029).

A learner's cards are grouped into decks. Deck 0 is the built-in course deck: every card of the
current course without a deck of its own. Ratings still go through ``POST /api/reviews/``
(``apply_rating``: one transaction, row lock, idempotent client ids), so FSRS scheduling, review
history and learn-ahead are the same in every deck.

Every query starts from the caller's own cards or decks; another learner's deck is a 404.
"""

import uuid
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Case, IntegerField, Min, Q, When
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core.languages import levels_of
from dashboard.stats import streak

from .decks import deck_for, local_day_start, parse_tz, preview, scheduler_from
from .models import Card, Deck, Item, ReviewLog
from .scheduling import introduce_new_cards
from .serializers import CardSerializer

COURSE = 0  # the built-in course deck's id in the API
SESSION_LIMIT = 200
LEARN_AHEAD = timedelta(minutes=20)  # as the main review queue (learning steps shown early)
SOURCE = "Created by the learner"


def _profile(request) -> Profile:
    profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
    return profile


def _deck(profile: Profile, deck_id: int) -> Deck | None:
    """None for the course deck; the learner's own deck otherwise; 404 for anything else."""
    if deck_id == COURSE:
        return None
    deck = Deck.objects.filter(pk=deck_id, user=profile).first()
    if deck is None:
        raise Http404
    return deck


def _cards(profile: Profile, deck: Deck | None):
    mine = Card.objects.filter(user=profile)
    if deck is None:
        return mine.filter(deck__isnull=True, item__level__in=levels_of(profile.target_language))
    return mine.filter(deck=deck)


def _visible(cards, now):
    return cards.filter(suspended=False).exclude(buried_until__gt=now)


def counts(profile: Profile, deck: Deck | None, now, tz) -> dict:
    """The numbers every deck card and overview shows."""
    cards = _cards(profile, deck)
    visible = _visible(cards, now)
    day = local_day_start(now, tz)
    new = visible.filter(last_review__isnull=True)
    seen = visible.filter(last_review__isnull=False)
    learning = seen.exclude(state=Card.State.REVIEW)
    review = seen.filter(state=Card.State.REVIEW)
    total = cards.count()
    learned = cards.filter(state=Card.State.REVIEW).count()
    return {
        "total": total,
        "new": new.count(),
        "learning": learning.count(),
        "review": review.count(),
        "due_now": seen.filter(due__lte=now).count(),
        "due_today": seen.filter(due__lt=day + timedelta(days=1)).count(),
        "studied_today": ReviewLog.objects.filter(
            user=profile, card__in=cards, reviewed_at__gte=day
        )
        .values("card")
        .distinct()
        .count(),
        "learned": learned,
        "progress": round(learned / total, 3) if total else 0.0,
    }


def _payload(profile: Profile, deck: Deck | None, now, tz) -> dict:
    language = deck.language if deck else profile.target_language
    return {
        "id": deck.pk if deck else COURSE,
        "name": deck.name if deck else "Course words",
        "description": deck.description if deck else "The word list of your certificate level.",
        "builtin": deck is None,
        "language": language,
        "counts": counts(profile, deck, now, tz),
    }


class DeckInput(serializers.Serializer):
    name = serializers.CharField(max_length=80, trim_whitespace=True)
    description = serializers.CharField(max_length=300, required=False, allow_blank=True)


class DeckListView(APIView):
    """GET the learner's decks (the course deck first) with their counts; POST a new deck."""

    def get(self, request):
        profile = _profile(request)
        now, tz = timezone.now(), parse_tz(request.query_params.get("tz"))
        own = Deck.objects.filter(user=profile, language=profile.target_language)
        decks = [_payload(profile, None, now, tz)] + [_payload(profile, d, now, tz) for d in own]
        return Response({"decks": decks})

    def post(self, request):
        profile = _profile(request)
        form = DeckInput(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            with transaction.atomic():  # a duplicate name must not break the request
                deck = Deck.objects.create(
                    user=profile, language=profile.target_language, **form.validated_data
                )
        except IntegrityError:
            return Response({"name": ["You already have a deck with this name."]}, status=400)
        tz = parse_tz(request.query_params.get("tz"))
        return Response(_payload(profile, deck, timezone.now(), tz), status=status.HTTP_201_CREATED)


class DeckDetailView(APIView):
    """GET one deck; PATCH its name or description; DELETE it (cards kept unless asked)."""

    def get(self, request, pk: int):
        profile = _profile(request)
        deck = _deck(profile, pk)
        tz = parse_tz(request.query_params.get("tz"))
        return Response(_payload(profile, deck, timezone.now(), tz))

    def patch(self, request, pk: int):
        profile = _profile(request)
        deck = _deck(profile, pk)
        if deck is None:
            return Response({"detail": "The course deck cannot be renamed."}, status=400)
        form = DeckInput(data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        for key, value in form.validated_data.items():
            setattr(deck, key, value)
        try:
            with transaction.atomic():
                deck.save()
        except IntegrityError:
            return Response({"name": ["You already have a deck with this name."]}, status=400)
        tz = parse_tz(request.query_params.get("tz"))
        return Response(_payload(profile, deck, timezone.now(), tz))

    @transaction.atomic
    def delete(self, request, pk: int):
        profile = _profile(request)
        deck = _deck(profile, pk)
        if deck is None:
            return Response({"detail": "The course deck cannot be deleted."}, status=400)
        if request.query_params.get("delete_cards") in ("1", "true"):
            items = list(deck.cards.values_list("item_id", flat=True))
            deck.cards.all().delete()  # their review history goes with them (cascade)
            # The learner's own notes that no card uses any more.
            Item.objects.filter(pk__in=items, added_by=profile, cards__isnull=True).delete()
        deck.delete()  # remaining cards fall back to the course deck (SET_NULL)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CardInput(serializers.Serializer):
    front = serializers.CharField(max_length=200, trim_whitespace=True)
    back = serializers.CharField(max_length=300, trim_whitespace=True)
    reading = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    example = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    tags = serializers.ListField(
        child=serializers.CharField(max_length=40), required=False, default=list, max_length=10
    )


class DeckCardsView(APIView):
    """GET a deck's cards (search ``q``, ``state``: new/learning/review, ``tag``); POST a card."""

    def get(self, request, pk: int):
        profile = _profile(request)
        deck = _deck(profile, pk)
        cards = _cards(profile, deck).select_related("item")
        q = (request.query_params.get("q") or "").strip()
        if q:
            cards = cards.filter(
                Q(item__content__expression__icontains=q)
                | Q(item__content__meaning__icontains=q)
                | Q(item__content__reading__icontains=q)
            )
        state = request.query_params.get("state")
        if state == "new":
            cards = cards.filter(last_review__isnull=True)
        elif state == "learning":
            cards = cards.filter(last_review__isnull=False).exclude(state=Card.State.REVIEW)
        elif state == "review":
            cards = cards.filter(state=Card.State.REVIEW)
        tag = request.query_params.get("tag")
        if tag:
            cards = [c for c in cards.order_by("id")[:2000] if tag in (c.tags or [])][:500]
        else:
            cards = cards.order_by("id")[:500]
        return Response({"cards": CardSerializer(cards, many=True).data})

    @transaction.atomic
    def post(self, request, pk: int):
        profile = _profile(request)
        deck = _deck(profile, pk)
        form = CardInput(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        item = Item.objects.create(
            kind=Item.Kind.VOCAB,
            level=profile.level or levels_of(profile.target_language)[0],
            key=f"own:{uuid.uuid4().hex}",
            added_by=profile,
            sequence=0,
            source=SOURCE,
            licence="The learner's own note",
            content={
                "expression": data["front"],
                "reading": data["reading"],
                "meaning": data["back"],
                "notes": data["notes"],
                "example": data["example"],
                "tags": data["tags"],
            },
        )
        card = Card.objects.create(
            user=profile, item=item, deck=deck, due=timezone.now(), tags=data["tags"]
        )
        return Response(CardSerializer(card).data, status=status.HTTP_201_CREATED)


class CardEditInput(CardInput):
    front = serializers.CharField(max_length=200, required=False, trim_whitespace=True)
    back = serializers.CharField(max_length=300, required=False, trim_whitespace=True)
    reading = serializers.CharField(max_length=120, required=False, allow_blank=True)
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True)
    example = serializers.CharField(max_length=300, required=False, allow_blank=True)
    tags = serializers.ListField(child=serializers.CharField(max_length=40), required=False)
    deck = serializers.IntegerField(required=False, min_value=0)


class DeckCardView(APIView):
    """PATCH one of the learner's cards (text of their own notes, tags, deck); DELETE it."""

    def _card(self, request, pk: int) -> tuple[Profile, Card]:
        profile = _profile(request)
        card = Card.objects.filter(pk=pk, user=profile).select_related("item").first()
        if card is None:
            raise Http404
        return profile, card

    @transaction.atomic
    def patch(self, request, pk: int):
        profile, card = self._card(request, pk)
        form = CardEditInput(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        text = {k: data[k] for k in ("front", "back", "reading", "notes", "example") if k in data}
        if text:
            if card.item.added_by_id != profile.pk:
                return Response(
                    {"detail": "Course words cannot be edited; add your own card instead."},
                    status=400,
                )
            names = {"front": "expression", "back": "meaning"}
            content = dict(card.item.content)
            for key, value in text.items():
                content[names.get(key, key)] = value
            card.item.content = content
            card.item.save(update_fields=["content"])
        if "tags" in data:
            card.tags = data["tags"]
        if "deck" in data:
            card.deck = _deck(profile, data["deck"])
        card.save(update_fields=["tags", "deck"])
        return Response(CardSerializer(card).data)

    @transaction.atomic
    def delete(self, request, pk: int):
        profile, card = self._card(request, pk)
        item = card.item
        card.delete()
        if item.added_by_id == profile.pk and not item.cards.exists():
            item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DeckSessionView(APIView):
    """GET a study session: due reviews (most overdue first), learning cards, then new cards
    up to the daily new-card limit (FR-FSRS-16). The app counts down through ``cards``."""

    def get(self, request, pk: int):
        profile = _profile(request)
        deck = _deck(profile, pk)
        now, tz = timezone.now(), parse_tz(request.query_params.get("tz"))
        if deck is None:
            introduce_new_cards(profile, now, tz)  # the course deck's daily new words
        settings_ = deck_for(profile, deck.language if deck else None)
        cards = _visible(_cards(profile, deck), now).select_related("item")
        day = local_day_start(now, tz)

        reviewed_today = ReviewLog.objects.filter(
            user=profile, card__in=cards, reviewed_at__gte=day, state_before=Card.State.REVIEW
        ).count()
        room = max(settings_.max_reviews_per_day - reviewed_today, 0)
        reviews = list(
            cards.filter(last_review__isnull=False, state=Card.State.REVIEW, due__lte=now).order_by(
                "due", "id"
            )[: min(room, SESSION_LIMIT)]
        )
        learning = list(
            cards.filter(last_review__isnull=False, due__lte=now + LEARN_AHEAD)
            .exclude(state=Card.State.REVIEW)
            .order_by("due", "id")[:SESSION_LIMIT]
        )
        started_today = (
            ReviewLog.objects.filter(user=profile, card__in=cards)
            .values("card")
            .annotate(first=Min("reviewed_at"))
            .filter(first__gte=day)
            .count()
        )
        new_room = max(settings_.new_per_day - started_today, 0)
        # The learner's own cards come first: behind hundreds of course words and under the daily
        # limit, a card they just wrote would otherwise never turn up.
        own_first = Case(
            When(item__added_by__isnull=False, then=0), default=1, output_field=IntegerField()
        )
        new = list(
            cards.filter(last_review__isnull=True).order_by(own_first, "id")[
                : min(new_room, SESSION_LIMIT)
            ]
        )
        queue = (reviews + learning + new)[:SESSION_LIMIT]
        exact = scheduler_from(profile, settings_, fuzzing=False)
        previews = {c.id: preview(c, exact, now) for c in queue}
        return Response(
            {
                "deck": _payload(profile, deck, now, tz),
                "total": len(queue),
                "parts": {"review": len(reviews), "learning": len(learning), "new": len(new)},
                "new_left_today": new_room,
                "cards": CardSerializer(queue, many=True, context={"previews": previews}).data,
            }
        )


class DeckStatsView(APIView):
    """GET a deck's statistics: counts, reviews, streak and the last 14 days of activity."""

    def get(self, request, pk: int):
        profile = _profile(request)
        deck = _deck(profile, pk)
        now, tz = timezone.now(), parse_tz(request.query_params.get("tz"))
        cards = _cards(profile, deck)
        logs = ReviewLog.objects.filter(user=profile, card__in=cards)
        start = local_day_start(now, tz) - timedelta(days=13)
        # Bucketed by the learner's local day (``tz``), not the database's UTC date.
        per_day: dict[str, int] = {}
        for at in logs.filter(reviewed_at__gte=start).values_list("reviewed_at", flat=True):
            key = at.astimezone(tz).date().isoformat()
            per_day[key] = per_day.get(key, 0) + 1
        activity = [
            {"date": (d := (start + timedelta(days=i)).astimezone(tz).date().isoformat()),
             "reviews": per_day.get(d, 0)}
            for i in range(14)
        ]  # fmt: skip
        return Response(
            {
                "deck": _payload(profile, deck, now, tz),
                "reviews_total": logs.count(),
                "again_total": logs.filter(rating=ReviewLog.Rating.AGAIN).count(),
                "streak": streak(profile.pk, now, tz),
                "activity": activity,
            }
        )

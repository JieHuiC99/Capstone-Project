"""Anki-style deck options, card browser, card info, custom study and import/export
(FR-FSRS-07, 09, 11, 12; ADR-013). Every query is limited to the caller's own cards."""

import csv
import io
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.http import Http404, HttpResponse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import MAX_RETENTION, MIN_RETENTION, Profile
from core import languages

from . import anki_import
from .decks import (
    LIMITS,
    clean_steps,
    deck_for,
    local_day_start,
    parse_tz,
    preview,
    scheduler_from,
)
from .models import Card, DeckSettings, Item, ReviewLog
from .scheduling import introduce_new_cards, to_fsrs
from .serializers import CardSerializer

PAGE_SIZE = 50
EXTRA_TEMPLATES = ("reverse", "listening", "cloze")  # FR-FSRS-13


def _profile(request) -> Profile:
    profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
    return profile


def _own_cards(profile: Profile, language: str | None = None):
    language = language or profile.target_language
    return Card.objects.filter(user=profile, item__level__in=languages.levels_of(language))


def _with_previews(profile: Profile, cards: list[Card]) -> list[dict]:
    now = timezone.now()
    exact = scheduler_from(profile, deck_for(profile), fuzzing=False)
    previews = {c.id: preview(c, exact, now) for c in cards}
    return CardSerializer(cards, many=True, context={"previews": previews}).data


# --- FR-FSRS-07 deck options ---------------------------------------------------------------
class DeckSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeckSettings
        fields = [
            "language", "new_per_day", "max_reviews_per_day", "learning_steps",
            "relearning_steps", "desired_retention", "maximum_interval_days", "leech_threshold",
            "new_order", "exam_date", "card_types",
        ]  # fmt: skip
        read_only_fields = ["language"]

    def validate(self, attrs):
        for field, (low, high) in LIMITS.items():
            if field in attrs and not low <= attrs[field] <= high:
                raise serializers.ValidationError({field: f"Choose a value from {low} to {high}."})
        for field in ("learning_steps", "relearning_steps"):
            if field in attrs:
                try:
                    attrs[field] = clean_steps(attrs[field])
                except ValueError as exc:
                    raise serializers.ValidationError({field: str(exc)}) from exc
        retention = attrs.get("desired_retention")
        if retention is not None and not MIN_RETENTION <= retention <= MAX_RETENTION:
            raise serializers.ValidationError(
                {"desired_retention": f"Choose {MIN_RETENTION} to {MAX_RETENTION}."}
            )
        types = attrs.get("card_types")
        if types is not None and (
            not isinstance(types, list) or any(t not in EXTRA_TEMPLATES for t in types)
        ):
            raise serializers.ValidationError(
                {"card_types": f"Use any of: {', '.join(EXTRA_TEMPLATES)}."}
            )
        return attrs


class DeckSettingsView(APIView):
    """GET or PUT the caller's study options for one language."""

    def _deck(self, request, language: str) -> DeckSettings:
        if not languages.is_available(language):
            raise Http404
        return deck_for(_profile(request), language)

    def get(self, request, language: str):
        deck = self._deck(request, language)
        data = DeckSettingsSerializer(deck).data
        data["profile_retention"] = deck.user.desired_retention
        return Response(data)

    def put(self, request, language: str):
        deck = self._deck(request, language)
        form = DeckSettingsSerializer(deck, data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        form.save(user=deck.user, language=language)
        return Response(DeckSettingsSerializer(form.instance).data)


# --- FR-FSRS-09 card browser and card info --------------------------------------------------
class CardListView(APIView):
    """GET the caller's cards in the current language, searchable and filterable."""

    def get(self, request):
        profile = _profile(request)
        params = request.query_params
        cards = _own_cards(profile).select_related("item")
        if q := params.get("q", "").strip()[:60]:
            cards = cards.filter(
                Q(item__content__expression__icontains=q)
                | Q(item__content__reading__icontains=q)
                | Q(item__content__meaning__icontains=q)
            )
        state = params.get("state")
        if state == "new":
            cards = cards.filter(last_review__isnull=True)
        elif state in ("learning", "review", "relearning"):
            number = {"learning": 1, "review": 2, "relearning": 3}[state]
            cards = cards.filter(state=number, last_review__isnull=False)
        if kind := params.get("kind"):
            cards = cards.filter(item__kind=kind)
        if params.get("suspended") in ("1", "true"):
            cards = cards.filter(suspended=True)
        rows = list(cards.order_by("due", "id"))
        if tag := params.get("tag"):  # tags are a JSON list; filtered here for SQLite and Postgres
            rows = [c for c in rows if tag in (c.tags or [])]
        try:
            page = max(int(params.get("page", 1)), 1)
        except ValueError:
            page = 1
        chunk = rows[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]
        return Response(
            {
                "count": len(rows),
                "page": page,
                "pages": max((len(rows) + PAGE_SIZE - 1) // PAGE_SIZE, 1),
                "tags": sorted({t for c in rows for t in (c.tags or [])}),
                "cards": CardSerializer(chunk, many=True).data,
            }
        )


def _card(request, pk: int) -> Card:
    card = (
        Card.objects.select_related("item", "user").filter(pk=pk, user_id=request.user.id).first()
    )
    if card is None:
        raise Http404  # another learner's card looks the same as a missing one
    return card


class CardDetailView(APIView):
    """GET one card's memory state, history and forgetting curve (Anki's "card info")."""

    def get(self, request, pk: int):
        card = _card(request, pk)
        now = timezone.now()
        language = languages.language_of_level(card.item.level)
        scheduler = scheduler_from(card.user, deck_for(card.user, language), fuzzing=False)
        recall_now = curve = None
        if card.last_review and card.stability:
            fsrs_card = to_fsrs(card)
            recall_now = scheduler.get_card_retrievability(fsrs_card, now)
            horizon = max(30, round(card.stability * 3))
            curve = [
                {
                    "day": day,
                    "recall": round(
                        scheduler.get_card_retrievability(fsrs_card, now + timedelta(days=day)), 4
                    ),
                }
                for day in range(0, horizon + 1, max(horizon // 30, 1))
            ]
        history = [
            {
                "reviewed_at": log.reviewed_at,
                "rating": log.rating,
                "recall_before": log.retrievability_before,
                "stability_after": log.stability_after,
                "due_after": log.due_after,
            }
            for log in ReviewLog.objects.filter(card=card, user_id=request.user.id).order_by(
                "-reviewed_at"
            )[:100]
        ]
        return Response(
            {
                "card": CardSerializer(card).data,
                "stability": card.stability,
                "difficulty": card.difficulty,
                "recall_now": recall_now,
                "reviews": len(history),
                "curve": curve,
                "history": history,
                "source": card.item.source,
                "scheduler": card.scheduler,
            }
        )


class CardActionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["suspend", "unsuspend", "bury", "unbury", "reset"])
    tz = serializers.CharField(required=False, default="UTC")


class CardActionView(APIView):
    """POST suspend / unsuspend / bury (until tomorrow) / unbury / reset (forget) a card."""

    def post(self, request, pk: int):
        form = CardActionSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        action = form.validated_data["action"]
        with transaction.atomic():
            card = _card(request, pk)
            now = timezone.now()
            if action == "suspend":
                card.suspended = True
            elif action == "unsuspend":
                card.suspended = False
                card.tags = [t for t in (card.tags or []) if t != "leech"]
            elif action == "bury":
                tz = parse_tz(form.validated_data["tz"])
                card.buried_until = local_day_start(now, tz) + timedelta(days=1)
            elif action == "unbury":
                card.buried_until = None
            else:  # reset: start again as a new card; the review history is kept
                card.state, card.step = Card.State.LEARNING, 0
                card.stability = card.difficulty = card.last_review = None
                card.due, card.lapses, card.leitner_box = now, 0, None
            card.save()
        return Response({"card": CardSerializer(card).data})


# --- FR-FSRS-11 custom study ----------------------------------------------------------------
class CustomStudySerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=["ahead", "forgotten", "tag", "new"])
    days = serializers.IntegerField(min_value=1, max_value=365, required=False, default=3)
    tag = serializers.CharField(required=False, allow_blank=True, default="")
    limit = serializers.IntegerField(min_value=1, max_value=100, required=False, default=20)
    tz = serializers.CharField(required=False, default="UTC")


class CustomStudyView(APIView):
    """POST a one-off study session. Ratings go through the normal FSRS update, so reviewing
    early is handled by the model (a card remembered early gains less stability)."""

    def post(self, request):
        form = CustomStudySerializer(data=request.data)
        form.is_valid(raise_exception=True)
        mode, days, limit = (form.validated_data[k] for k in ("mode", "days", "limit"))
        profile = _profile(request)
        now = timezone.now()
        cards = _own_cards(profile).filter(suspended=False).select_related("item")
        if mode == "ahead":
            rows = list(
                cards.filter(due__gt=now, due__lte=now + timedelta(days=days)).order_by("due")[
                    :limit
                ]
            )
        elif mode == "forgotten":
            forgotten = ReviewLog.objects.filter(
                user=profile, rating=1, reviewed_at__gte=now - timedelta(days=days)
            ).values_list("card_id", flat=True)
            rows = list(cards.filter(id__in=set(forgotten)).order_by("due")[:limit])
        elif mode == "tag":
            tag = form.validated_data["tag"]
            rows = [c for c in cards.order_by("due") if tag in (c.tags or [])][:limit]
        else:
            before = set(cards.values_list("id", flat=True))
            introduce_new_cards(profile, now, parse_tz(form.validated_data["tz"]), extra=limit)
            rows = list(_own_cards(profile).exclude(id__in=before).select_related("item"))[:limit]
        return Response({"mode": mode, "count": len(rows), "cards": _with_previews(profile, rows)})


# --- FR-FSRS-12 import and export -----------------------------------------------------------
class ImportView(APIView):
    """POST an Anki .apkg or a CSV: notes become the learner's own words, introduced at the
    deck's new-cards-per-day pace like any other new card."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            return Response({"detail": "Choose a file to import.", "code": "no_file"}, status=400)
        if upload.size > anki_import.MAX_BYTES:
            return Response(
                {"detail": "The file is larger than 5 MB.", "code": "too_large"}, status=413
            )
        try:
            notes = anki_import.read_file(upload.name, upload.read())
        except anki_import.ImportProblem as exc:
            return Response({"detail": str(exc), "code": "import_problem"}, status=400)
        profile = _profile(request)
        level = profile.level or languages.levels_of(profile.target_language)[0]
        tag = f"import:{upload.name[:40]}"
        created = 0
        with transaction.atomic():
            for position, note in enumerate(notes):
                _, was_created = Item.objects.get_or_create(
                    added_by=profile,
                    kind=Item.Kind.VOCAB,
                    key=f"import:{note.guid}"[:120],
                    defaults={
                        "level": level,
                        "content": {
                            "expression": note.expression,
                            "reading": note.reading,
                            "meaning": note.meaning,
                            "tags": [tag],
                        },
                        "sequence": position,
                        "source": f"Imported by learner from {upload.name}"[:300],
                        "licence": "Learner's own file",
                    },
                )
                created += was_created
        return Response(
            {
                "notes": len(notes),
                "created": created,
                "already_imported": len(notes) - created,
                "tag": tag,
            },
            status=201,
        )


class ExportView(APIView):
    """GET all the caller's cards (every language) as CSV, with their FSRS state."""

    def get(self, request):
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(
            ["expression", "reading", "meaning", "level", "kind", "state", "due", "stability",
             "difficulty", "lapses", "suspended", "tags"]
        )  # fmt: skip
        cards = Card.objects.filter(user_id=request.user.id).select_related("item").order_by("id")
        for c in cards:
            content = c.item.content
            writer.writerow(
                [content.get("expression", ""), content.get("reading", ""),
                 content.get("meaning", ""), c.item.level, c.item.kind, c.get_state_display(),
                 c.due.isoformat(), c.stability, c.difficulty, c.lapses, c.suspended,
                 " ".join(c.tags or [])]
            )  # fmt: skip
        response = HttpResponse(out.getvalue(), content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="lotl-cards.csv"'
        return response

from django.conf import settings
from django.http import Http404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile

from .models import Card
from .scheduling import apply_rating, introduce_new_cards
from .serializers import AddWordSerializer, CardSerializer, ReviewInputSerializer
from .vocab import add_word

QUEUE_LIMIT = 100


class DueQueueView(APIView):
    """GET the learner's cards due now, oldest first (FR-FSRS-01).

    Also introduces today's new cards (up to FSRS_NEW_CARDS_PER_DAY) for the
    learner's level. Only the caller's own cards are ever returned.
    """

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        now = timezone.now()
        introduce_new_cards(profile, now)
        due = (
            Card.objects.filter(user=profile, due__lte=now)
            .select_related("item")
            .order_by("due", "id")
        )
        total = due.count()
        return Response(
            {
                "due_count": total,
                "new_per_day": settings.FSRS_NEW_CARDS_PER_DAY,
                "desired_retention": profile.desired_retention,
                "cards": CardSerializer(due[:QUEUE_LIMIT], many=True).data,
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
            )
        except Card.DoesNotExist:
            # Another learner's card and a missing card look the same (ADR-001).
            raise Http404 from None
        return Response(
            {"card": CardSerializer(card).data, "review_id": log.pk, "next_due": card.due},
            status=201,
        )


class AddWordView(APIView):
    """POST a word from a conversation to create (or find) the learner's card (FR-CHAT-03)."""

    def post(self, request):
        data = AddWordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        added = add_word(profile, **data.validated_data)
        return Response(
            {
                "card": CardSerializer(added.card).data,
                "created": added.card_created,
                "from_bank": added.from_bank,
            },
            status=201 if added.card_created else 200,
        )

from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.models import Profile
from core.mixins import UserScopedQuerysetMixin

from .conversation import chat_turn
from .llm import DialogueUnavailable
from .models import AIReport, Conversation
from .serializers import (
    ConversationCreateSerializer,
    ConversationSerializer,
    ConversationSummarySerializer,
    MessageInputSerializer,
    ReportInputSerializer,
)

UNAVAILABLE = {
    "detail": "The conversation partner is not available right now. Please try again shortly.",
    "code": "dialogue_unavailable",
}
RECENT_CONVERSATIONS = 20


class ConversationListCreateView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """GET the learner's recent conversations; POST starts a free chat (FR-CHAT-01)."""

    queryset = Conversation.objects.all()

    def get(self, request):
        recent = self.get_queryset().order_by("-updated_at")[:RECENT_CONVERSATIONS]
        return Response(ConversationSummarySerializer(recent, many=True).data)

    def post(self, request):
        data = ConversationCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        conversation = Conversation.objects.create(user=profile, mode=data.validated_data["mode"])
        return Response(ConversationSerializer(conversation).data, status=status.HTTP_201_CREATED)


class ConversationDetailView(UserScopedQuerysetMixin, generics.RetrieveAPIView):
    queryset = Conversation.objects.select_related("scenario")
    serializer_class = ConversationSerializer


class MessageView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST a learner message; returns feedback and the partner's reply."""

    queryset = Conversation.objects.select_related("user", "scenario")

    def post(self, request, pk):
        conversation = self.get_object()
        data = MessageInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if conversation.completed_at:
            raise ValidationError({"detail": "This conversation has finished."})
        try:
            updated, entries = self.respond(conversation, data.validated_data["text"])
        except DialogueUnavailable:
            return Response(UNAVAILABLE, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response(
            {
                "conversation": ConversationSerializer(updated).data,
                "first_new_index": len(updated.transcript) - len(entries),
                "messages": entries,
            },
            status=status.HTTP_201_CREATED,
        )

    def respond(self, conversation, text):
        return chat_turn(conversation, text)


class ReportView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST a report that a partner message was wrong (FR-CHAT-04)."""

    queryset = Conversation.objects.all()

    def post(self, request, pk):
        conversation = self.get_object()
        data = ReportInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        index = data.validated_data["message_index"]
        transcript = conversation.transcript
        if index >= len(transcript) or transcript[index].get("role") != "assistant":
            raise ValidationError({"message_index": "Only partner messages can be reported."})
        report, created = AIReport.objects.update_or_create(
            user_id=request.user.id,
            conversation=conversation,
            message_index=index,
            defaults={"note": data.validated_data["note"]},
        )
        return Response(
            {"id": report.pk, "message_index": index, "created_at": report.created_at},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

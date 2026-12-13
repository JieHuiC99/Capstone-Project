from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.models import Profile
from core import languages
from core.languages.learner import learner_levels
from core.mixins import UserScopedQuerysetMixin
from core.throttling import TurnRateThrottle

from . import report as session_report
from . import voice_practice
from .conversation import ConversationFinished, take_turn, turn_index
from .llm import DialogueUnavailable
from .models import AIReport, Conversation, Scenario
from .roleplay import opening_entry
from .serializers import (
    ConversationCreateSerializer,
    ConversationSerializer,
    ConversationSummarySerializer,
    MessageInputSerializer,
    ReportInputSerializer,
    ScenarioSerializer,
)
from .suggest import NothingToAnswer
from .suggest import suggest as suggest_replies
from .translate import NotTranslatable, translate

UNAVAILABLE = {
    "detail": "The conversation partner is not available right now. Please try again shortly.",
    "code": "dialogue_unavailable",
}
RECENT_CONVERSATIONS = 20
SAVED_CHATS = 30  # the saved-chats list


class ConversationListCreateView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """GET the learner's recent conversations; POST starts a free chat (FR-CHAT-01).

    POST {"mode": "voice"} starts a spoken practice conversation that opens with Lotl's
    question (FR-VOICE-07).

    POST {"resume": true} reopens the learner's most recent free chat (200) and only
    creates one (201) if there is none, so opening the Chat screen does not pile up
    empty conversations.
    """

    queryset = Conversation.objects.all()

    def get(self, request):
        """Newest first. ``?talks=1`` narrows this to the saved-chats list: free chats and
        spoken practices in the learner's current course that they actually took part in."""
        queryset = self.get_queryset().order_by("-updated_at")
        if request.query_params.get("talks"):
            profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
            queryset = queryset.filter(
                mode__in=[Conversation.Mode.CHAT, Conversation.Mode.VOICE],
                language=profile.target_language,
            )
            started = [
                c
                for c in queryset[: SAVED_CHATS * 3]
                if any(m.get("role") == "user" for m in c.transcript)
            ]
            return Response(ConversationSummarySerializer(started[:SAVED_CHATS], many=True).data)
        recent = queryset[:RECENT_CONVERSATIONS]
        return Response(ConversationSummarySerializer(recent, many=True).data)

    def post(self, request):
        data = ConversationCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        mode = data.validated_data["mode"]
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        if data.validated_data["resume"]:
            latest = (
                self.get_queryset()
                .filter(mode=mode, scenario__isnull=True, language=profile.target_language)
                .order_by("-updated_at")
                .first()
            )
            if latest is not None:
                return Response(ConversationSerializer(latest).data)
        transcript = []
        if mode == Conversation.Mode.VOICE:
            topic = data.validated_data.get("topic") or voice_practice.next_topic(
                recent_topics(self.get_queryset(), profile.target_language)
            )
            transcript = [voice_practice.opening_entry(profile.target_language, topic=topic)]
        conversation = Conversation.objects.create(
            user=profile, mode=mode, language=profile.target_language, transcript=transcript
        )
        return Response(ConversationSerializer(conversation).data, status=status.HTTP_201_CREATED)


def recent_topics(conversations, language: str, limit: int = 9) -> list[str]:
    """The topics of the learner's latest spoken practices in this course, newest first."""
    out = []
    recent = conversations.filter(mode=Conversation.Mode.VOICE, language=language).order_by(
        "-created_at"
    )
    for transcript in recent.values_list("transcript", flat=True)[:limit]:
        first = transcript[0] if transcript else {}
        if isinstance(first, dict) and first.get("topic"):
            out.append(first["topic"])
    return out


class ConversationDetailView(UserScopedQuerysetMixin, generics.RetrieveAPIView):
    queryset = Conversation.objects.select_related("scenario")
    serializer_class = ConversationSerializer


class MessageView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST a learner message; returns feedback and the partner's reply."""

    queryset = Conversation.objects.select_related("user", "scenario")
    throttle_classes = [TurnRateThrottle]

    def post(self, request, pk):
        conversation = self.get_object()
        data = MessageInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if conversation.completed_at:
            raise ValidationError({"detail": "This conversation has finished."})
        try:
            updated, entries = self.respond(
                conversation, data.validated_data["text"], data.validated_data.get("turn_id", "")
            )
        except DialogueUnavailable:
            return Response(UNAVAILABLE, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except ConversationFinished:
            raise ValidationError({"detail": "This conversation has finished."}) from None
        return Response(
            {
                "conversation": ConversationSerializer(updated).data,
                "first_new_index": turn_index(updated.transcript, entries),
                "messages": entries,
            },
            status=status.HTTP_201_CREATED,
        )

    def respond(self, conversation, text, turn_id=""):
        return take_turn(conversation, text, turn_id=turn_id)


class TranslateView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST {"index": n}: the translation of Lotl's message n, for subtitles (FR-CHAT-11)."""

    queryset = Conversation.objects.all()
    throttle_classes = [TurnRateThrottle]

    def post(self, request, pk):
        conversation = self.get_object()
        index = request.data.get("index")
        if not isinstance(index, int) or isinstance(index, bool):
            raise ValidationError({"index": "A message index is required."})
        try:
            text = translate(conversation, index)
        except NotTranslatable:
            raise ValidationError({"index": "That is not one of Lotl's messages."}) from None
        except DialogueUnavailable:
            return Response(UNAVAILABLE, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"index": index, "translation": text})


class SuggestView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST: two easy replies to Lotl's latest message, for Guided mode (14 Dec)."""

    queryset = Conversation.objects.all()
    throttle_classes = [TurnRateThrottle]

    def post(self, request, pk):
        conversation = self.get_object()
        try:
            replies = suggest_replies(conversation)
        except NothingToAnswer:
            raise ValidationError({"detail": "Lotl has not said anything yet."}) from None
        except DialogueUnavailable:
            return Response(UNAVAILABLE, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"replies": replies})


class SessionReportView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """GET a summary of one of the learner's conversations (FR-CHAT-10); no model call."""

    queryset = Conversation.objects.all()

    def get(self, request, pk):
        return Response(session_report.build(self.get_object()))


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


class ScenarioListView(generics.ListAPIView):
    """GET the roleplay scenarios of the learner's language (shared content, FR-RP-01)."""

    serializer_class = ScenarioSerializer
    pagination_class = None

    def get_queryset(self):
        return Scenario.objects.filter(
            published=True, level__in=learner_levels(self.request.user.id)
        )


class ScenarioStartView(generics.GenericAPIView):
    """POST to start a new roleplay conversation; the partner speaks first.

    An unpublished scenario cannot be started (404); its past conversations still open.
    """

    queryset = Scenario.objects.filter(published=True)

    def post(self, request, pk):
        scenario = self.get_object()
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        opening = opening_entry(scenario.script)
        pack = languages.for_level(scenario.level)
        opening["tokens"] = pack.tokens(opening["text"])
        conversation = Conversation.objects.create(
            user=profile,
            mode=Conversation.Mode.ROLEPLAY,
            language=pack.code,
            scenario=scenario,
            scenario_version=scenario.version,
            state=scenario.script["start"],
            transcript=[opening],
        )
        return Response(ConversationSerializer(conversation).data, status=status.HTTP_201_CREATED)

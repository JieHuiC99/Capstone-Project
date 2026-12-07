from django.conf import settings
from django.http import FileResponse, Http404
from rest_framework import generics, serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core.languages import levels_of
from core.mixins import UserScopedQuerysetMixin
from core.throttling import TurnRateThrottle
from dialogue.conversation import ConversationFinished, find_turn, turn_index
from dialogue.llm import DialogueUnavailable
from dialogue.models import Conversation
from dialogue.serializers import ConversationSerializer
from dialogue.views import UNAVAILABLE as DIALOGUE_UNAVAILABLE

from . import services
from .engines import AudioError, VoiceUnavailable
from .models import PracticeSentence, VoiceAttempt
from .serializers import (
    AttemptSerializer,
    AttemptTimingSerializer,
    PracticeSentenceSerializer,
    PracticeUploadSerializer,
    RepeatUploadSerializer,
    TurnUploadSerializer,
)

VOICE_UNAVAILABLE = {
    "detail": "Speech features are not available on the server right now.",
    "code": "voice_unavailable",
}


# Multipart overhead (boundaries, the device field) on top of the audio itself.
FORM_OVERHEAD_BYTES = 64 * 1024


def too_large(request) -> Response | None:
    """413 before parsing, so an oversized upload never reaches Django's temp files.

    Keeps the "recordings are never written to disk" guarantee (NFR-PRIV-01).
    """
    try:
        length = int(request.META.get("CONTENT_LENGTH") or 0)
    except ValueError:
        length = 0
    if length > settings.VOICE_MAX_UPLOAD_BYTES + FORM_OVERHEAD_BYTES:
        return Response(
            {"detail": "The recording is too large.", "code": "audio_too_large"}, status=413
        )
    return None


def feature_off(enabled: bool) -> Response | None:
    """503 without touching the speech engines when the feature is switched off (ADR-006)."""
    return None if enabled else Response(VOICE_UNAVAILABLE, status=503)


def audio_error(exc: AudioError) -> Response:
    return Response({"detail": str(exc), "code": "audio_invalid"}, status=400)


def wav_response(path) -> FileResponse:
    return FileResponse(open(path, "rb"), content_type="audio/wav")  # noqa: SIM115 (closed by Django)


class SentenceListView(generics.ListAPIView):
    """GET practice sentences for the learner's level (FR-VOICE-03)."""

    serializer_class = PracticeSentenceSerializer
    pagination_class = None

    def get_queryset(self):
        profile, _ = Profile.objects.get_or_create(user_id=self.request.user.id)
        if profile.level:
            return PracticeSentence.objects.filter(level=profile.level)
        return PracticeSentence.objects.filter(level__in=levels_of(profile.target_language))


class SentenceAudioView(APIView):
    """GET a model reading of a practice sentence (synthesised once, then cached)."""

    def get(self, request, pk):
        if off := feature_off(settings.VOICE_SERVER_TTS_ENABLED):
            return off
        sentence = generics.get_object_or_404(PracticeSentence, pk=pk)
        try:
            return wav_response(services.reference_audio(sentence))
        except VoiceUnavailable:
            return Response(VOICE_UNAVAILABLE, status=503)


class PracticeView(APIView):
    """POST a recording of a practice sentence; returns transcript, score and highlights."""

    throttle_classes = [TurnRateThrottle]

    def post(self, request):
        if off := feature_off(settings.VOICE_ASR_ENABLED):
            return off
        if rejected := too_large(request):
            return rejected
        data = PracticeUploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        sentence = generics.get_object_or_404(
            PracticeSentence, pk=data.validated_data["sentence_id"]
        )
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        try:
            attempt, result = services.practise(
                profile, sentence, data.validated_data["audio"].read(),
                data.validated_data["device"],
                kind=data.validated_data.get("mode", "practice"),
            )  # fmt: skip
        except AudioError as exc:
            return audio_error(exc)
        except VoiceUnavailable:
            return Response(VOICE_UNAVAILABLE, status=503)
        return Response(
            {
                "attempt": AttemptSerializer(attempt).data,
                "sentence": PracticeSentenceSerializer(sentence).data,
                "transcript": attempt.transcript,
                "score": result.score,
                "cer": round(result.cer, 4),
                "words": result.words,
                "extra": result.extra,
            },
            status=status.HTTP_201_CREATED,
        )


class ListeningInputSerializer(serializers.Serializer):
    sentence_id = serializers.IntegerField(min_value=1)
    answer = serializers.CharField(max_length=200, trim_whitespace=True)


class ListeningView(APIView):
    """POST what the learner typed after hearing a sentence; returns score and highlights.

    FR-VOICE-05. Works whether or not laptop speech recognition is on: the phone speaks the
    sentence and the answer is typed.
    """

    def post(self, request):
        data = ListeningInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        sentence = generics.get_object_or_404(
            PracticeSentence, pk=data.validated_data["sentence_id"]
        )
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        attempt, result = services.listen(profile, sentence, data.validated_data["answer"])
        return Response(
            {
                "attempt": AttemptSerializer(attempt).data,
                "sentence": PracticeSentenceSerializer(sentence).data,
                "answer": attempt.transcript,
                "score": result.score,
                "cer": round(result.cer, 4),
                "words": result.words,
                "extra": result.extra,
            },
            status=status.HTTP_201_CREATED,
        )


class ConversationVoiceView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST a spoken message to a chat or roleplay; returns the turn plus the reply audio id."""

    queryset = Conversation.objects.select_related("user", "scenario")
    throttle_classes = [TurnRateThrottle]

    def post(self, request, pk):
        if off := feature_off(settings.VOICE_ASR_ENABLED):
            return off
        if rejected := too_large(request):
            return rejected
        conversation = self.get_object()
        data = TurnUploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        turn_id = data.validated_data["turn_id"]
        if (saved := find_turn(conversation.transcript, turn_id)) is not None:
            # A retry after the app timed out: the turn is already saved; no second ASR run.
            return Response(
                {
                    "conversation": ConversationSerializer(conversation).data,
                    "first_new_index": turn_index(conversation.transcript, saved),
                    "messages": saved,
                    "attempt": None,
                },
                status=status.HTTP_200_OK,
            )
        if conversation.completed_at:
            raise ValidationError({"detail": "This conversation has finished."})
        try:
            updated, entries, attempt = services.converse(
                conversation,
                data.validated_data["audio"].read(),
                data.validated_data["device"],
                turn_id=turn_id,
            )
        except AudioError as exc:
            return audio_error(exc)
        except VoiceUnavailable:
            return Response(VOICE_UNAVAILABLE, status=503)
        except DialogueUnavailable:
            return Response(DIALOGUE_UNAVAILABLE, status=503)
        except ConversationFinished:
            raise ValidationError({"detail": "This conversation has finished."}) from None
        return Response(
            {
                "conversation": ConversationSerializer(updated).data,
                "first_new_index": turn_index(updated.transcript, entries),
                "messages": entries,
                "attempt": AttemptSerializer(attempt).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ConversationRepeatView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST a recording of the learner saying a sentence of their conversation again.

    FR-VOICE-08: "Say it again" under a spoken turn. The sentence must be one of the learner's
    own messages, its corrected form or its more natural wording; the score and highlighted
    words are the same as in speaking practice.
    """

    throttle_classes = [TurnRateThrottle]

    queryset = Conversation.objects.select_related("user")

    def post(self, request, pk):
        if off := feature_off(settings.VOICE_ASR_ENABLED):
            return off
        if rejected := too_large(request):
            return rejected
        conversation = self.get_object()
        data = RepeatUploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        text = data.validated_data["text"]
        if text not in services.repeat_targets(conversation):
            raise ValidationError({"text": "Choose a sentence from this conversation."})
        try:
            attempt, result = services.repeat(
                conversation, text, data.validated_data["audio"].read(),
                data.validated_data["device"],
            )  # fmt: skip
        except AudioError as exc:
            return audio_error(exc)
        except VoiceUnavailable:
            return Response(VOICE_UNAVAILABLE, status=503)
        return Response(
            {
                "attempt": AttemptSerializer(attempt).data,
                "reference": text,
                "transcript": attempt.transcript,
                "score": result.score,
                "cer": round(result.cer, 4),
                "words": result.words,
                "extra": result.extra,
            },
            status=status.HTTP_201_CREATED,
        )


class AttemptView(UserScopedQuerysetMixin, generics.RetrieveUpdateAPIView):
    """GET one of the learner's attempts; PATCH adds the phone's end-to-end time."""

    queryset = VoiceAttempt.objects.all()
    http_method_names = ["get", "patch", "head", "options"]

    def get_serializer_class(self):
        return AttemptTimingSerializer if self.request.method == "PATCH" else AttemptSerializer

    def update(self, request, *args, **kwargs):
        kwargs["partial"] = True
        super().update(request, *args, **kwargs)
        return Response(AttemptSerializer(self.get_object()).data)


class AttemptAudioView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """GET the synthesised reply for one of the learner's spoken turns."""

    queryset = VoiceAttempt.objects.all()

    def get(self, request, pk):
        attempt = self.get_object()
        if not attempt.reply_audio:
            raise Http404
        path = services.media_root() / attempt.reply_audio
        if not path.exists():
            raise Http404
        return wav_response(path)


class VoiceDataView(APIView):
    """DELETE all of the learner's voice data (FR-PRIV-01)."""

    def delete(self, request):
        return Response(services.delete_voice_data(request.user.id))

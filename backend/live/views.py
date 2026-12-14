"""Live-room endpoints (FR-LIVE-01..04, NFR-PRIV-03, ADR-020).

Every endpoint needs a verified token (ADR-001). A room is looked up only among the caller's
own memberships, so another pair's room is 404, exactly like a room that does not exist.
While LIVE_ROOMS_ENABLED is off every endpoint is 404, and /api/features/ says so.
"""

from django.conf import settings
from django.http import Http404
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from learning.serializers import CardSerializer
from tutoring.views import shared_summary
from voice import views as voice_views
from voice.engines import AudioError, VoiceUnavailable
from voice.serializers import AttemptSerializer, DeviceField

from . import services
from .models import LiveRoom

ROOM_FULL = {"detail": "This room already has two people.", "code": "room_full"}
OWN_ROOM = {
    "detail": (
        "This is your own room. Your partner must join with their own account, "
        "on their own device or in a private window."
    ),
    "code": "own_room",
}
NOT_ACTIVE = {
    "detail": "The room is not open for messages (both people must agree first).",
    "code": "not_active",
}


class LiveView(APIView):
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)  # authentication first (401 before 404)
        if not settings.LIVE_ROOMS_ENABLED:
            raise Http404

    def handle_exception(self, exc):
        if isinstance(exc, services.RoomNotFound):
            exc = Http404()
        elif isinstance(exc, services.RoomFull):
            return Response(ROOM_FULL, status=status.HTTP_409_CONFLICT)
        elif isinstance(exc, services.OwnRoom):
            return Response(OWN_ROOM, status=status.HTTP_409_CONFLICT)
        elif isinstance(exc, services.LanguageMismatch):
            return Response(
                {
                    "detail": (
                        f"This room is for {exc.room_language}, but your course is "
                        f"{exc.own_language}. Switch your course to {exc.room_language} "
                        "(Profile → Course and level) to join, or ask your partner to open "
                        f"a {exc.own_language} room."
                    ),
                    "code": "language_mismatch",
                },
                status=status.HTTP_409_CONFLICT,
            )
        elif isinstance(exc, services.NotActive):
            return Response(NOT_ACTIVE, status=status.HTTP_409_CONFLICT)
        elif isinstance(exc, services.BadRequest):
            return Response({"detail": str(exc), "code": "invalid"}, status=400)
        return super().handle_exception(exc)

    def profile(self, request) -> Profile:
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        return profile

    def room(self, request, pk: int) -> LiveRoom:
        return services.member_room(request.user.id, pk)


class CreateInput(serializers.Serializer):
    mode = serializers.ChoiceField(choices=LiveRoom.Mode.choices, default=LiveRoom.Mode.PEER)
    topic = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    scenario = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    tutor_link = serializers.IntegerField(required=False, min_value=1)

    def validate(self, data):
        if data["mode"] == LiveRoom.Mode.TUTOR and not data.get("tutor_link"):
            raise serializers.ValidationError({"tutor_link": "A tutor room needs a tutor link."})
        return data


class JoinInput(serializers.Serializer):
    code = serializers.CharField(max_length=20)


class MessageInput(serializers.Serializer):
    text = serializers.CharField(max_length=services.MAX_TEXT, trim_whitespace=True)
    client_msg_id = serializers.RegexField(r"^[A-Za-z0-9_-]{1,40}$")


class VoiceInput(serializers.Serializer):
    audio = serializers.FileField()
    device = DeviceField(required=False, default=dict)


class VoiceSendInput(serializers.Serializer):
    attempt_id = serializers.IntegerField(min_value=1)
    client_msg_id = serializers.RegexField(r"^[A-Za-z0-9_-]{1,40}$")


class AcceptInput(serializers.Serializer):
    words = serializers.ListField(
        child=serializers.CharField(max_length=60), max_length=services.MAX_ACCEPT
    )


class TopicsView(LiveView):
    """GET the topic cards and roleplays for the caller's level (FR-LIVE-03)."""

    def get(self, request):
        from dialogue.models import Scenario

        level = services._level_of(self.profile(request))
        return Response(
            {
                "level": level,
                "topics": [
                    {k: v for k, v in t.items() if k != "hints"} for t in services.topics_for(level)
                ],
                "roleplays": [
                    {"slug": s.slug, "title": s.title}
                    for s in Scenario.objects.filter(level=level, published=True).order_by("id")
                ],
            }
        )


class RoomsView(LiveView):
    """POST: open a room with a 6-character code (FR-LIVE-01); the app draws the QR."""

    def post(self, request):
        data = CreateInput(data=request.data)
        data.is_valid(raise_exception=True)
        room = services.create_room(self.profile(request), **data.validated_data)
        return Response(services.state(room, request.user.id), status=status.HTTP_201_CREATED)


class JoinView(LiveView):
    """POST {code}: wrong or expired code 404; a room that already has two people 409."""

    def post(self, request):
        data = JoinInput(data=request.data)
        data.is_valid(raise_exception=True)
        room = services.join(self.profile(request), data.validated_data["code"])
        return Response(services.state(self.room(request, room.pk), request.user.id))


class RoomView(LiveView):
    def get(self, request, pk: int):
        return Response(services.state(self.room(request, pk), request.user.id))


class ConsentView(LiveView):
    """POST: the caller agrees to talk (NFR-PRIV-03); the room starts when both agree."""

    def post(self, request, pk: int):
        room = services.consent(self.room(request, pk), request.user.id)
        return Response(services.state(self.room(request, room.pk), request.user.id))


class MessagesView(LiveView):
    """GET ?after=<seq> (members only); POST {text, client_msg_id} (idempotent).

    The POST answer is the author's view plus ``partner``: what Django lets the other member
    see. The realtime service forwards that to the partner without another request.
    """

    def get(self, request, pk: int):
        room = self.room(request, pk)
        try:
            after = int(request.query_params.get("after", "0"))
        except ValueError:
            after = 0
        messages = services.messages_after(room, after)
        return Response(
            {
                "status": room.status,
                "last_seq": room.last_seq,
                "messages": [services.message_json(m, request.user.id) for m in messages],
            }
        )

    def post(self, request, pk: int):
        data = MessageInput(data=request.data)
        data.is_valid(raise_exception=True)
        message, created = services.post_message(
            pk,
            request.user.id,
            data.validated_data["text"],
            data.validated_data["client_msg_id"],
        )
        return Response(
            {
                **services.message_json(message, request.user.id),
                "partner": services.partner_json(message),
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


VOICE_LANGUAGE = {
    "detail": "Speaking is not available for this language yet; please type.",
    "code": "language_unsupported",
}


class VoiceView(LiveView):
    """POST a push-to-talk recording: returns what was heard; nothing is sent yet."""

    def post(self, request, pk: int):
        if off := voice_views.feature_off(settings.VOICE_ASR_ENABLED):
            return off
        if rejected := voice_views.too_large(request):
            return rejected
        room = self.room(request, pk)
        data = VoiceInput(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            attempt = services.recognise_turn(
                room,
                request.user.id,
                data.validated_data["audio"].read(),
                data.validated_data["device"],
            )
        except services.LanguageUnsupported:
            return Response(VOICE_LANGUAGE, status=400)
        except AudioError as exc:
            return voice_views.audio_error(exc)
        except VoiceUnavailable:
            return Response(voice_views.VOICE_UNAVAILABLE, status=503)
        return Response(
            {"transcript": attempt.transcript, "attempt": AttemptSerializer(attempt).data},
            status=status.HTTP_201_CREATED,
        )


class VoiceSendView(LiveView):
    """POST {attempt_id, client_msg_id}: send the recognised text, exactly as it was heard."""

    def post(self, request, pk: int):
        data = VoiceSendInput(data=request.data)
        data.is_valid(raise_exception=True)
        message, created = services.send_voice_turn(
            pk,
            request.user.id,
            data.validated_data["attempt_id"],
            data.validated_data["client_msg_id"],
        )
        return Response(
            {
                **services.message_json(message, request.user.id),
                "partner": services.partner_json(message),
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class HintView(LiveView):
    """GET ?index=n: a private prompt after a silence; never added to the transcript."""

    def get(self, request, pk: int):
        try:
            index = max(int(request.query_params.get("index", "0")), 0)
        except ValueError:
            index = 0
        return Response(services.hint(self.room(request, pk), index))


class EndView(LiveView):
    """POST: end the room for both members and write each one's private summary."""

    def post(self, request, pk: int):
        room = services.end(self.room(request, pk))
        return Response(services.own_summary(room, request.user.id).payload)


class SummaryView(LiveView):
    def get(self, request, pk: int):
        summary = services.own_summary(self.room(request, pk), request.user.id)
        return Response({**summary.payload, "accepted_at": summary.accepted_at})


class AcceptView(LiveView):
    """POST {words: [expression, ...]}: only now are cards created (FR-LIVE-03)."""

    def post(self, request, pk: int):
        data = AcceptInput(data=request.data)
        data.is_valid(raise_exception=True)
        summary = services.own_summary(self.room(request, pk), request.user.id)
        added = services.accept(summary, self.profile(request), data.validated_data["words"])
        return Response(
            {
                "cards": [CardSerializer(a.card).data for a in added],
                "created": sum(1 for a in added if a.card_created),
            }
        )


class TutorPanelView(LiveView):
    """GET (FR-LIVE-04): the tutor of a tutor room sees only what the learner shares."""

    def get(self, request, pk: int):
        room = self.room(request, pk)
        link = room.tutor_link
        if (
            room.mode != LiveRoom.Mode.TUTOR
            or link is None
            or not link.active
            or link.tutor_id != request.user.id
        ):
            raise Http404
        return Response(shared_summary(link))


class LatencyInput(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["message"], default="message")
    samples_ms = serializers.ListField(
        child=serializers.FloatField(min_value=0, max_value=60_000), min_length=1, max_length=500
    )
    sent = serializers.IntegerField(min_value=1, max_value=1000)
    lost = serializers.IntegerField(min_value=0, max_value=1000, default=0)
    path = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    device = DeviceField(required=False, default=dict)

    def validate(self, data):
        if len(data["samples_ms"]) + data["lost"] > data["sent"]:
            raise serializers.ValidationError("More samples and losses than messages sent.")
        return data


class LatencyView(LiveView):
    """POST a measure-mode run (NFR-PERF-05): round-trip timings only, members only."""

    def post(self, request, pk: int):
        from .models import LiveLatencyRun

        room = self.room(request, pk)
        data = LatencyInput(data=request.data)
        data.is_valid(raise_exception=True)
        run = LiveLatencyRun.objects.create(
            room=room,
            user_id=request.user.id,
            **{
                **data.validated_data,
                "samples_ms": [round(s, 1) for s in data.validated_data["samples_ms"]],
            },
        )
        return Response({"id": run.pk, "n": len(run.samples_ms)}, status=status.HTTP_201_CREATED)

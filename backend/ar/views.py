"""Camera AR endpoints (FR-AR-01..03, NFR-PRIV-02, ADR-016).

Every endpoint needs a verified token (ADR-001) and answers only from the caller's own rows:
another learner's card, or an item that is not an AR object in the caller's language, is 404.
All of them return 503 while VISION_AR_ENABLED is off.
"""

from django.conf import settings
from django.http import Http404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from accounts.models import Profile
from learning.models import Card, Item
from learning.vocab import card_for_item
from voice import views as voice_views
from voice.engines import AudioError, VoiceUnavailable
from voice.serializers import AttemptSerializer, UploadSerializer

from . import services
from .engines import DetectorUnavailable, FrameError
from .serializers import (
    CardRequestSerializer,
    FrameSerializer,
    HuntResultSerializer,
    IdentifySerializer,
)

AR_UNAVAILABLE = {"detail": "Camera AR is not available on the server.", "code": "ar_unavailable"}
DETECTOR_UNAVAILABLE = {
    "detail": "Object detection is not running on the server right now.",
    "code": "detector_unavailable",
}
FRAME_INVALID = {"detail": "The camera frame could not be read.", "code": "frame_invalid"}
FRAME_TOO_LARGE = {"detail": "The camera frame is too large.", "code": "frame_too_large"}
NOT_SEEN = {
    "detail": "Lotl has not seen that object yet. Point the camera at it.",
    "code": "not_seen",
}
SAY_UNSUPPORTED = {
    "detail": "Say it is not available for this language yet.",
    "code": "language_unsupported",
}
# Multipart overhead (boundary, field names, upload_ms) on top of the JPEG itself.
FORM_OVERHEAD_BYTES = 16 * 1024


class FrameRateThrottle(SimpleRateThrottle):
    """Per-learner limit on camera frames (NFR-PRIV-02), rate from AR_RATE (e.g. 90/min)."""

    scope = "ar"

    def get_rate(self):
        return settings.AR_RATE

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": request.user.id}


def ar_off() -> Response | None:
    return None if settings.VISION_AR_ENABLED else Response(AR_UNAVAILABLE, status=503)


def words_off() -> Response | None:
    """Word list and Save to cards also serve on-device detection (ADR-030)."""
    if settings.VISION_AR_ENABLED or settings.AR_ON_DEVICE:
        return None
    return Response(AR_UNAVAILABLE, status=503)


def frame_too_large(request) -> Response | None:
    """413 before parsing, so an oversized frame never reaches Django's temporary files."""
    try:
        length = int(request.META.get("CONTENT_LENGTH") or 0)
    except ValueError:
        length = 0
    if length > settings.AR_MAX_FRAME_BYTES + FORM_OVERHEAD_BYTES:
        return Response(FRAME_TOO_LARGE, status=413)
    return None


def profile_of(request) -> Profile:
    profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
    return profile


class DetectView(APIView):
    """POST one camera frame (JPEG, <= 500 KB); returns tags for the mapped objects (FR-AR-01).

    The frame is processed in memory, passed to the local detector and dropped. It is never
    written to disk, the database, the cache or a log (NFR-PRIV-02).
    """

    throttle_classes = [FrameRateThrottle]

    def post(self, request):
        if off := ar_off():
            return off
        if rejected := frame_too_large(request):
            return rejected
        data = FrameSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        upload = data.validated_data["frame"]
        if upload.size > settings.AR_MAX_FRAME_BYTES:
            return Response(FRAME_TOO_LARGE, status=413)
        profile = profile_of(request)
        services.report_previous(
            profile,
            data.validated_data.get("previous_frame_id"),
            data.validated_data.get("previous_client_ms"),
        )
        try:
            result = services.detect(profile, upload.read(), data.validated_data["device"])
        except FrameError:
            return Response(FRAME_INVALID, status=400)
        except DetectorUnavailable:
            return Response(DETECTOR_UNAVAILABLE, status=503)
        return Response(result)


class IdentifyView(APIView):
    """POST a frame and an optional crop; returns the best matching words (FR-AR-04, ADR-017).

    Same limits as DetectView (500 KB, per-learner rate, off when AR is off); the frame is
    processed in memory and never stored (NFR-PRIV-02).
    """

    throttle_classes = [FrameRateThrottle]

    def post(self, request):
        if off := ar_off():
            return off
        if rejected := frame_too_large(request):
            return rejected
        data = IdentifySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        upload = data.validated_data["frame"]
        if upload.size > settings.AR_MAX_FRAME_BYTES:
            return Response(FRAME_TOO_LARGE, status=413)
        try:
            result = services.identify(
                profile_of(request),
                upload.read(),
                data.validated_data["crop"],
                data.validated_data["device"],
            )
        except FrameError:
            return Response(FRAME_INVALID, status=400)
        except DetectorUnavailable:
            return Response(DETECTOR_UNAVAILABLE, status=503)
        return Response(result)


class VocabularyView(APIView):
    """GET the words for every object the on-device detector can name (FR-AR-01, ADR-030)."""

    def get(self, request):
        if off := words_off():
            return off
        return Response(services.vocabulary(profile_of(request)))


class CardView(APIView):
    """POST {item_id}: add the learner's card for a tapped tag (FR-AR-01); never a duplicate."""

    def post(self, request):
        if off := words_off():
            return off
        data = CardRequestSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        profile = profile_of(request)
        try:
            item = services.mapped_item(profile, data.validated_data["item_id"])
        except Item.DoesNotExist:
            raise Http404 from None
        card, created = card_for_item(profile, item)
        return Response(
            {"card_id": card.pk, "created": created, "status": services.status_of(card)},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class HuntView(APIView):
    """GET up to 5 objects to find: the caller's due, then least-remembered AR words (FR-AR-02)."""

    def get(self, request):
        if off := ar_off():
            return off
        targets = services.hunt_targets(profile_of(request))
        return Response(
            {
                "targets": [
                    {
                        "card_id": t.card.pk,
                        "item": services.item_json(t.card.item),
                        "hint": t.card.item.content.get("meaning", ""),
                        "reason": t.reason,
                        "recall": round(t.recall, 3) if t.recall is not None else None,
                    }
                    for t in targets
                ],
                "seen_seconds": settings.AR_SEEN_SECONDS,
            }
        )


class HuntResultView(APIView):
    """POST {outcome}: found = Good, found after hint = Hard, gave up = Again, skip = no review."""

    def post(self, request, card_id):
        if off := ar_off():
            return off
        data = HuntResultSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            log = services.hunt_result(
                profile_of(request),
                card_id,
                data.validated_data["outcome"],
                data.validated_data.get("client_review_id"),
            )
        except Card.DoesNotExist:
            raise Http404 from None
        except services.NotSeen:
            return Response(NOT_SEEN, status=409)
        if log is None:
            return Response({"reviewed": False}, status=status.HTTP_200_OK)
        card = log.card
        return Response(
            {
                "reviewed": True,
                "review_id": log.pk,
                "rating": log.rating,
                "source": log.source,
                "card": {"id": card.pk, "due": card.due, "status": services.status_of(card)},
            },
            status=status.HTTP_201_CREATED,
        )


class SayView(APIView):
    """POST a recording of a hidden AR word; returns score and the revealed word (FR-AR-03)."""

    def post(self, request, item_id):
        if off := ar_off():
            return off
        if off := voice_views.feature_off(settings.VOICE_ASR_ENABLED):
            return off
        if rejected := voice_views.too_large(request):
            return rejected
        profile = profile_of(request)
        try:
            item = services.mapped_item(profile, item_id)
        except Item.DoesNotExist:
            raise Http404 from None
        data = UploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            attempt, result = services.say(
                profile, item, data.validated_data["audio"].read(), data.validated_data["device"]
            )
        except services.LanguageUnsupported:
            return Response(SAY_UNSUPPORTED, status=400)
        except AudioError as exc:
            return voice_views.audio_error(exc)
        except VoiceUnavailable:
            return Response(voice_views.VOICE_UNAVAILABLE, status=503)
        return Response(
            {
                "attempt": AttemptSerializer(attempt).data,
                "item": services.item_json(item),
                "transcript": attempt.transcript,
                "score": result.score,
                "cer": round(result.cer, 4),
                "words": result.words,
            },
            status=status.HTTP_201_CREATED,
        )

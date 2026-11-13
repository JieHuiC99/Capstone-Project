"""Tutor API (FR-TUTOR-01..03, ADR-015).

Authorisation rule: a tutor sees a learner's data only through an *active* link the learner
created, and only the scopes the learner switched on. Anything else is a 404, the same as a
missing object (ADR-001). No payment is ever taken; bookings are requests.
"""

from decimal import Decimal

from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core import languages
from learning.models import Card, Item

from .models import DEFAULT_SCOPES, Assignment, BookingRequest, TutorLink, TutorProfile

SCOPES = tuple(DEFAULT_SCOPES)
MAX_WORDS = 50


def _profile(request) -> Profile:
    profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
    return profile


def _name(profile: Profile | None) -> str:
    if profile is None:
        return ""
    tutor = getattr(profile, "tutor_profile", None)
    return (tutor.display_name if tutor else profile.display_name) or "Your tutor"


def _link_payload(link: TutorLink, viewer: str) -> dict:
    return {
        "id": link.pk,
        "code": link.code if viewer == "learner" else None,
        "scopes": link.scopes,
        "tutor": _name(link.tutor) if link.tutor else None,
        "learner": (link.learner.display_name or "Learner") if viewer == "tutor" else None,
        "language": link.learner.target_language if viewer == "tutor" else None,
        "level": link.learner.level if viewer == "tutor" else None,
        "status": "revoked" if link.revoked_at else "active" if link.tutor_id else "waiting",
        "created_at": link.created_at,
        "accepted_at": link.accepted_at,
    }


class ScopesInput(serializers.Serializer):
    progress = serializers.BooleanField(required=False)
    weak_points = serializers.BooleanField(required=False)
    exam_results = serializers.BooleanField(required=False)


# --- learner side ---------------------------------------------------------------------------
class LearnerLinksView(APIView):
    """GET the learner's tutor links; POST to create an invite code (with chosen scopes)."""

    def get(self, request):
        links = TutorLink.objects.filter(learner_id=request.user.id).select_related("tutor")
        return Response(
            {"links": [_link_payload(link, "learner") for link in links.order_by("-created_at")]}
        )

    def post(self, request):
        form = ScopesInput(data=request.data)
        form.is_valid(raise_exception=True)
        link = TutorLink.objects.create(
            learner=_profile(request), scopes={**DEFAULT_SCOPES, **form.validated_data}
        )
        return Response(_link_payload(link, "learner"), status=201)


class LearnerLinkView(APIView):
    """PATCH the scopes of one of the learner's links; DELETE revokes it."""

    def _link(self, request, pk) -> TutorLink:
        link = TutorLink.objects.filter(pk=pk, learner_id=request.user.id).first()
        if link is None:
            raise Http404
        return link

    def patch(self, request, pk: int):
        form = ScopesInput(data=request.data)
        form.is_valid(raise_exception=True)
        link = self._link(request, pk)
        link.scopes = {**link.scopes, **form.validated_data}
        link.save(update_fields=["scopes"])
        return Response(_link_payload(link, "learner"))

    def delete(self, request, pk: int):
        link = self._link(request, pk)
        link.revoked_at = timezone.now()
        link.save(update_fields=["revoked_at"])
        return Response(_link_payload(link, "learner"))


class AssignmentsView(APIView):
    """GET word lists from the learner's tutors (active links only)."""

    def get(self, request):
        items = (
            Assignment.objects.filter(
                link__learner_id=request.user.id, link__revoked_at__isnull=True
            )
            .select_related("link__tutor__tutor_profile")
            .order_by("-created_at")[:20]
        )
        return Response(
            {
                "assignments": [
                    {
                        "id": a.pk,
                        "title": a.title,
                        "tutor": _name(a.link.tutor),
                        "words": a.words,
                        "accepted": a.accepted_at is not None,
                        "created_at": a.created_at,
                    }
                    for a in items
                ]
            }
        )


class AcceptAssignmentView(APIView):
    """POST: the learner adds the tutor's word list to their own cards."""

    def post(self, request, pk: int):
        with transaction.atomic():
            assignment = (
                Assignment.objects.select_for_update()
                .filter(pk=pk, link__learner_id=request.user.id, link__revoked_at__isnull=True)
                .first()
            )
            if assignment is None:
                raise Http404
            if assignment.accepted_at:
                return Response({"added": 0, "already": True})
            learner = assignment.link.learner
            level = learner.level or languages.levels_of(learner.target_language)[0]
            now = timezone.now()
            added = 0
            for position, word in enumerate(assignment.words):
                item, _ = Item.objects.get_or_create(
                    added_by=learner,
                    kind=Item.Kind.VOCAB,
                    key=f"tutor:{assignment.pk}:{position}",
                    defaults={
                        "level": level,
                        "content": {**word, "tags": [f"tutor:{assignment.title}"[:60]]},
                        "source": f"Assigned by tutor ({_name(assignment.link.tutor)})"[:300],
                        "licence": "Shared by the learner's tutor",
                    },
                )
                _, created = Card.objects.get_or_create(
                    user=learner, item=item, template=Card.Template.RECOGNITION,
                    defaults={"state": Card.State.LEARNING, "step": 0, "due": now,
                              "tags": item.content["tags"]},
                )  # fmt: skip
                added += created
            assignment.accepted_at = now
            assignment.save(update_fields=["accepted_at"])
        return Response({"added": added, "already": False})


# --- tutor side -----------------------------------------------------------------------------
def _tutor(request) -> Profile:
    profile = _profile(request)
    if profile.role != Profile.Role.TUTOR:
        raise Http404  # learners have no tutor endpoints
    return profile


class JoinInput(serializers.Serializer):
    code = serializers.CharField(max_length=12)


class JoinView(APIView):
    """POST an invite code: the tutor is linked to that learner (once; codes are single-use)."""

    def post(self, request):
        form = JoinInput(data=request.data)
        form.is_valid(raise_exception=True)
        tutor = _tutor(request)
        code = form.validated_data["code"].strip().upper()
        with transaction.atomic():
            link = (
                TutorLink.objects.select_for_update()
                .filter(code=code, revoked_at__isnull=True)
                .first()
            )
            if link is None or link.tutor_id is not None or link.learner_id == tutor.user_id:
                return Response(
                    {"detail": "This code is not valid or was already used.", "code": "bad_code"},
                    status=400,
                )
            link.tutor = tutor
            link.accepted_at = timezone.now()
            link.save(update_fields=["tutor", "accepted_at"])
        return Response(_link_payload(link, "tutor"), status=201)


class TutorLearnersView(APIView):
    """GET the tutor's active learners."""

    def get(self, request):
        tutor = _tutor(request)
        links = TutorLink.objects.filter(tutor=tutor, revoked_at__isnull=True).select_related(
            "learner"
        )
        return Response({"learners": [_link_payload(link, "tutor") for link in links]})


def _active_link(request, pk: int) -> TutorLink:
    tutor = _tutor(request)
    link = TutorLink.objects.select_related("learner").filter(pk=pk, tutor=tutor).first()
    if link is None or not link.active:
        raise Http404
    return link


class LearnerSummaryView(APIView):
    """GET what the learner shares with this tutor: only the scopes they switched on."""

    def get(self, request, pk: int):
        from zoneinfo import ZoneInfo

        link = _active_link(request, pk)
        learner_id = link.learner_id
        out = {"link": _link_payload(link, "tutor")}
        if link.allows("progress"):
            from dashboard.learner_model import learner_model
            from dashboard.stats import learner_stats

            stats = learner_stats(learner_id, days=30, tz=ZoneInfo("UTC"))
            out["progress"] = {
                "streak": stats["streak"],
                "retention": stats["retention"],
                "cards": stats["cards"],
                "reviews_per_day": stats["reviews_per_day"],
                "learner_model": learner_model(learner_id, tz=ZoneInfo("UTC")),
            }
        if link.allows("weak_points"):
            from learning.weak_points import weak_points

            out["weak_points"] = weak_points(learner_id)
        if link.allows("exam_results"):
            from cert.models import CertAttempt, PaperAttempt

            mocks = CertAttempt.objects.filter(user_id=learner_id, submitted_at__isnull=False)
            papers = PaperAttempt.objects.filter(user_id=learner_id, marked_at__isnull=False)
            out["exam_results"] = {
                "mock_tests": [
                    {
                        "date": a.submitted_at,
                        "level": a.level,
                        "score": float(a.score),
                        "max": float(a.max_score),
                    }
                    for a in mocks.order_by("-submitted_at")[:10]
                ],
                "past_papers": [
                    {
                        "label": p.label,
                        "exam": p.exam,
                        "date": p.marked_at,
                        "total": p.result["total"],
                        "total_max": p.result["total_max"],
                        "passed": p.result.get("passed"),
                    }
                    for p in papers.order_by("-marked_at")[:10]
                ],
            }
        return Response(out)


class WordInput(serializers.Serializer):
    expression = serializers.CharField(max_length=60)
    reading = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    meaning = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")


class AssignInput(serializers.Serializer):
    title = serializers.CharField(max_length=80)
    words = WordInput(many=True)

    def validate_words(self, value):
        if not 1 <= len(value) <= MAX_WORDS:
            raise serializers.ValidationError(f"Give 1 to {MAX_WORDS} words.")
        return value


class AssignView(APIView):
    """POST a word list for a linked learner (they accept it before cards are made)."""

    def post(self, request, pk: int):
        link = _active_link(request, pk)
        form = AssignInput(data=request.data)
        form.is_valid(raise_exception=True)
        assignment = Assignment.objects.create(
            link=link, title=form.validated_data["title"], words=form.validated_data["words"]
        )
        return Response({"id": assignment.pk, "title": assignment.title}, status=201)


# --- directory and bookings (no payments) ---------------------------------------------------
def _tutor_payload(t: TutorProfile) -> dict:
    return {
        "id": t.pk,
        "name": t.display_name,
        "languages": t.languages,
        "levels": t.levels,
        "rate_myr": str(t.rate_myr),
        "bio": t.bio,
        "availability": t.availability,
        "is_demo": t.is_demo,
    }


class DirectoryView(APIView):
    """GET listed tutors, optionally for one language (demo profiles are marked)."""

    def get(self, request):
        tutors = TutorProfile.objects.filter(listed=True).order_by("is_demo", "display_name")
        language = request.query_params.get("language")
        rows = [t for t in tutors if not language or language in (t.languages or [])]
        return Response({"tutors": [_tutor_payload(t) for t in rows]})


class TutorProfileInput(serializers.ModelSerializer):
    class Meta:
        model = TutorProfile
        fields = [
            "display_name",
            "languages",
            "levels",
            "rate_myr",
            "bio",
            "availability",
            "listed",
        ]

    def validate_languages(self, value):
        if not isinstance(value, list) or any(not languages.is_available(c) for c in value):
            raise serializers.ValidationError("Use language codes such as ja, ko, zh, en.")
        return value

    def validate_rate_myr(self, value):
        if not Decimal("0") <= value <= Decimal("1000"):
            raise serializers.ValidationError("Choose a rate from 0 to 1000 MYR.")
        return value


class OwnTutorProfileView(APIView):
    """GET or PUT the tutor's own directory profile."""

    def get(self, request):
        tutor = _tutor(request)
        profile = TutorProfile.objects.filter(user=tutor).first()
        return Response(_tutor_payload(profile) if profile else None)

    def put(self, request):
        tutor = _tutor(request)
        existing = TutorProfile.objects.filter(user=tutor).first()
        form = TutorProfileInput(existing, data=request.data, partial=existing is not None)
        form.is_valid(raise_exception=True)
        saved = form.save(user=tutor, is_demo=False)
        return Response(_tutor_payload(saved))


class BookingInput(serializers.Serializer):
    tutor = serializers.IntegerField(min_value=1)
    slot = serializers.CharField(max_length=80)
    minutes = serializers.ChoiceField(choices=[30, 45, 60, 90])
    message = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    share_report = serializers.BooleanField(default=False)


def _booking_payload(b: BookingRequest) -> dict:
    fee = (b.tutor.rate_myr * Decimal(b.minutes) / Decimal(60)).quantize(Decimal("0.01"))
    return {
        "id": b.pk,
        "tutor": _tutor_payload(b.tutor),
        "learner": b.learner.display_name or "Learner",
        "slot": b.slot,
        "minutes": b.minutes,
        "fee_myr": str(fee),  # shown only; no payment is taken (demo)
        "message": b.message,
        "share_report": b.share_report,
        "status": b.status,
        "created_at": b.created_at,
    }


class BookingsView(APIView):
    """GET the caller's bookings (as learner, and as tutor if they are one); POST a request."""

    def get(self, request):
        mine = BookingRequest.objects.filter(learner_id=request.user.id).select_related("tutor")
        incoming = BookingRequest.objects.filter(tutor__user_id=request.user.id).select_related(
            "tutor", "learner"
        )
        return Response(
            {
                "requested": [_booking_payload(b) for b in mine.order_by("-created_at")[:30]],
                "incoming": [_booking_payload(b) for b in incoming.order_by("-created_at")[:30]],
            }
        )

    def post(self, request):
        form = BookingInput(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        tutor = TutorProfile.objects.filter(pk=data["tutor"], listed=True).first()
        if tutor is None:
            raise Http404
        if tutor.user_id == request.user.id:
            return Response({"detail": "You can't book yourself.", "code": "self"}, status=400)
        booking = BookingRequest.objects.create(
            learner=_profile(request),
            tutor=tutor,
            slot=data["slot"],
            minutes=data["minutes"],
            message=data["message"],
            share_report=data["share_report"],
            # Demo tutors can't answer, so their requests are accepted at once for the demo.
            status=BookingRequest.Status.ACCEPTED
            if tutor.is_demo
            else BookingRequest.Status.REQUESTED,
        )
        return Response(_booking_payload(booking), status=201)


class RespondInput(serializers.Serializer):
    accept = serializers.BooleanField()


class RespondView(APIView):
    """POST: the tutor accepts or declines a request made to them."""

    def post(self, request, pk: int):
        form = RespondInput(data=request.data)
        form.is_valid(raise_exception=True)
        booking = BookingRequest.objects.filter(pk=pk, tutor__user_id=request.user.id).first()
        if booking is None:
            raise Http404
        booking.status = (
            BookingRequest.Status.ACCEPTED
            if form.validated_data["accept"]
            else BookingRequest.Status.DECLINED
        )
        booking.save(update_fields=["status"])
        return Response(_booking_payload(booking))

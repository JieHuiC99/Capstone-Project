"""Tutor API (FR-TUTOR-01/02, ADR-015).

Authorisation rule: a tutor sees a learner's data only through an *active* link the learner
created, and only the scopes the learner switched on. Anything else is a 404, the same as a
missing object (ADR-001).
"""

from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core import languages
from learning.models import Card, Item

from .models import DEFAULT_SCOPES, Assignment, TutorLink

SCOPES = tuple(DEFAULT_SCOPES)
MAX_WORDS = 50


def _profile(request) -> Profile:
    profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
    return profile


def _name(profile: Profile | None) -> str:
    if profile is None:
        return ""
    return profile.display_name or "Your tutor"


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
            .select_related("link__tutor")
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
        return Response(shared_summary(_active_link(request, pk)))


def shared_summary(link: TutorLink) -> dict:
    """Only the scopes the learner switched on (FR-TUTOR-02; reused by live rooms, FR-LIVE-04)."""
    from zoneinfo import ZoneInfo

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
    return out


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

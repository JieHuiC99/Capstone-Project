"""API for bring-your-own past papers (FR-CERT-03). Every attempt belongs to its learner only."""

from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core import languages
from learning.models import Card, Item

from . import papers
from .models import PaperAttempt


def _profile(request) -> Profile:
    profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
    return profile


def _attempt(request, pk: int) -> PaperAttempt:
    attempt = PaperAttempt.objects.filter(pk=pk, user_id=request.user.id).first()
    if attempt is None:
        raise Http404  # another learner's attempt looks like a missing one
    return attempt


def _payload(attempt: PaperAttempt) -> dict:
    layout = papers.exam(attempt.language, attempt.exam) or {}
    return {
        "id": attempt.pk,
        "exam": attempt.exam,
        "exam_name": layout.get("name", attempt.exam),
        "label": attempt.label,
        "sections": attempt.sections,
        "answers": attempt.answers,
        "seconds": attempt.seconds,
        "answer_key": attempt.answer_key if attempt.marked_at else {},
        "result": attempt.result,
        "note": layout.get("note", ""),
        "url": layout.get("url", ""),
        "created_at": attempt.created_at,
        "marked_at": attempt.marked_at,
    }


class ExamsView(APIView):
    """GET the official exams of the current language, with links to the official papers."""

    def get(self, request):
        profile = _profile(request)
        return Response(
            {"language": profile.target_language, "exams": papers.exams(profile.target_language)}
        )


class StartInput(serializers.Serializer):
    exam = serializers.CharField(max_length=20)
    label = serializers.CharField(max_length=80)
    questions = serializers.DictField(
        child=serializers.IntegerField(min_value=1, max_value=papers.MAX_QUESTIONS), required=False
    )


class PapersView(APIView):
    """GET the caller's past-paper attempts; POST to start one."""

    def get(self, request):
        attempts = PaperAttempt.objects.filter(user_id=request.user.id).order_by("-created_at")[:30]
        return Response({"attempts": [_payload(a) for a in attempts]})

    def post(self, request):
        form = StartInput(data=request.data)
        form.is_valid(raise_exception=True)
        profile = _profile(request)
        layout = papers.exam(profile.target_language, form.validated_data["exam"])
        if layout is None:
            raise serializers.ValidationError(
                {"exam": "Not an exam of the language you are learning."}
            )
        counts = form.validated_data.get("questions", {})
        sections = [
            {**s, "questions": counts.get(s["id"], s["questions"])} for s in layout["sections"]
        ]
        attempt = PaperAttempt.objects.create(
            user=profile,
            exam=layout["id"],
            language=profile.target_language,
            label=form.validated_data["label"].strip(),
            sections=sections,
            answers={s["id"]: [None] * s["questions"] for s in sections},
        )
        return Response(_payload(attempt), status=201)


class SaveInput(serializers.Serializer):
    answers = serializers.DictField(
        child=serializers.ListField(
            child=serializers.IntegerField(min_value=1, max_value=4, allow_null=True)
        ),
        required=False,
    )
    seconds = serializers.DictField(
        child=serializers.IntegerField(min_value=0, max_value=6 * 3600), required=False
    )


class PaperDetailView(APIView):
    """GET one attempt; PATCH to save answers and time while the learner works."""

    def get(self, request, pk: int):
        return Response(_payload(_attempt(request, pk)))

    def patch(self, request, pk: int):
        form = SaveInput(data=request.data)
        form.is_valid(raise_exception=True)
        with transaction.atomic():
            attempt = _attempt(request, pk)
            if attempt.marked_at:
                return Response(
                    {"detail": "This paper is already marked.", "code": "marked"}, status=409
                )
            ids = {s["id"]: s["questions"] for s in attempt.sections}
            for sid, values in form.validated_data.get("answers", {}).items():
                if sid in ids:
                    attempt.answers[sid] = values[: ids[sid]]
            for sid, value in form.validated_data.get("seconds", {}).items():
                if sid in ids:
                    attempt.seconds[sid] = value
            attempt.save(update_fields=["answers", "seconds"])
        return Response(_payload(attempt))


class MarkInput(serializers.Serializer):
    key = serializers.DictField(child=serializers.CharField(max_length=400))


class MarkView(APIView):
    """POST the answer key (per section, e.g. "1 3 2 4 ..."): mark the paper."""

    def post(self, request, pk: int):
        form = MarkInput(data=request.data)
        form.is_valid(raise_exception=True)
        attempt = _attempt(request, pk)
        layout = papers.exam(attempt.language, attempt.exam)
        if layout is None:
            raise Http404
        try:
            key = {sid: papers.parse_key(text) for sid, text in form.validated_data["key"].items()}
            result = papers.mark(layout, attempt.sections, attempt.answers, key)
        except ValueError as exc:
            return Response({"detail": str(exc), "code": "bad_key"}, status=400)
        attempt.answer_key, attempt.result, attempt.marked_at = key, result, timezone.now()
        attempt.save(update_fields=["answer_key", "result", "marked_at"])
        return Response(_payload(attempt))


class NoteInput(serializers.Serializer):
    section = serializers.CharField(max_length=30)
    question = serializers.IntegerField(min_value=1, max_value=papers.MAX_QUESTIONS)
    note = serializers.CharField(max_length=200)


class NoteCardView(APIView):
    """POST a note about a wrong answer ("why I got Q12 wrong"): it becomes a review card."""

    def post(self, request, pk: int):
        form = NoteInput(data=request.data)
        form.is_valid(raise_exception=True)
        attempt = _attempt(request, pk)
        if not attempt.marked_at:
            return Response({"detail": "Mark the paper first.", "code": "not_marked"}, status=409)
        data = form.validated_data
        section = next((s for s in attempt.sections if s["id"] == data["section"]), None)
        if section is None or data["question"] > section["questions"]:
            raise Http404
        profile = attempt.user
        answer = (attempt.answer_key.get(data["section"]) or [None] * data["question"])[
            data["question"] - 1
        ]
        item, _ = Item.objects.get_or_create(
            added_by=profile,
            kind=Item.Kind.VOCAB,
            key=f"paper:{attempt.pk}:{data['section']}:{data['question']}",
            defaults={
                "level": profile.level or languages.levels_of(attempt.language)[0],
                "content": {
                    "expression": data["note"].strip(),
                    "reading": "",
                    "meaning": (
                        f"{attempt.label} · {section['name']} Q{data['question']} (answer {answer})"
                    ),
                    "tags": [f"paper:{attempt.label}"[:60]],
                },
                "source": "Learner's note on an official past paper (FR-CERT-03)",
                "licence": "Learner's own note",
            },
        )
        card, created = Card.objects.get_or_create(
            user=profile, item=item, template=Card.Template.RECOGNITION,
            defaults={"state": Card.State.LEARNING, "step": 0, "due": timezone.now(),
                      "tags": item.content["tags"]},
        )  # fmt: skip
        return Response({"card_id": card.pk, "created": created}, status=201 if created else 200)

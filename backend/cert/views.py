from django.db import transaction
from django.utils import timezone
from rest_framework import generics, serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.models import Profile
from core.mixins import UserScopedQuerysetMixin

from . import mock_tests
from .models import CertAttempt


class StartSerializer(serializers.Serializer):
    level = serializers.ChoiceField(choices=Profile.Level.choices, required=False)


MAX_ANSWERS = 50
MAX_FREE_TEXT_CHARS = 200  # free text goes through an O(n*m) alignment: keep it short


class SubmitSerializer(serializers.Serializer):
    # {question_id: option index (objective) or text (free text)}
    answers = serializers.DictField(child=serializers.JSONField(allow_null=True), allow_empty=True)

    def validate_answers(self, answers):
        if len(answers) > MAX_ANSWERS:
            raise serializers.ValidationError("Too many answers.")
        for value in answers.values():
            if isinstance(value, str) and len(value) > MAX_FREE_TEXT_CHARS:
                raise serializers.ValidationError(
                    f"Answers must be at most {MAX_FREE_TEXT_CHARS} characters."
                )
            if value is not None and (not isinstance(value, str | int) or isinstance(value, bool)):
                raise serializers.ValidationError("Each answer must be an option number or text.")
        return answers


class AttemptSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = CertAttempt
        fields = ["id", "level", "score", "max_score", "started_at", "submitted_at"]
        read_only_fields = fields


def attempt_payload(attempt: CertAttempt) -> dict:
    data = AttemptSummarySerializer(attempt).data
    data["questions"] = mock_tests.public(attempt.questions)
    if attempt.submitted_at:
        data["breakdown"] = attempt.breakdown
        data["scorer"] = attempt.scorer
    return data


class AttemptListCreateView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """GET past mock tests; POST starts a new one (FR-CERT-01)."""

    queryset = CertAttempt.objects.all()

    def get(self, request):
        attempts = self.get_queryset().filter(submitted_at__isnull=False).order_by("-submitted_at")
        return Response(AttemptSummarySerializer(attempts[:50], many=True).data)

    def post(self, request):
        data = StartSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        level = data.validated_data.get("level") or profile.level or Profile.Level.N5
        try:
            questions = mock_tests.build_test(level)
        except mock_tests.NotEnoughContent as exc:
            return Response({"detail": str(exc), "code": "not_enough_content"}, status=409)
        attempt = CertAttempt.objects.create(user=profile, level=level, questions=questions)
        return Response(attempt_payload(attempt), status=status.HTTP_201_CREATED)


class AttemptDetailView(UserScopedQuerysetMixin, generics.RetrieveAPIView):
    queryset = CertAttempt.objects.all()

    def retrieve(self, request, *args, **kwargs):
        return Response(attempt_payload(self.get_object()))


class SubmitView(UserScopedQuerysetMixin, generics.GenericAPIView):
    """POST the answers once; the server scores them (FR-CERT-01, FR-CERT-02)."""

    queryset = CertAttempt.objects.all()

    def post(self, request, pk):
        data = SubmitSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        attempt = self.get_object()
        result = mock_tests.score(attempt.questions, data.validated_data["answers"])
        with transaction.atomic():
            locked = CertAttempt.objects.select_for_update().get(pk=attempt.pk)
            if locked.submitted_at:
                raise ValidationError({"detail": "This test has already been submitted."})
            locked.answers = data.validated_data["answers"]
            locked.score = result["score"]
            locked.max_score = result["max_score"]
            locked.breakdown = result["breakdown"]
            locked.scorer = f"{mock_tests.SCORER_VERSION}; {result['similarity_engine']}"
            locked.submitted_at = timezone.now()
            locked.save()
        return Response(attempt_payload(locked))

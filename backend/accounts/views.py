from django.utils import timezone
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .deletion import AccountDeletionError, delete_account
from .models import Profile
from .serializers import ConsentSerializer, ProfileSerializer


class MeView(generics.RetrieveUpdateAPIView):
    """GET or PATCH the signed-in learner's own profile (FR-AUTH-02).

    The profile is looked up by the verified token's user id, so a caller can
    only ever reach their own row. It is created on first use.
    """

    serializer_class = ProfileSerializer
    http_method_names = ["get", "patch", "delete", "head", "options"]

    def get_object(self) -> Profile:
        profile, _ = Profile.objects.get_or_create(user_id=self.request.user.id)
        return profile

    def delete(self, request, *args, **kwargs):
        """DELETE the account: the Supabase Auth user and every row of the learner's data."""
        try:
            delete_account(request.user.id)
        except AccountDeletionError as exc:
            return Response(
                {"detail": f"The account could not be deleted: {exc}", "code": "deletion_failed"},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ConsentView(APIView):
    """POST the learner's research consent (NFR-PRIV-01).

    Stores the consent version, the time (UTC) and the optional retention-study
    choice on the caller's own profile. Withdrawal is account deletion
    (DELETE /api/me/, FR-PRIV-01), which removes all of the learner's data.
    """

    def post(self, request):
        data = ConsentSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        profile.consent_version = data.validated_data["version"]
        profile.consented_at = timezone.now()
        profile.retention_study = data.validated_data["retention_study"]
        profile.save(
            update_fields=["consent_version", "consented_at", "retention_study", "updated_at"]
        )
        return Response(ProfileSerializer(profile, context={"request": request}).data)

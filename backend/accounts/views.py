from rest_framework import generics, status
from rest_framework.response import Response

from .deletion import AccountDeletionError, delete_account
from .models import Profile
from .serializers import ProfileSerializer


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

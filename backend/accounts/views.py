from rest_framework import generics

from .models import Profile
from .serializers import ProfileSerializer


class MeView(generics.RetrieveUpdateAPIView):
    """GET or PATCH the signed-in learner's own profile (FR-AUTH-02).

    The profile is looked up by the verified token's user id, so a caller can
    only ever reach their own row. It is created on first use.
    """

    serializer_class = ProfileSerializer
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self) -> Profile:
        profile, _ = Profile.objects.get_or_create(user_id=self.request.user.id)
        return profile

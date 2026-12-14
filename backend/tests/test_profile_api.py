"""FR-AUTH-02: the learner profile API, and per-user isolation (NFR-SEC-01)."""

import uuid

import pytest
from rest_framework import generics, serializers
from rest_framework.test import APIRequestFactory, force_authenticate

from accounts.authentication import SupabaseUser
from accounts.models import Profile
from core.mixins import UserScopedQuerysetMixin

pytestmark = pytest.mark.django_db

ME_URL = "/api/me/"


def test_FR_AUTH_02_first_request_creates_profile_with_defaults(client_for):
    user_id = uuid.uuid4()
    response = client_for(user_id).get(ME_URL)

    assert response.status_code == 200
    assert response.data["user_id"] == str(user_id)
    assert response.data["email"] == "learner@example.com"
    assert response.data["target_cert"] == "JLPT"
    assert response.data["level"] == ""  # not chosen yet -> onboarding (FR-AUTH-03)
    assert response.data["desired_retention"] == 0.9
    assert Profile.objects.filter(user_id=user_id).exists()


def test_FR_AUTH_02_patch_updates_profile_fields(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    response = client.patch(
        ME_URL,
        {"display_name": "Familia", "level": "N4", "desired_retention": 0.85},
        format="json",
    )

    assert response.status_code == 200
    profile = Profile.objects.get(user_id=user_id)
    assert (profile.display_name, profile.level, profile.desired_retention) == (
        "Familia",
        "N4",
        0.85,
    )


@pytest.mark.parametrize(
    "payload",
    [
        {"level": "N3"},
        {"level": ""},
        {"desired_retention": 0.5},
        {"desired_retention": 0.99},
        {"display_name": "x" * 51},
        {"target_cert": "TOPIK"},
    ],
    ids=["level-N3", "level-cleared", "retention-low", "retention-high", "name-long", "cert"],
)
def test_FR_AUTH_02_invalid_values_rejected(client_for, payload):
    user_id = uuid.uuid4()
    response = client_for(user_id).patch(ME_URL, payload, format="json")
    assert response.status_code == 400
    assert set(payload) <= set(response.data)  # the error names the offending field


def test_FR_AUTH_02_user_id_is_read_only(client_for):
    user_id, other_id = uuid.uuid4(), uuid.uuid4()
    response = client_for(user_id).patch(ME_URL, {"user_id": str(other_id)}, format="json")

    assert response.status_code == 200
    assert response.data["user_id"] == str(user_id)
    assert not Profile.objects.filter(user_id=other_id).exists()


def test_FR_AUTH_02_put_not_allowed(client_for):
    response = client_for(uuid.uuid4()).put(ME_URL, {"level": "N5"}, format="json")
    assert response.status_code == 405


def test_NFR_SEC_01_user_cannot_read_or_modify_another_users_profile(client_for):
    user_a, user_b = uuid.uuid4(), uuid.uuid4()
    Profile.objects.create(user_id=user_b, display_name="B", level="N4")

    client_a = client_for(user_a)
    read = client_a.get(ME_URL)
    write = client_a.patch(
        ME_URL, {"user_id": str(user_b), "display_name": "hijacked"}, format="json"
    )

    assert read.data["user_id"] == str(user_a)
    assert write.data["user_id"] == str(user_a)
    assert Profile.objects.get(user_id=user_b).display_name == "B"


class _ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Profile
        fields = ["user_id"]


class _ProfileListView(UserScopedQuerysetMixin, generics.ListAPIView):
    queryset = Profile.objects.all()
    serializer_class = _ProfileSerializer


def test_NFR_SEC_01_user_scoped_mixin_returns_only_callers_rows():
    user_a, user_b = uuid.uuid4(), uuid.uuid4()
    Profile.objects.create(user_id=user_a)
    Profile.objects.create(user_id=user_b)

    request = APIRequestFactory().get("/")
    force_authenticate(request, user=SupabaseUser(id=user_a))
    response = _ProfileListView.as_view()(request)

    assert [row["user_id"] for row in response.data] == [str(user_a)]


def test_FR_AUTH_05_a_guest_token_without_an_email_can_use_the_app(client_for_claims):
    user_id = uuid.uuid4()
    response = client_for_claims(user_id, omit=("email",), is_anonymous=True).get(ME_URL)

    assert response.status_code == 200
    assert response.data["email"] is None
    assert Profile.objects.filter(user_id=user_id).exists()


def test_FR_AUTH_05_a_guest_with_an_empty_email_claim_shows_no_email(client_for_claims):
    response = client_for_claims(uuid.uuid4(), email="", is_anonymous=True).get(ME_URL)

    assert response.status_code == 200
    assert response.data["email"] is None


def test_FR_AUTH_05_guests_only_see_their_own_data(client_for_claims):
    first, second = uuid.uuid4(), uuid.uuid4()
    client_for_claims(first, omit=("email",), is_anonymous=True).patch(
        ME_URL, {"display_name": "Guest one"}, format="json"
    )
    response = client_for_claims(second, omit=("email",), is_anonymous=True).get(ME_URL)

    assert response.data["display_name"] != "Guest one"

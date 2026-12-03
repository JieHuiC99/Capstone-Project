"""In-app research consent before first use (NFR-PRIV-01; docs/uat/consent-form.md)."""

import datetime as dt
import uuid

import pytest

from accounts.models import Profile

pytestmark = pytest.mark.django_db

ME = "/api/me/"
CONSENT = "/api/me/consent/"


@pytest.fixture(autouse=True)
def consent_screen_on(settings):
    """The in-app screen is off by default (paper consent for UAT); these tests switch it on."""
    settings.STUDY_CONSENT_VERSION = 1


def test_NFR_PRIV_01_consent_screen_is_off_by_default(client_for, settings):
    from config import settings as configured

    assert configured.STUDY_CONSENT_VERSION == 0  # the shipped default
    settings.STUDY_CONSENT_VERSION = configured.STUDY_CONSENT_VERSION
    assert client_for(uuid.uuid4()).get(ME).data["consent_required"] is False


def test_NFR_PRIV_01_consent_is_required_until_given(client_for, settings):
    settings.STUDY_CONSENT_VERSION = 1
    client = client_for(uuid.uuid4())

    assert client.get(ME).data["consent_required"] is True

    response = client.post(CONSENT, {"version": 1, "agree": True}, format="json")

    assert response.status_code == 200
    assert response.data["consent_required"] is False
    assert response.data["consent_version"] == 1
    assert client.get(ME).data["consent_required"] is False


def test_NFR_PRIV_01_consent_time_is_utc_and_optional_item_stored(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)

    client.post(CONSENT, {"version": 1, "agree": True, "retention_study": True}, format="json")

    profile = Profile.objects.get(user_id=user_id)
    assert profile.retention_study is True
    assert profile.consented_at.utcoffset() == dt.timedelta(0)


@pytest.mark.parametrize(
    "body",
    [
        {"version": 2, "agree": True},  # not the current text
        {"version": 1, "agree": False},  # did not agree
        {"agree": True},  # no version
    ],
)
def test_NFR_PRIV_01_invalid_consent_is_rejected(client_for, body):
    user_id = uuid.uuid4()
    client = client_for(user_id)

    response = client.post(CONSENT, body, format="json")

    assert response.status_code == 400
    assert client.get(ME).data["consent_required"] is True


def test_NFR_PRIV_01_new_consent_version_asks_again(client_for, settings):
    client = client_for(uuid.uuid4())
    client.post(CONSENT, {"version": 1, "agree": True}, format="json")

    settings.STUDY_CONSENT_VERSION = 2

    assert client.get(ME).data["consent_required"] is True


def test_NFR_PRIV_01_consent_screen_can_be_switched_off(client_for, settings):
    settings.STUDY_CONSENT_VERSION = 0
    assert client_for(uuid.uuid4()).get(ME).data["consent_required"] is False


def test_NFR_PRIV_01_consent_cannot_be_set_through_profile_update(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)

    client.patch(ME, {"consent_version": 1, "retention_study": True}, format="json")

    profile = Profile.objects.get(user_id=user_id)
    assert profile.consent_version is None and profile.retention_study is False


def test_NFR_SEC_01_consent_applies_only_to_the_callers_profile(client_for):
    alice, bob = uuid.uuid4(), uuid.uuid4()
    client_for(alice).post(CONSENT, {"version": 1, "agree": True}, format="json")

    assert client_for(bob).get(ME).data["consent_required"] is True
    assert Profile.objects.get(user_id=alice).consent_version == 1


def test_NFR_SEC_01_consent_requires_token(api_client):
    response = api_client.post(CONSENT, {"version": 1, "agree": True}, format="json")
    assert response.status_code == 401

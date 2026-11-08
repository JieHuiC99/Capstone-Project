"""Deleting voice data and the whole account (FR-PRIV-01, NFR-PRIV-01)."""

import uuid
from pathlib import Path

import pytest
import requests
from django.core.files.uploadedfile import SimpleUploadedFile

from accounts import deletion
from accounts.models import DeletedAccount, Profile
from dialogue.models import AIReport, Conversation
from learning.models import Card, Item, ReviewLog
from voice.models import VoiceAttempt
from voice.services import media_root

pytestmark = pytest.mark.django_db


def recording():
    return SimpleUploadedFile("take.m4a", b"fake-aac", content_type="audio/mp4")


def speak_and_type(client, fake_asr):
    """One typed and one spoken message in a chat; returns the conversation id."""
    cid = client.post("/api/conversations/", {}, format="json").data["id"]
    client.post(f"/api/conversations/{cid}/messages/", {"text": "こんにちは。"}, format="json")
    fake_asr.text = "週末に映画を見ました。"
    client.post(f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart")
    return cid


class FakeResponse:
    def __init__(self, status_code):
        self.status_code = status_code


@pytest.fixture
def supabase_admin(monkeypatch):
    calls = []

    def fake_delete(url, headers, timeout):
        calls.append({"url": url, "headers": headers})
        return FakeResponse(fake_delete.status)

    fake_delete.status = 204
    monkeypatch.setattr(deletion.requests, "delete", fake_delete)
    return fake_delete, calls


def test_FR_PRIV_01_delete_voice_data(client_for, fake_asr):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    cid = speak_and_type(client, fake_asr)
    audio_files = list(Path(media_root()).glob("*.wav"))
    assert audio_files and VoiceAttempt.objects.filter(user_id=user_id).exists()

    response = client.delete("/api/me/voice-data/")

    assert response.status_code == 200
    assert response.data == {"attempts": 1, "audio_files": 1, "transcripts": 1}
    assert not VoiceAttempt.objects.filter(user_id=user_id).exists()
    assert not any(p.exists() for p in audio_files)
    transcript = Conversation.objects.get(pk=cid).transcript
    typed, spoken = transcript[0], transcript[2]
    assert typed["text"] == "こんにちは。"  # typed messages are kept
    assert spoken["text"] == "" and spoken["deleted"] is True and spoken["feedback"] == []


def test_FR_PRIV_01_delete_voice_data_leaves_other_learners_alone(client_for, fake_asr):
    alice_id, bob_id = uuid.uuid4(), uuid.uuid4()
    speak_and_type(client_for(alice_id), fake_asr)
    speak_and_type(client_for(bob_id), fake_asr)
    client_for(alice_id).delete("/api/me/voice-data/")
    assert VoiceAttempt.objects.filter(user_id=bob_id).count() == 1


def test_FR_PRIV_01_delete_account_removes_everything(client_for, fake_asr, supabase_admin):
    _, calls = supabase_admin
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    cid = speak_and_type(client, fake_asr)
    client.post(f"/api/conversations/{cid}/reports/", {"message_index": 1}, format="json")
    Item.objects.create(
        level="N5", key="会う|あう", content={"expression": "会う", "reading": "あう",
        "meaning": "to meet"}, source="t", licence="t",
    )  # fmt: skip
    card_id = client.get("/api/reviews/due/").data["cards"][0]["id"]
    client.post("/api/reviews/", {"card_id": card_id, "rating": 3}, format="json")
    client.post("/api/cards/from-word/", {"expression": "喫茶店", "reading": "きっさてん"})

    response = client.delete("/api/me/")

    assert response.status_code == 204
    assert calls[0]["url"] == f"https://test-project.supabase.co/auth/v1/admin/users/{user_id}"
    assert calls[0]["headers"] == {"apikey": "sb_secret_test_only"}
    for model, field in [
        (Profile, "user_id"),
        (Card, "user_id"),
        (ReviewLog, "user_id"),
        (Conversation, "user_id"),
        (AIReport, "user_id"),
        (VoiceAttempt, "user_id"),
        (Item, "added_by"),
    ]:
        assert not model.objects.filter(**{field: user_id}).exists(), model.__name__
    assert Item.objects.filter(key="会う|あう").exists()  # shared content is kept
    assert not list(Path(media_root()).glob("*.wav"))
    assert DeletedAccount.objects.filter(pk=user_id).exists()


def test_FR_PRIV_01_old_token_gets_401_after_account_deletion(client_for, supabase_admin):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.get("/api/me/")
    assert client.delete("/api/me/").status_code == 204
    assert client.get("/api/me/").status_code == 401
    assert client.get("/api/reviews/due/").status_code == 401


def test_FR_PRIV_01_supabase_failure_changes_nothing(client_for, supabase_admin):
    fake_delete, _ = supabase_admin
    fake_delete.status = 500
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.get("/api/me/")
    response = client.delete("/api/me/")
    assert response.status_code == 502 and response.data["code"] == "deletion_failed"
    assert Profile.objects.filter(user_id=user_id).exists()
    assert not DeletedAccount.objects.exists()
    assert client.get("/api/me/").status_code == 200


def test_FR_PRIV_01_unreachable_supabase_changes_nothing(client_for, monkeypatch):
    def unreachable(*args, **kwargs):
        raise requests.ConnectionError("down")

    monkeypatch.setattr(deletion.requests, "delete", unreachable)
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.get("/api/me/")
    assert client.delete("/api/me/").status_code == 502
    assert Profile.objects.filter(user_id=user_id).exists()


def test_FR_PRIV_01_already_deleted_auth_user_still_completes(client_for, supabase_admin):
    fake_delete, _ = supabase_admin
    fake_delete.status = 404
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.get("/api/me/")
    assert client.delete("/api/me/").status_code == 204
    assert not Profile.objects.filter(user_id=user_id).exists()


def test_FR_PRIV_01_deletion_needs_secret_key(client_for, settings, supabase_admin):
    settings.SUPABASE_SECRET_KEY = ""
    client = client_for(uuid.uuid4())
    response = client.delete("/api/me/")
    assert response.status_code == 502
    assert "SUPABASE_SECRET_KEY" in response.data["detail"]

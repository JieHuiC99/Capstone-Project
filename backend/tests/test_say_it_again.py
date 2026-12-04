"""Say it again: pronunciation feedback inside a conversation (FR-VOICE-08), and spoken turns
that are not saved twice when the app retries (FR-CHAT-01)."""

import uuid

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from dialogue.models import Conversation
from voice.models import VoiceAttempt
from voice.services import repeat_targets

pytestmark = pytest.mark.django_db


def recording():
    return SimpleUploadedFile("take.m4a", b"fake-aac-bytes", content_type="audio/mp4")


def start_chat(client) -> int:
    return client.post("/api/conversations/", {}, format="json").data["id"]


def say(client, cid, text):
    return client.post(
        f"/api/conversations/{cid}/repeat/",
        {"audio": recording(), "text": text},
        format="multipart",
    )


def test_FR_VOICE_08_targets_are_own_text_corrected_text_and_natural_wording():
    conversation = Conversation(
        transcript=[
            {
                "role": "user",
                "text": "日本語は難しいでした。",
                "natural": "日本語は難しかったです。",
                "feedback": [
                    {"severity": "error", "span": "難しいでした", "fix": "難しかったです",
                     "start": 4, "end": 10, "rule": "IADJ_PAST"},
                ],
            },
            {"role": "assistant", "text": "そうですか。"},
            {"role": "user", "text": "消した", "deleted": True, "feedback": []},
        ]
    )  # fmt: skip
    targets = repeat_targets(conversation)
    assert "日本語は難しいでした。" in targets
    assert "日本語は難しかったです。" in targets
    assert "そうですか。" not in targets  # the partner's lines are not the learner's to repeat
    assert "消した" not in targets  # erased voice transcripts stay erased (FR-PRIV-01)


def test_FR_VOICE_08_repeat_scores_the_corrected_sentence(client_for, fake_asr):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    cid = start_chat(client)
    client.post(
        f"/api/conversations/{cid}/messages/", {"text": "日本語は難しいでした。"}, format="json"
    )
    fake_asr.text = "日本語は難しかったです。"

    response = say(client, cid, "日本語は難しかったです。")

    assert response.status_code == 201, response.data
    assert response.data["score"] == 100
    assert response.data["reference"] == "日本語は難しかったです。"
    attempt = VoiceAttempt.objects.get(user_id=user_id, kind=VoiceAttempt.Kind.REPEAT)
    assert attempt.conversation_id == cid and attempt.reference_text == "日本語は難しかったです。"


def test_FR_VOICE_08_mispronounced_word_is_highlighted(client_for, fake_asr):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    client.post(
        f"/api/conversations/{cid}/messages/", {"text": "週末に映画を見ました。"}, format="json"
    )
    fake_asr.text = "週末に絵が見ました。"
    data = say(client, cid, "週末に映画を見ました。").data
    assert data["score"] < 100
    assert any(not w["ok"] for w in data["words"])


def test_FR_VOICE_08_text_must_come_from_the_conversation(client_for, fake_asr):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    assert say(client, cid, "関係ない文です。").status_code == 400


def test_FR_VOICE_08_other_learners_conversation_is_not_found(client_for, fake_asr):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    cid = start_chat(alice)
    alice.post(f"/api/conversations/{cid}/messages/", {"text": "こんにちは。"}, format="json")
    assert say(bob, cid, "こんにちは。").status_code == 404


def test_FR_CHAT_01_spoken_turn_retry_is_not_saved_twice(client_for, fake_asr):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_asr.text = "週末に映画を見ました。"
    turn_id = str(uuid.uuid4())
    url = f"/api/conversations/{cid}/voice/"
    first = client.post(url, {"audio": recording(), "turn_id": turn_id}, format="multipart")
    again = client.post(url, {"audio": recording(), "turn_id": turn_id}, format="multipart")
    assert first.status_code == 201 and again.status_code == 200
    assert again.data["messages"] == first.data["messages"]
    assert again.data["attempt"] is None
    assert len(Conversation.objects.get(pk=cid).transcript) == 2
    assert VoiceAttempt.objects.filter(conversation_id=cid).count() == 1


# --- FR-CHAT-10: the session report -----------------------------------------------------------
def test_FR_CHAT_10_report_summarises_the_conversation(client_for, fake_asr, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = ['{"errors": [], "natural": "日本語は難しかったです。"}', "そうですか。"]
    client.post(
        f"/api/conversations/{cid}/messages/", {"text": "日本語は難しいでした。"}, format="json"
    )
    fake_asr.text = "日本語は難しかったです。"
    say(client, cid, "日本語は難しかったです。")

    report = client.get(f"/api/conversations/{cid}/report/").data

    assert report["turns"] == 1 and report["spoken"] == 0
    assert report["grammar_errors"] == 1
    assert report["grammar"][0]["example"]["fix"] == "難しかったです"
    assert report["mistake_cards"] == 1
    assert report["phrasings"] == [
        {"text": "日本語は難しいでした。", "natural": "日本語は難しかったです。"}
    ]
    assert report["pronunciation"] == {"attempts": 1, "average": 100, "best": 100}
    assert report["next_step"]["kind"] == "review_mistakes"


def test_FR_CHAT_10_empty_conversation_report(client_for):
    client = client_for(uuid.uuid4())
    report = client.get(f"/api/conversations/{start_chat(client)}/report/").data
    assert report["turns"] == 0 and report["grammar"] == []
    assert report["pronunciation"]["average"] is None


def test_FR_CHAT_10_report_of_another_learner_is_not_found(client_for):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    assert bob.get(f"/api/conversations/{start_chat(alice)}/report/").status_code == 404

"""Subtitles for Lotl's replies (FR-CHAT-11): translated on request, once, for the owner only."""

import uuid

import pytest

from dialogue.llm import DialogueUnavailable
from dialogue.models import Conversation
from dialogue.translate import target_language

pytestmark = pytest.mark.django_db


def chat_with_reply(client, fake_llm, reply="いいですね。何の映画を見ましたか。"):
    cid = client.post("/api/conversations/", {}, format="json").data["id"]
    fake_llm.replies = ['{"errors": []}', reply]
    client.post(f"/api/conversations/{cid}/messages/", {"text": "映画を見ました。"}, format="json")
    return cid


def translate(client, cid, index):
    return client.post(f"/api/conversations/{cid}/translate/", {"index": index}, format="json")


def test_FR_CHAT_11_reply_is_translated_once_and_stored(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = chat_with_reply(client, fake_llm)
    fake_llm.replies = ['"That\'s nice. What film did you see?"\n(note)']
    calls = len(fake_llm.calls)

    first = translate(client, cid, 1)
    assert first.status_code == 200
    assert first.data == {"index": 1, "translation": "That's nice. What film did you see?"}
    assert "into natural, simple English" in fake_llm.calls[-1]["messages"][0]["content"]
    stored = Conversation.objects.get(pk=cid).transcript[1]
    assert stored["translation"] == "That's nice. What film did you see?"

    again = translate(client, cid, 1)
    assert again.data["translation"] == first.data["translation"]
    assert len(fake_llm.calls) == calls + 1  # cached: no second model call


def test_FR_CHAT_11_only_lotls_messages_can_be_translated(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = chat_with_reply(client, fake_llm)
    assert translate(client, cid, 0).status_code == 400  # the learner's own message
    assert translate(client, cid, 9).status_code == 400
    assert translate(client, cid, "1").status_code == 400


def test_FR_CHAT_11_another_learners_conversation_is_not_found(client_for, fake_llm):
    cid = chat_with_reply(client_for(uuid.uuid4()), fake_llm)
    assert translate(client_for(uuid.uuid4()), cid, 1).status_code == 404


def test_FR_CHAT_11_model_down_gives_503_and_saves_nothing(client_for, fake_llm, monkeypatch):
    client = client_for(uuid.uuid4())
    cid = chat_with_reply(client, fake_llm)

    def down(*args, **kwargs):
        raise DialogueUnavailable("down")

    monkeypatch.setattr(fake_llm, "chat", down)
    assert translate(client, cid, 1).status_code == 503
    assert "translation" not in Conversation.objects.get(pk=cid).transcript[1]


def test_FR_CHAT_11_english_course_subtitles_are_malay():
    assert target_language("en") == "Malay"
    assert target_language("ja") == target_language("ko") == target_language("zh") == "English"


def test_FR_CHAT_11_subtitle_setting_is_saved_on_the_profile(client_for):
    client = client_for(uuid.uuid4())
    assert client.get("/api/me/").data["show_translation"] is True
    response = client.patch("/api/me/", {"show_translation": False}, format="json")
    assert response.status_code == 200 and response.data["show_translation"] is False


def test_FR_CHAT_11_a_chinese_answer_is_retried_and_the_english_one_kept(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = chat_with_reply(client, fake_llm)
    fake_llm.replies = ["你好，你过得怎么样？", "Hello, how are you?"]
    response = translate(client, cid, 1)
    assert response.status_code == 200
    assert response.data["translation"] == "Hello, how are you?"
    assert "Latin alphabet" in fake_llm.calls[-1]["messages"][0]["content"]


def test_FR_CHAT_11_still_not_english_after_a_retry_saves_no_subtitle(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = chat_with_reply(client, fake_llm)
    fake_llm.replies = ["你好，你过得怎么样？", "你好吗？"]
    assert translate(client, cid, 1).status_code == 503
    assert "translation" not in Conversation.objects.get(pk=cid).transcript[1]

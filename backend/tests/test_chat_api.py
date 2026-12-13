"""Free chat, feedback, reports and data isolation (FR-CHAT-01, 02, 04; NFR-SEC-01)."""

import uuid

import pytest

from dialogue.llm import DialogueUnavailable
from dialogue.models import AIReport, Conversation

pytestmark = pytest.mark.django_db

LIST_URL = "/api/conversations/"


def start_chat(client) -> int:
    response = client.post(LIST_URL, {}, format="json")
    assert response.status_code == 201
    return response.data["id"]


def send(client, conversation_id, text):
    return client.post(
        f"/api/conversations/{conversation_id}/messages/", {"text": text}, format="json"
    )


def test_FR_CHAT_01_message_gets_japanese_reply_saved_with_latency(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = ['{"errors": []}', "いいですね。何の映画を見ましたか。"]

    response = send(client, cid, "週末に映画を見ました。")

    assert response.status_code == 201
    learner, partner = response.data["messages"]
    assert learner["role"] == "user" and learner["text"] == "週末に映画を見ました。"
    assert partner["role"] == "assistant"
    assert partner["text"] == "いいですね。何の映画を見ましたか。"
    assert partner["latency_ms"] >= 0 and partner["total_ms"] >= 0
    assert partner["filter"] == "ok"
    assert response.data["first_new_index"] == 0

    stored = Conversation.objects.get(pk=cid).transcript
    assert [m["role"] for m in stored] == ["user", "assistant"]


def test_FR_CHAT_01_history_is_sent_to_the_model(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    send(client, cid, "こんにちは。")
    send(client, cid, "映画が好きです。")
    reply_call = fake_llm.calls[-1]["messages"]
    assert [m["role"] for m in reply_call] == ["system", "user", "assistant", "user"]
    assert reply_call[-1]["content"] == "映画が好きです。"


def test_FR_CHAT_02_feedback_shown_for_learner_message(client_for):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    response = send(client, cid, "日本語は難しいでした。")
    learner = response.data["messages"][0]
    assert [f["rule"] for f in learner["feedback"]] == ["IADJ_PAST"]
    assert learner["feedback"][0]["fix"] == "難しかったです"


def test_FR_CHAT_01_model_down_returns_503_and_saves_nothing(client_for, monkeypatch):
    from dialogue import conversation as conversation_module

    def down(*args, **kwargs):
        raise DialogueUnavailable("connection refused")

    monkeypatch.setattr(conversation_module, "generate_reply", down)
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    response = send(client, cid, "こんにちは。")
    assert response.status_code == 503
    assert response.data["code"] == "dialogue_unavailable"
    assert Conversation.objects.get(pk=cid).transcript == []


@pytest.mark.parametrize("text", ["", "   ", "あ" * 301])
def test_FR_CHAT_01_invalid_message_rejected(client_for, text):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    assert send(client, cid, text).status_code == 400


def test_FR_CHAT_01_list_shows_own_conversations_only(client_for):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    alice_id = start_chat(alice)
    start_chat(bob)
    listed = alice.get(LIST_URL).data
    assert [c["id"] for c in listed] == [alice_id]


def test_FR_CHAT_01_resume_reopens_latest_chat(client_for):
    client = client_for(uuid.uuid4())
    first = client.post(LIST_URL, {"resume": True}, format="json")
    assert first.status_code == 201
    again = client.post(LIST_URL, {"resume": True}, format="json")
    assert again.status_code == 200 and again.data["id"] == first.data["id"]
    fresh = client.post(LIST_URL, {}, format="json")
    assert fresh.status_code == 201 and fresh.data["id"] != first.data["id"]
    latest = client.post(LIST_URL, {"resume": True}, format="json")
    assert latest.data["id"] == fresh.data["id"]
    assert Conversation.objects.count() == 2


def test_NFR_SEC_01_resume_never_returns_another_learners_chat(client_for):
    alice = client_for(uuid.uuid4())
    alice_id = alice.post(LIST_URL, {"resume": True}, format="json").data["id"]
    bob = client_for(uuid.uuid4()).post(LIST_URL, {"resume": True}, format="json")
    assert bob.status_code == 201 and bob.data["id"] != alice_id


def test_FR_CHAT_04_report_partner_message(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    cid = start_chat(client)
    send(client, cid, "こんにちは。")
    url = f"/api/conversations/{cid}/reports/"

    first = client.post(url, {"message_index": 1, "note": "unnatural"}, format="json")
    assert first.status_code == 201
    again = client.post(url, {"message_index": 1, "note": "really unnatural"}, format="json")
    assert again.status_code == 200

    report = AIReport.objects.get()
    assert report.user_id == user_id
    assert report.message_index == 1 and report.note == "really unnatural"
    assert report.created_at is not None


@pytest.mark.parametrize("index", [0, 2, 99])
def test_FR_CHAT_04_only_partner_messages_can_be_reported(client_for, index):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    send(client, cid, "こんにちは。")
    response = client.post(
        f"/api/conversations/{cid}/reports/", {"message_index": index}, format="json"
    )
    assert response.status_code == 400
    assert not AIReport.objects.exists()


def test_NFR_SEC_01_other_learners_conversation_is_not_found(client_for):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    cid = start_chat(alice)
    send(alice, cid, "こんにちは。")

    assert bob.get(f"/api/conversations/{cid}/").status_code == 404
    assert send(bob, cid, "こんにちは。").status_code == 404
    report = bob.post(f"/api/conversations/{cid}/reports/", {"message_index": 1}, format="json")
    assert report.status_code == 404
    assert len(Conversation.objects.get(pk=cid).transcript) == 2


def test_NFR_SEC_01_chat_requires_token(api_client):
    assert api_client.get(LIST_URL).status_code == 401
    assert api_client.post(LIST_URL, {}, format="json").status_code == 401


@pytest.mark.django_db
def test_NFR_SEC_01_model_turns_are_rate_limited_per_learner(client_for, settings):
    from django.core.cache import cache

    settings.TURN_RATE = "2/min"
    cache.clear()
    client = client_for(uuid.uuid4())
    url = "/api/conversations/999999/messages/"
    codes = [client.post(url, {"text": "はい"}, format="json").status_code for _ in range(3)]
    assert codes == [404, 404, 429]  # the limit applies before any model is called
    other = client_for(uuid.uuid4())  # another learner is not affected
    assert other.post(url, {"text": "はい"}).status_code == 404
    cache.clear()


def test_FR_CHAT_01_partner_keeps_earlier_answers(client_for, fake_llm):
    """14 Dec: an answer from many turns ago still reaches the model, and it is told not to
    ask again about what the learner already answered."""
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    send(client, cid, "兄弟はいません。")
    for _ in range(20):
        send(client, cid, "はい。")
    call = fake_llm.calls[-1]["messages"]
    system = call[0]["content"]
    assert "Never ask again" in system
    assert "兄弟はいません。" in system  # outside the history window, kept as a note
    assert len(call) == 1 + 30 + 1


def test_FR_CHAT_01_recent_answers_stay_in_the_history():
    from dialogue.conversation import learner_facts

    short = [
        {"role": "user", "text": "兄弟はいません。"},
        {"role": "assistant", "text": "そうですか。"},
    ]
    assert learner_facts(short) == ""  # still in the history itself


def test_FR_CHAT_12_saved_chats_list_titles_orders_and_hides_untouched_chats(client_for, fake_llm):
    """The saved-chats list (14 Dec): chats the learner took part in, newest first, each with a
    title taken from what they said; empty chats and other learners' chats stay out."""
    client = client_for(uuid.uuid4())
    other = client_for(uuid.uuid4())
    first = start_chat(client)
    fake_llm.replies = ['{"errors": []}', "いいですね。", '{"errors": []}', "そうですか。"]
    send(client, first, "週末に映画を見ました。")
    second = client.post(LIST_URL, {"resume": False}, format="json").data["id"]
    send(client, second, "あ" * 90)
    client.post(LIST_URL, {"resume": False}, format="json")  # opened, never used
    start_chat(other)

    rows = client.get(LIST_URL + "?talks=1").data

    assert [r["id"] for r in rows] == [second, first]
    assert rows[1]["title"] == "週末に映画を見ました。"
    assert rows[0]["title"] == "あ" * 59 + "…"
    assert [r["message_count"] for r in rows] == [1, 1]
    assert all(r["language"] == "ja" for r in rows)


def test_FR_CHAT_12_saved_chats_list_is_only_the_current_course(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = ['{"errors": []}', "いいですね。"]
    send(client, cid, "こんにちは")
    Conversation.objects.filter(pk=cid).update(language="ko")  # a chat from another course
    assert client.get(LIST_URL + "?talks=1").data == []


def test_FR_CHAT_13_a_message_in_the_learners_language_becomes_the_course_language(
    client_for, fake_llm
):
    """15 Dec: stuck for words, the learner types English; Lotl says it in Japanese, gives grammar
    feedback on that sentence and answers it. Both versions are kept."""
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = ["こんにちは、お元気ですか。", '{"errors": []}', "はい、元気です。"]

    response = send(client, cid, "Hello, how are you?")

    assert response.status_code == 201
    learner, partner = response.data["messages"]
    assert learner["text"] == "こんにちは、お元気ですか。"
    assert learner["original"] == "Hello, how are you?"
    assert "feedback" in learner and partner["text"] == "はい、元気です。"
    saved = Conversation.objects.get(pk=cid).transcript[0]
    assert (
        saved["text"] == "こんにちは、お元気ですか。" and saved["original"] == "Hello, how are you?"
    )


def test_FR_CHAT_13_a_message_already_in_the_course_language_is_left_alone(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = ['{"errors": []}', "いいですね。"]

    learner, _ = send(client, cid, "こんにちは").data["messages"]

    assert learner["text"] == "こんにちは" and "original" not in learner
    assert fake_llm.replies == []  # no extra model call was made to translate


def test_FR_CHAT_13_a_translation_not_in_the_course_language_saves_nothing(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = ["Hello, how are you?", "Hello, how are you?"]  # the model ignored the task

    response = send(client, cid, "Hello, how are you?")

    assert response.status_code == 503
    assert Conversation.objects.get(pk=cid).transcript == []


@pytest.mark.parametrize(
    ("text", "code", "expected"),
    [
        ("Hello", "ja", True),
        ("konnichiwa", "ja", True),
        ("こんにちは", "ja", False),
        ("私は pizza が好き", "ja", False),
        ("你好", "ja", False),  # Han characters count as Japanese script
        ("Hello", "ko", True),
        ("안녕하세요", "ko", False),
        ("Hello", "zh", True),
        ("你好吗", "zh", False),
        ("你好吗", "en", True),
        ("Hello there", "en", False),
        ("12345", "ja", False),
        ("😀", "ja", False),
    ],
)
def test_FR_CHAT_13_which_messages_are_put_into_the_course_language(text, code, expected):
    from dialogue.translate import needs_target

    assert needs_target(text, code) is expected

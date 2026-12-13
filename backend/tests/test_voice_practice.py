"""Speaking practice as a spoken conversation that Lotl opens (FR-VOICE-07)."""

import uuid

import pytest

from accounts.models import Profile
from core import languages
from dialogue import level
from dialogue.models import Conversation
from dialogue.voice_practice import OPENERS, TOPIC_LINES, TOPICS, next_topic

pytestmark = pytest.mark.django_db

LIST_URL = "/api/conversations/"
LOWEST = {"ja": "N5", "zh": "H1", "en": "A1"}


def start_voice(client) -> dict:
    response = client.post(LIST_URL, {"mode": "voice"}, format="json")
    assert response.status_code == 201
    return response.data


def test_FR_VOICE_07_lotl_speaks_first_in_the_course_language(client_for):
    user = uuid.uuid4()
    Profile.objects.create(user_id=user, target_language="ko", level="K1")
    data = start_voice(client_for(user))

    assert data["mode"] == "voice"
    [opener] = data["transcript"]
    assert opener["role"] == "assistant" and opener["model"] == "authored"
    assert opener["text"] in [text for text, _ in OPENERS["ko"]]
    assert opener["translation"] and opener["tokens"]


def test_FR_VOICE_07_every_new_practice_starts_fresh(client_for):
    client = client_for(uuid.uuid4())
    first, second = start_voice(client), start_voice(client)
    assert first["id"] != second["id"]
    assert Conversation.objects.filter(mode="voice").count() == 2


def test_FR_VOICE_07_reply_continues_from_lotls_question(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_voice(client)["id"]
    fake_llm.replies = ['{"errors": []}', "いいですね。"]
    response = client.post(
        f"/api/conversations/{cid}/messages/", {"text": "映画を見ました。"}, format="json"
    )
    assert response.status_code == 201
    roles = [m["role"] for m in fake_llm.calls[-1]["messages"]]
    assert roles == ["system", "assistant", "user"]
    stored = Conversation.objects.get(pk=cid).transcript
    assert [m["role"] for m in stored] == ["assistant", "user", "assistant"]


def test_FR_CHAT_01_free_chat_still_starts_empty(client_for):
    data = client_for(uuid.uuid4()).post(LIST_URL, {}, format="json").data
    assert data["mode"] == "chat" and data["transcript"] == []


@pytest.mark.parametrize("code", ["ja", "zh", "en"])
def test_FR_VOICE_07_openers_stay_within_the_lowest_level(code):
    pack = languages.get(code)
    for text, _ in OPENERS[code]:
        result = level.check(text, LOWEST[code], pack)
        assert result.ok, (text, result.words())


def test_FR_VOICE_07_new_practices_rotate_through_topics(client_for):
    client = client_for(uuid.uuid4())
    topics = [start_voice(client)["transcript"][0]["topic"] for _ in range(len(TOPICS))]
    assert sorted(topics) == sorted(TOPICS)  # no topic twice before all ten were used


def test_FR_VOICE_07_the_learner_can_pick_the_topic(client_for):
    client = client_for(uuid.uuid4())
    response = client.post(LIST_URL, {"mode": "voice", "topic": "weather"}, format="json")
    assert response.status_code == 201
    assert response.data["transcript"][0]["topic"] == "weather"
    assert (
        client.post(LIST_URL, {"mode": "voice", "topic": "nope"}, format="json").status_code == 400
    )


def test_FR_VOICE_07_every_topic_has_a_line_in_every_course():
    for code, lines in TOPIC_LINES.items():
        assert set(lines) == set(TOPICS), code
    assert next_topic(TOPICS[1:]) == TOPICS[0]

"""Guided conversation: easy replies a beginner could say next (FR-VOICE-07, 14 Dec)."""

import json
import uuid

import pytest

from dialogue.suggest import parse

pytestmark = pytest.mark.django_db

LIST_URL = "/api/conversations/"


def start_voice(client) -> int:
    return client.post(LIST_URL, {"mode": "voice"}, format="json").data["id"]


def test_FR_VOICE_07_guided_mode_suggests_easy_replies(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_voice(client)
    fake_llm.replies = [
        json.dumps(
            {
                "replies": [
                    {"text": "コーヒーが好きです。", "meaning": "I like coffee."},
                    {"text": "お茶が好きです。", "meaning": "I like tea."},
                ]
            },
            ensure_ascii=False,
        )
    ]
    response = client.post(f"{LIST_URL}{cid}/suggest/", {}, format="json")
    assert response.status_code == 200
    replies = response.data["replies"]
    assert [r["text"] for r in replies] == ["コーヒーが好きです。", "お茶が好きです。"]
    assert replies[0]["meaning"] == "I like coffee." and replies[0]["tokens"]
    assert fake_llm.calls[-1]["json_output"] is True


def test_FR_VOICE_07_guided_mode_drops_replies_above_the_level(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_voice(client)
    fake_llm.replies = [
        json.dumps(
            {
                "replies": [
                    {"text": "憂鬱な気分を克服したいです。", "meaning": "too hard"},
                    {"text": "はい、好きです。", "meaning": "Yes, I like it."},
                ]
            },
            ensure_ascii=False,
        )
    ]
    replies = client.post(f"{LIST_URL}{cid}/suggest/", {}, format="json").data["replies"]
    assert [r["text"] for r in replies] == ["はい、好きです。"]


def test_NFR_SEC_01_suggestions_only_for_your_own_conversation(client_for):
    cid = start_voice(client_for(uuid.uuid4()))
    other = client_for(uuid.uuid4())
    assert other.post(f"{LIST_URL}{cid}/suggest/", {}, format="json").status_code == 404


def test_FR_VOICE_07_a_chat_with_nothing_from_lotl_has_nothing_to_answer(client_for):
    client = client_for(uuid.uuid4())
    cid = client.post(LIST_URL, {}, format="json").data["id"]
    assert client.post(f"{LIST_URL}{cid}/suggest/", {}, format="json").status_code == 400


def test_FR_VOICE_07_malformed_model_output_gives_no_suggestions():
    assert parse("not json") == []
    assert parse('{"replies": [{"text": ""}, "x", {"text": "はい"}]}') == [
        {"text": "はい", "meaning": ""}
    ]

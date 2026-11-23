"""Dialogue model client and output language filter (ADR-003, L-14)."""

import pytest
import requests

from dialogue import llm
from dialogue.filters import language_problem
from dialogue.prompts import FALLBACK_REPLY
from dialogue.replies import FILTER_FALLBACK, FILTER_OK, FILTER_RETRIED, generate_reply


@pytest.mark.parametrize(
    "text, problem",
    [
        ("そうですね。週末は何をしましたか。", None),
        ("映画を見ました。", None),
        ("いいですね! I also like movies.", "latin"),
        ("我也喜欢看电影。", "no_kana"),
        ("좋아요", "hangul"),
        ("   ", "empty"),
        ("Ｎ５の勉強ですか。", None),  # a single full-width letter is not an English word
    ],
)
def test_L14_language_filter(text, problem):
    assert language_problem(text) == problem


def test_FR_CHAT_01_reply_passes_filter(fake_llm):
    fake_llm.replies = ["いいですね。何の映画ですか。"]
    reply = generate_reply("system", [{"role": "user", "content": "映画を見ました。"}])
    assert reply.text == "いいですね。何の映画ですか。"
    assert reply.filter == FILTER_OK
    assert len(fake_llm.calls) == 1


def test_L14_code_switched_reply_is_retried(fake_llm):
    fake_llm.replies = ["Nice! 何の映画ですか。", "いいですね。何の映画ですか。"]
    reply = generate_reply("system", [{"role": "user", "content": "映画を見ました。"}])
    assert reply.filter == FILTER_RETRIED
    assert reply.rejected == ("latin",)
    assert reply.text == "いいですね。何の映画ですか。"
    assert reply.latency_ms == 2  # both attempts are counted


def test_L14_two_failures_fall_back_to_authored_line(fake_llm):
    fake_llm.replies = ["Nice movie!", "我也喜欢。"]
    reply = generate_reply("system", [{"role": "user", "content": "映画を見ました。"}])
    assert reply.filter == FILTER_FALLBACK
    assert reply.text == FALLBACK_REPLY
    assert reply.rejected == ("latin", "no_kana")


def test_ollama_errors_raise_dialogue_unavailable(monkeypatch):
    def refuse(*args, **kwargs):
        raise requests.ConnectionError("connection refused")

    monkeypatch.setattr(llm.requests, "post", refuse)
    with pytest.raises(llm.DialogueUnavailable):
        llm.OllamaClient(url="http://127.0.0.1:1", model="m").chat([])


def test_ollama_client_sends_expected_payload(monkeypatch):
    sent = {}

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"message": {"content": " はい。 "}}

    def fake_post(url, json, timeout):
        sent.update(url=url, json=json)
        return Response()

    monkeypatch.setattr(llm.requests, "post", fake_post)
    result = llm.OllamaClient(url="http://h:1/", model="qwen2.5:1.5b").chat(
        [{"role": "user", "content": "こんにちは"}], json_output=True
    )
    assert result.text == "はい。"
    assert result.model == "ollama:qwen2.5:1.5b"
    assert sent["url"] == "http://h:1/api/chat"
    assert sent["json"]["format"] == "json"
    assert sent["json"]["stream"] is False


def test_NFR_RES_01_every_request_sends_the_same_context_size(monkeypatch, settings):
    """A fixed num_ctx keeps Ollama from reloading the model between callers (ADR-018)."""
    settings.DIALOGUE_NUM_CTX = 2048
    sent = []

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"message": {"content": "はい。"}}

    def fake_post(url, json, timeout):
        sent.append(json)
        return Response()

    monkeypatch.setattr(llm.requests, "post", fake_post)
    client = llm.OllamaClient(url="http://h:1", model="qwen2.5:1.5b")
    client.chat([{"role": "user", "content": "a"}])
    client.chat([{"role": "user", "content": "b"}], json_output=True, max_tokens=200)
    assert [p["options"]["num_ctx"] for p in sent] == [2048, 2048]

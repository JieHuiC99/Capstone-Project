"""Hosted demo engines (NFR-ACCESS-01, ADR-023): Groq chat and speech-to-text, mocked HTTP.

The laptop setup and the evaluation use Ollama and the local ASR service; these engines are
selected only by the hosted demo's settings. No test reaches the network.
"""

import io
import wave

import pytest
import requests

from dialogue import llm
from voice import engines

KEY = "gsk_test_not_a_real_key"


class FakeResponse:
    def __init__(self, status=200, body=None, headers=None):
        self.status_code = status
        self._body = body if body is not None else {}
        self.headers = headers or {}

    def json(self):
        if isinstance(self._body, Exception):
            raise self._body
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(response=self)


@pytest.fixture
def groq(settings, monkeypatch):
    settings.GROQ_API_KEY = KEY
    settings.GROQ_BASE_URL = "https://groq.test/openai/v1/"
    settings.GROQ_CHAT_MODEL = "chat-model"
    settings.GROQ_FAST_MODEL = "fast-model"
    settings.GROQ_ASR_MODEL = "whisper-model"
    settings.GROQ_RETRY_MAX_WAIT_S = 3.0
    monkeypatch.setattr(llm.time, "sleep", lambda seconds: None)
    sent = []

    def install(response):
        """One response for every call, or a list answered in order."""
        queue = list(response) if isinstance(response, list) else None

        def fake_post(url, **kwargs):
            sent.append({"url": url, **kwargs})
            current = queue.pop(0) if queue is not None else response
            if isinstance(current, Exception):
                raise current
            return current

        monkeypatch.setattr(requests, "post", fake_post)
        monkeypatch.setattr(llm.requests, "post", fake_post)

    return sent, install


def reply(text):
    return FakeResponse(200, {"choices": [{"message": {"content": text}}]})


# --- chat -----------------------------------------------------------------------------


def test_NFR_ACCESS_01_groq_chat_sends_an_openai_style_request(groq):
    sent, install = groq
    install(reply(" そうですね。 "))
    result = llm.GroqClient().chat([{"role": "user", "content": "こんにちは"}], max_tokens=50)
    assert result.text == "そうですね。"
    assert result.model == "groq:chat-model"
    call = sent[0]
    assert call["url"] == "https://groq.test/openai/v1/chat/completions"
    assert call["headers"] == {"Authorization": f"Bearer {KEY}"}
    assert call["json"]["model"] == "chat-model"
    assert call["json"]["max_tokens"] == 50
    assert "response_format" not in call["json"]


def test_NFR_ACCESS_01_groq_json_calls_use_the_fast_model_in_json_mode(groq):
    sent, install = groq
    install(reply('{"errors": []}'))
    result = llm.GroqClient().chat([{"role": "user", "content": "x"}], json_output=True)
    assert sent[0]["json"]["model"] == "fast-model"
    assert sent[0]["json"]["response_format"] == {"type": "json_object"}
    assert result.model == "groq:fast-model"


def test_NFR_ACCESS_01_groq_reasoning_effort_and_headroom(groq, settings):
    """Reasoning models: replies skip thinking; JSON checks think briefly with room to answer."""
    settings.GROQ_CHAT_REASONING_EFFORT = "none"
    settings.GROQ_FAST_REASONING_EFFORT = "low"
    settings.GROQ_REASONING_HEADROOM = 256
    sent, install = groq
    install(reply('{"errors": []}'))
    llm.GroqClient().chat([{"role": "user", "content": "x"}], max_tokens=64)
    llm.GroqClient().chat([{"role": "user", "content": "x"}], max_tokens=30, json_output=True)
    assert sent[0]["json"]["reasoning_effort"] == "none"
    assert sent[0]["json"]["max_tokens"] == 64
    assert sent[1]["json"]["reasoning_effort"] == "low"
    assert sent[1]["json"]["max_tokens"] == 30 + 256

    settings.GROQ_FAST_REASONING_EFFORT = ""  # a non-reasoning model: parameter not sent
    llm.GroqClient().chat([{"role": "user", "content": "x"}], max_tokens=30, json_output=True)
    assert "reasoning_effort" not in sent[2]["json"]
    assert sent[2]["json"]["max_tokens"] == 30


def test_NFR_ACCESS_01_groq_hidden_reasoning_is_removed(groq):
    _, install = groq
    install(reply("<think>the learner said hello\nreply simply</think>\nこんにちは！"))
    assert llm.GroqClient().chat([{"role": "user", "content": "x"}]).text == "こんにちは！"


@pytest.mark.parametrize(
    "response",
    [
        FakeResponse(429),
        FakeResponse(500),
        FakeResponse(200, {"choices": []}),
        FakeResponse(200, ValueError("not json")),
        requests.ConnectionError("down"),
    ],
)
def test_NFR_ACCESS_01_groq_failures_become_dialogue_unavailable(groq, response):
    _, install = groq
    install(response)
    with pytest.raises(llm.DialogueUnavailable) as caught:
        llm.GroqClient().chat([{"role": "user", "content": "x"}])
    assert KEY not in str(caught.value)


def test_NFR_ACCESS_01_groq_retries_once_after_a_short_rate_limit(groq):
    sent, install = groq
    install([FakeResponse(429, headers={"retry-after": "1"}), reply("はい。")])
    completion = llm.GroqClient().chat([{"role": "user", "content": "x"}])
    assert completion.text == "はい。"
    assert len(sent) == 2


def test_NFR_ACCESS_01_groq_does_not_wait_out_a_long_rate_limit(groq):
    sent, install = groq
    install([FakeResponse(429, headers={"retry-after": "40"}), reply("unused")])
    with pytest.raises(llm.DialogueUnavailable, match="busy"):
        llm.GroqClient().chat([{"role": "user", "content": "x"}])
    assert len(sent) == 1


BAD_JSON = {"error": {"code": "json_validate_failed", "message": "Failed to generate JSON."}}


def test_NFR_ACCESS_01_groq_asks_again_once_when_the_model_wrote_invalid_json(groq):
    sent, install = groq
    install([FakeResponse(400, BAD_JSON), reply('{"replies": []}')])
    completion = llm.GroqClient().chat([{"role": "user", "content": "x"}], json_output=True)
    assert completion.text == '{"replies": []}'
    assert len(sent) == 2


def test_NFR_ACCESS_01_groq_invalid_json_twice_is_unavailable_not_a_retired_model(groq, caplog):
    sent, install = groq
    install([FakeResponse(400, BAD_JSON), FakeResponse(400, BAD_JSON)])
    with pytest.raises(llm.DialogueUnavailable):
        llm.GroqClient().chat([{"role": "user", "content": "x"}], json_output=True)
    assert len(sent) == 2
    assert "invalid JSON" in caplog.text
    assert "check GROQ" not in caplog.text


def test_NFR_ACCESS_01_groq_retired_model_is_named_in_the_log(groq, caplog):
    _, install = groq
    install(FakeResponse(404))
    with pytest.raises(llm.DialogueUnavailable):
        llm.GroqClient().chat([{"role": "user", "content": "x"}])
    assert "chat-model" in caplog.text
    assert KEY not in caplog.text


def test_NFR_ACCESS_01_groq_ping_checks_the_key_without_chatting(groq, monkeypatch):
    calls = []

    def fake_get(url, **kwargs):
        calls.append(url)
        return FakeResponse(200)

    monkeypatch.setattr(llm.requests, "get", fake_get)
    assert llm.GroqClient().ping() is True
    assert calls == ["https://groq.test/openai/v1/models"]
    assert llm.GroqClient().label() == "groq:chat-model"


def test_NFR_ACCESS_01_groq_ping_says_why_it_failed_without_the_key(groq, monkeypatch, caplog):
    rejected = FakeResponse(401)
    rejected.text = f'{{"error": {{"message": "Invalid API Key {KEY}"}}}}'
    monkeypatch.setattr(llm.requests, "get", lambda url, **kwargs: rejected)
    client = llm.GroqClient()
    assert client.ping() is False
    assert client.ping_error == "HTTP 401"
    assert "Invalid API Key" in caplog.text
    assert KEY not in caplog.text

    def timeout(url, **kwargs):
        raise requests.Timeout()

    monkeypatch.setattr(llm.requests, "get", timeout)
    assert client.ping() is False
    assert client.ping_error == "timeout"


def test_NFR_ACCESS_01_groq_without_a_key_is_unavailable(settings):
    settings.GROQ_API_KEY = ""
    with pytest.raises(llm.DialogueUnavailable, match="GROQ_API_KEY"):
        llm.GroqClient().chat([{"role": "user", "content": "x"}])


def test_NFR_ACCESS_01_hosted_demo_never_uses_a_tuned_local_model(settings, monkeypatch):
    settings.DIALOGUE_MODELS = {"ja": "lotl-jlpt"}
    monkeypatch.setattr(llm, "get_client", lambda: llm.GroqClient())
    llm.forget_installed()
    assert llm.model_for("ja") == settings.DIALOGUE_MODEL
    llm.forget_installed()


# --- speech-to-text -------------------------------------------------------------------


def test_NFR_ACCESS_01_wav16_is_mono_16bit_16khz_and_clips():
    data = engines.wav16([0.0, 0.5, -0.5, 2.0, -2.0])
    with wave.open(io.BytesIO(data)) as f:
        assert (f.getnchannels(), f.getsampwidth(), f.getframerate()) == (1, 2, 16_000)
        frames = f.readframes(5)
    values = [int.from_bytes(frames[i : i + 2], "little", signed=True) for i in range(0, 10, 2)]
    assert values == [0, 16383, -16383, 32767, -32767]


def test_NFR_ACCESS_01_groq_asr_sends_wav_with_the_language(groq):
    sent, install = groq
    install(FakeResponse(200, {"text": " 私は毎日学校に行きます。 "}))
    asr = engines.GroqASR()
    assert asr.name == "groq:whisper-model"
    assert asr.transcribe([0.0] * 1600, language="zh") == "私は毎日学校に行きます。"
    call = sent[0]
    assert call["url"] == "https://groq.test/openai/v1/audio/transcriptions"
    assert call["data"]["model"] == "whisper-model"
    assert call["data"]["language"] == "zh"
    name, payload, content_type = call["files"]["file"]
    assert (name, content_type) == ("speech.wav", "audio/wav")
    assert payload[:4] == b"RIFF"


@pytest.mark.parametrize(
    "response", [FakeResponse(429), FakeResponse(503), requests.Timeout("slow")]
)
def test_NFR_ACCESS_01_groq_asr_failures_become_voice_unavailable(groq, response):
    _, install = groq
    install(response)
    with pytest.raises(engines.VoiceUnavailable) as caught:
        engines.GroqASR().transcribe([0.0] * 1600)
    assert KEY not in str(caught.value)


def test_NFR_ACCESS_01_groq_asr_without_a_key_is_unavailable(settings):
    settings.GROQ_API_KEY = ""
    with pytest.raises(engines.VoiceUnavailable, match="GROQ_API_KEY"):
        engines.GroqASR()


@pytest.mark.parametrize(
    "bad, why",
    [
        ("gsk_abc\ndef", "space or line break"),
        ("gsk_abc def", "space or line break"),
        ("gsk_abc​def", "hidden character"),
        ("abc123", "does not start with gsk_"),
    ],
)
def test_NFR_ACCESS_01_groq_ping_names_a_malformed_key_without_showing_it(groq, settings, bad, why):
    settings.GROQ_API_KEY = bad
    client = llm.GroqClient()
    assert client.ping() is False
    assert why in client.ping_error and bad not in client.ping_error

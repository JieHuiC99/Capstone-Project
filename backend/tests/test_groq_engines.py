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
    def __init__(self, status=200, body=None):
        self.status_code = status
        self._body = body if body is not None else {}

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
    sent = []

    def install(response):
        def fake_post(url, **kwargs):
            sent.append({"url": url, **kwargs})
            if isinstance(response, Exception):
                raise response
            return response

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

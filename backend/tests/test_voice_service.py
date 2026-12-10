"""The local ASR service engines (ADR-008), with HTTP mocked (FR-VOICE-01, NFR-PRIV-01)."""

from array import array

import pytest
import requests

from voice import engines


class FakeResponse:
    def __init__(self, status_code=200, content=b"", payload=None):
        self.status_code = status_code
        self.content = content
        self._payload = payload

    def json(self):
        if self._payload is None:
            raise ValueError("no json")
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))


@pytest.fixture
def service(monkeypatch, settings):
    settings.VOICE_ASR_URL = "http://127.0.0.1:8002/"
    calls = []
    replies = {}

    def post(url, data=None, headers=None, timeout=None, params=None):
        calls.append(("POST", url, data, timeout))
        replies.setdefault("_params", []).append(params)
        reply = replies[url.rsplit("/", 1)[-1]]
        if isinstance(reply, Exception):
            raise reply
        return reply

    def get(url, timeout=None):
        calls.append(("GET", url, None, timeout))
        reply = replies["health"]
        if isinstance(reply, Exception):
            raise reply
        return reply

    monkeypatch.setattr(requests, "post", post)
    monkeypatch.setattr(requests, "get", get)
    return calls, replies


def test_FR_VOICE_01_service_decoder_returns_float32_samples(service):
    calls, replies = service
    pcm = array("f", [0.0, 0.5, -0.5]).tobytes()
    replies["decode"] = FakeResponse(200, pcm)

    samples = engines.ServiceDecoder().decode(b"m4a bytes")

    assert list(samples) == [0.0, 0.5, -0.5]
    method, url, body, _ = calls[0]
    assert (method, url, body) == ("POST", "http://127.0.0.1:8002/decode", b"m4a bytes")


@pytest.mark.parametrize("status", [413, 422])
def test_FR_VOICE_01_undecodable_upload_is_an_audio_error(service, status):
    _, replies = service
    replies["decode"] = FakeResponse(status, payload={"error": "x"})
    with pytest.raises(engines.AudioError):
        engines.ServiceDecoder().decode(b"junk")


def test_FR_VOICE_01_service_down_means_voice_unavailable(service):
    _, replies = service
    replies["decode"] = requests.ConnectionError("refused")
    replies["health"] = requests.ConnectionError("refused")
    with pytest.raises(engines.VoiceUnavailable):
        engines.ServiceDecoder().decode(b"m4a")
    with pytest.raises(engines.VoiceUnavailable):
        engines.ServiceASR()


def test_FR_VOICE_01_service_timeout_means_voice_unavailable(service):
    _, replies = service
    replies["health"] = FakeResponse(200, payload={"model": "m"})
    replies["transcribe"] = requests.Timeout("slow")
    with pytest.raises(engines.VoiceUnavailable):
        engines.ServiceASR().transcribe([0.0] * 10)


def test_FR_VOICE_01_service_asr_sends_pcm_and_names_the_model(service):
    calls, replies = service
    replies["health"] = FakeResponse(200, payload={"status": "ok", "model": "wasm:whisper-base"})
    replies["transcribe"] = FakeResponse(200, payload={"text": " こんにちは。 ", "model": "x"})

    asr = engines.ServiceASR()
    text = asr.transcribe([0.25, -0.25])

    assert asr.name == "wasm:whisper-base"
    assert text == "こんにちは。"
    _, url, body, timeout = calls[-1]
    assert url.endswith("/transcribe") and timeout == 60
    assert body == array("f", [0.25, -0.25]).tobytes()


def test_FR_AR_03_service_asr_sends_the_requested_language(service):
    calls, replies = service
    replies["health"] = FakeResponse(200, payload={"status": "ok", "model": "wasm:whisper-base"})
    replies["transcribe"] = FakeResponse(200, payload={"text": "你好", "model": "x"})

    assert engines.ServiceASR().transcribe([0.0], "zh") == "你好"
    assert replies["_params"][-1] == {"language": "zh"}


def test_FR_AR_03_asr_language_follows_the_pack_where_the_service_offers_it():
    assert engines.asr_language("N5") == "ja"
    assert engines.asr_language("H1") == "zh"
    assert engines.asr_language("K1") == "ja"  # Korean speech input not offered yet (L-27)


def test_FR_VOICE_01_hosted_asr_languages_add_korean_and_english(settings):
    settings.VOICE_ASR_LANGUAGES = ["ja", "zh", "ko", "en"]
    assert engines.asr_language("K1") == "ko"
    assert engines.asr_language("A2") == "en"
    assert engines.asr_language_of("ko") == "ko"
    assert engines.asr_language_of("") == "ja"
    assert engines.asr_language_of("xx") == "ja"  # unknown code: the default


def test_FR_VOICE_01_service_error_during_transcription(service):
    _, replies = service
    replies["health"] = FakeResponse(200, payload={"model": "m"})
    replies["transcribe"] = FakeResponse(500, payload={"error": "internal error"})
    with pytest.raises(engines.VoiceUnavailable):
        engines.ServiceASR().transcribe([0.0])


def test_FR_VOICE_01_decoded_service_samples_pass_the_duration_checks(service, settings):
    """decode_upload works on the array the service returns (no numpy in the core)."""
    _, replies = service
    settings.VOICE_DECODER = "voice.engines.ServiceDecoder"
    engines.reset_engines()
    replies["decode"] = FakeResponse(200, array("f", [0.0] * engines.SAMPLE_RATE).tobytes())
    try:
        timed = engines.decode_upload(b"m4a")
        assert len(timed.value) == engines.SAMPLE_RATE
        replies["decode"] = FakeResponse(200, array("f", [0.0] * 100).tobytes())
        with pytest.raises(engines.AudioError, match="too short"):
            engines.decode_upload(b"m4a")
    finally:
        engines.reset_engines()


def test_NFR_PRIV_01_service_url_defaults_to_localhost():
    from django.conf import settings as django_settings

    from config import settings as base

    assert base.VOICE_ASR_URL.startswith("http://127.0.0.1:")
    assert django_settings.VOICE_DECODER == "voice.engines.FakeDecoder"  # tests never call out


# --- ADR-031: the hosted server reads browser WAV itself ------------------------------------


def _wav(samples, rate=16_000, channels=1):
    import io
    import struct
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(struct.pack(f"<{len(samples)}h", *samples))
    return buf.getvalue()


def test_FR_VOICE_01_wav_decoder_reads_browser_recordings():
    samples = engines.WavDecoder().decode(_wav([0, 16384, -16384, 32767]))
    assert list(samples) == pytest.approx([0.0, 0.5, -0.5, 32767 / 32768])


def test_FR_VOICE_01_wav_decoder_mixes_stereo_and_resamples_to_16k():
    one_second_48k = [1000] * 48_000
    samples = engines.WavDecoder().decode(_wav(one_second_48k, rate=48_000))
    assert len(samples) == 16_000 and samples[0] == pytest.approx(1000 / 32768)
    stereo = engines.WavDecoder().decode(_wav([1000, 3000] * 10, channels=2))
    assert len(stereo) == 10 and stereo[0] == pytest.approx(2000 / 32768)


def test_FR_VOICE_01_wav_decoder_refuses_other_formats():
    with pytest.raises(engines.AudioError):
        engines.WavDecoder().decode(b"\x00\x00\x00 ftypM4A not a wav")
    with pytest.raises(engines.AudioError):
        engines.WavDecoder().decode(_wav([]))

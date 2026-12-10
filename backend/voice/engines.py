"""Audio decoding, speech recognition and speech synthesis (ADR-003, ADR-005, ADR-008).

Default: decoding and Whisper run in the local ASR service (``services/asr``, WebAssembly
in Node, ADR-008), which Smart App Control cannot block; Django talks to it over
localhost HTTP with ``requests``. The older in-process engines (FFmpeg, Transformers,
Piper) need the optional ``requirements-voice.txt`` and are imported lazily, so
Django, CI and the test-suite run without them.
Which engines are used is set in settings (``VOICE_DECODER``, ``VOICE_ASR``,
``VOICE_TTS``); the test settings select the fakes.

Models load once per process and inference is serialised with a lock: memory,
not concurrency, is the constraint on the 7.7 GB laptop (ADR-005).
"""

import io
import subprocess
import sys
import threading
import time
import wave
from array import array
from dataclasses import dataclass
from functools import cache

from django.conf import settings
from django.utils.module_loading import import_string

SAMPLE_RATE = 16_000  # Whisper's input rate


class AudioError(ValueError):
    """The upload is not decodable audio, or is too long or empty."""


class VoiceUnavailable(Exception):
    """A voice engine could not be loaded (e.g. voice dependencies not installed)."""


@dataclass(frozen=True)
class Timed:
    value: object
    ms: int


def _timed(fn, *args) -> Timed:
    start = time.perf_counter()
    value = fn(*args)
    return Timed(value, round((time.perf_counter() - start) * 1000))


def pcm16_wav(samples, rate: int) -> bytes:
    """Mono 16-bit WAV bytes from float samples in [-1, 1]."""
    import numpy as np

    pcm = (np.clip(np.asarray(samples, dtype=np.float32), -1.0, 1.0) * 32767).astype("<i2")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes(pcm.tobytes())
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# Local ASR service (ADR-008): decoding and Whisper in WebAssembly, on 127.0.0.1
# ---------------------------------------------------------------------------


def _float32_bytes(samples) -> bytes:
    pcm = samples if isinstance(samples, array) and samples.typecode == "f" else array("f", samples)
    if sys.byteorder != "little":
        pcm = array("f", pcm)
        pcm.byteswap()
    return pcm.tobytes()


def _service_post(path: str, body: bytes, timeout: float, params: dict | None = None):
    import requests

    try:
        return requests.post(
            f"{settings.VOICE_ASR_URL.rstrip('/')}{path}",
            data=body,
            params=params,
            headers={"Content-Type": "application/octet-stream"},
            timeout=timeout,
        )
    except requests.RequestException as exc:
        raise VoiceUnavailable("The speech service is not running.") from exc


class ServiceDecoder:
    """Phone AAC/m4a (or WAV) -> 16 kHz mono float32, decoded by the ASR service.

    The upload is sent over localhost and never written to disk (NFR-PRIV-01).
    """

    name = "faad2-wasm (services/asr)"

    def decode(self, data: bytes):
        response = _service_post("/decode", data, timeout=30)
        if response.status_code in (413, 422):
            raise AudioError("The recording could not be read.")
        if response.status_code != 200:
            raise VoiceUnavailable(f"Speech service error {response.status_code}.")
        samples = array("f")
        samples.frombytes(response.content[: len(response.content) // 4 * 4])
        if sys.byteorder != "little":
            samples.byteswap()
        return samples


class ServiceASR:
    """Whisper base (int8 ONNX) in WebAssembly, run by the ASR service."""

    def __init__(self):
        import requests

        try:
            health = requests.get(f"{settings.VOICE_ASR_URL.rstrip('/')}/health", timeout=5)
            health.raise_for_status()
            self.name = health.json()["model"]
        except (requests.RequestException, ValueError, KeyError) as exc:
            raise VoiceUnavailable("The speech service is not running.") from exc

    def transcribe(self, samples, language: str = "ja") -> str:
        response = _service_post(
            "/transcribe", _float32_bytes(samples), timeout=60, params={"language": language}
        )
        if response.status_code != 200:
            raise VoiceUnavailable(f"Speech service error {response.status_code}.")
        return str(response.json().get("text", "")).strip()


# ---------------------------------------------------------------------------
# Hosted evaluator demo (ADR-023): Whisper large-v3 through Groq's API
# ---------------------------------------------------------------------------


def wav16(samples, rate: int = SAMPLE_RATE) -> bytes:
    """Mono 16-bit PCM WAV from float samples in [-1, 1], with the standard library only."""
    pcm = array("h", (int(max(-1.0, min(1.0, x)) * 32767) for x in samples))
    if sys.byteorder != "little":
        pcm.byteswap()
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes(pcm.tobytes())
    return buffer.getvalue()


class GroqASR:
    """Speech-to-text by Groq's Whisper, for the hosted demo only (ADR-023).

    The laptop setup (and the CER evaluation) uses ``ServiceASR``. Decoding still uses
    ``VOICE_DECODER`` (the ASR service's /decode, without loading its model), so this
    receives the same 16 kHz samples and sends them as WAV with the pack's language. The
    API key comes from the environment and is never logged.
    """

    def __init__(self):
        if not settings.GROQ_API_KEY:
            raise VoiceUnavailable("Speech recognition is not configured (GROQ_API_KEY).")
        self.name = f"groq:{settings.GROQ_ASR_MODEL}"

    def transcribe(self, samples, language: str = "ja") -> str:
        import requests

        try:
            response = requests.post(
                f"{settings.GROQ_BASE_URL.rstrip('/')}/audio/transcriptions",
                headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}"},
                files={"file": ("speech.wav", wav16(samples), "audio/wav")},
                data={
                    "model": settings.GROQ_ASR_MODEL,
                    "language": language,
                    "response_format": "json",
                    "temperature": "0",
                },
                timeout=settings.GROQ_TIMEOUT_S,
            )
        except requests.RequestException as exc:
            reason = type(exc).__name__
            raise VoiceUnavailable(f"Speech recognition unavailable: {reason}") from None
        if response.status_code == 429:
            raise VoiceUnavailable("Speech recognition is busy (rate limit); try again.")
        if response.status_code != 200:
            raise VoiceUnavailable(f"Speech recognition error {response.status_code}.")
        try:
            return str(response.json().get("text", "")).strip()
        except ValueError:
            raise VoiceUnavailable("Speech recognition sent an unreadable reply.") from None


# ---------------------------------------------------------------------------
# In-process decoding: phone AAC/m4a -> 16 kHz mono float32 (ADR-005; optional)
# ---------------------------------------------------------------------------


class FFmpegDecoder:
    """Pipe the upload through the FFmpeg binary bundled in imageio-ffmpeg.

    The upload is passed on stdin and never written to disk (NFR-PRIV-01).
    """

    name = "ffmpeg (imageio-ffmpeg)"

    def __init__(self):
        try:
            import imageio_ffmpeg
        except ImportError as exc:
            raise VoiceUnavailable("imageio-ffmpeg is not installed") from exc
        self.exe = imageio_ffmpeg.get_ffmpeg_exe()

    def decode(self, data: bytes):
        import numpy as np

        try:
            result = subprocess.run(
                [self.exe, "-loglevel", "error", "-i", "pipe:0", "-f", "f32le", "-ac", "1",
                 "-ar", str(SAMPLE_RATE), "pipe:1"],
                input=data,
                capture_output=True,
                timeout=30,
                check=False,
            )  # fmt: skip
        except subprocess.TimeoutExpired as exc:
            raise AudioError("Decoding took too long.") from exc
        if result.returncode != 0 or not result.stdout:
            raise AudioError("The recording could not be read.")
        return np.frombuffer(result.stdout, dtype=np.float32)


class WavDecoder:
    """Browser WAV (16-bit PCM) -> 16 kHz mono float32, in pure Python (ADR-031).

    The web app records 16 kHz mono WAV itself (ADR-022), so the hosted server needs no audio
    service: stereo is mixed down and another rate is resampled linearly. The upload is read in
    memory and never written to disk (NFR-PRIV-01). Other formats (a phone's m4a) are refused.
    """

    name = "wav (python stdlib)"

    def decode(self, data: bytes):
        try:
            with wave.open(io.BytesIO(data)) as w:
                channels, width, rate = w.getnchannels(), w.getsampwidth(), w.getframerate()
                raw = w.readframes(w.getnframes())
        except (wave.Error, EOFError) as exc:
            raise AudioError("The recording could not be read (WAV expected).") from exc
        if width != 2 or channels < 1 or rate < 1:
            raise AudioError("The recording could not be read (16-bit PCM WAV expected).")
        pcm = array("h")
        pcm.frombytes(raw[: len(raw) // 2 * 2])
        if sys.byteorder != "little":
            pcm.byteswap()
        if channels > 1:
            mono = [sum(pcm[i : i + channels]) / channels for i in range(0, len(pcm), channels)]
        else:
            mono = pcm
        if not len(mono):
            raise AudioError("The recording is empty.")
        if rate == SAMPLE_RATE:
            return array("f", (v / 32768.0 for v in mono))
        step = rate / SAMPLE_RATE
        count = int(len(mono) / step)
        last = len(mono) - 1
        out = array("f", bytes(4 * count))
        for i in range(count):
            pos = i * step
            j = int(pos)
            frac = pos - j
            nxt = mono[j + 1] if j < last else mono[j]
            out[i] = (mono[j] + (nxt - mono[j]) * frac) / 32768.0
        return out


class FakeDecoder:
    """Test stand-in: any non-empty upload decodes to ``seconds`` of silence."""

    name = "fake-decoder"
    seconds = 2.0

    def decode(self, data: bytes):
        if not data:
            raise AudioError("The recording could not be read.")
        return [0.0] * int(self.seconds * SAMPLE_RATE)


# ---------------------------------------------------------------------------
# Speech recognition: Whisper base via Transformers (ADR-003)
# ---------------------------------------------------------------------------


class WhisperASR:
    def __init__(self, model_id: str | None = None):
        self.model_id = model_id or settings.WHISPER_MODEL
        self.name = f"transformers:{self.model_id}"
        self._lock = threading.Lock()
        try:
            import torch
            from transformers import WhisperForConditionalGeneration, WhisperProcessor
        except ImportError as exc:
            raise VoiceUnavailable("torch/transformers are not installed") from exc
        torch.set_num_threads(settings.VOICE_TORCH_THREADS)
        self._torch = torch
        self.processor = WhisperProcessor.from_pretrained(self.model_id)
        self.model = WhisperForConditionalGeneration.from_pretrained(self.model_id).eval()

    def transcribe(self, samples, language: str = "ja") -> str:
        import numpy as np

        audio = np.asarray(samples, dtype=np.float32)
        with self._lock, self._torch.inference_mode():
            features = self.processor(audio, sampling_rate=SAMPLE_RATE, return_tensors="pt")
            ids = self.model.generate(
                features.input_features, language=language, task="transcribe", max_new_tokens=96
            )
        return self.processor.batch_decode(ids, skip_special_tokens=True)[0].strip()


class FakeASR:
    """Test stand-in returning ``text`` (or the next item of ``texts``)."""

    name = "fake-asr"
    text = "こんにちは。"

    def __init__(self):
        self.texts: list[str] = []
        self.languages: list[str] = []  # the language of each call, for tests

    def transcribe(self, samples, language: str = "ja") -> str:
        self.languages.append(language)
        return self.texts.pop(0) if self.texts else self.text


# ---------------------------------------------------------------------------
# Speech synthesis: Piper (ADR-003)
# ---------------------------------------------------------------------------


class PiperTTS:
    def __init__(self, voice: str | None = None):
        voice = voice or settings.PIPER_VOICE
        self.name = f"piper:{voice.rsplit('/', 1)[-1]}"
        self._lock = threading.Lock()
        try:
            from huggingface_hub import hf_hub_download
            from piper import PiperVoice
        except ImportError as exc:
            raise VoiceUnavailable("piper-tts is not installed") from exc
        # The config must be downloaded before the model is loaded.
        hf_hub_download(settings.PIPER_REPO, f"{voice}.onnx.json")
        self.voice = PiperVoice.load(hf_hub_download(settings.PIPER_REPO, f"{voice}.onnx"))

    def synthesize(self, text: str) -> bytes:
        import numpy as np

        with self._lock:
            chunks = [c.audio_float_array for c in self.voice.synthesize(text)]
        audio = np.concatenate(chunks) if chunks else np.zeros(1, dtype=np.float32)
        return pcm16_wav(audio, self.voice.config.sample_rate)


class FakeTTS:
    name = "fake-tts"

    def synthesize(self, text: str) -> bytes:
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as f:  # 0.1 s of silence, no numpy needed
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(SAMPLE_RATE)
            f.writeframes(b"\x00\x00" * (SAMPLE_RATE // 10))
        return buffer.getvalue()


@cache
def decoder():
    return import_string(settings.VOICE_DECODER)()


@cache
def asr():
    return import_string(settings.VOICE_ASR)()


@cache
def tts():
    return import_string(settings.VOICE_TTS)()


def reset_engines() -> None:
    for factory in (decoder, asr, tts):
        factory.cache_clear()


def decode_upload(data: bytes) -> Timed:
    if len(data) > settings.VOICE_MAX_UPLOAD_BYTES:
        raise AudioError("The recording is too large.")
    timed = _timed(decoder().decode, data)
    seconds = len(timed.value) / SAMPLE_RATE
    if seconds < settings.VOICE_MIN_SECONDS:
        raise AudioError("The recording is too short.")
    if seconds > settings.VOICE_MAX_SECONDS:
        raise AudioError(f"Please keep recordings under {settings.VOICE_MAX_SECONDS} seconds.")
    return timed


def asr_language(level: str) -> str:
    """The Whisper language for a level's pack, if the ASR service offers it; else Japanese.

    The engine accepts the languages in VOICE_ASR_LANGUAGES (laptop: ja, zh, L-27; the hosted
    demo's Groq Whisper adds ko and en); other packs keep the earlier Japanese behaviour.
    """
    from core import languages

    return asr_language_of(languages.language_of_level(level))


def asr_language_of(code: str) -> str:
    """The Whisper language for a language code (e.g. a conversation's), as asr_language."""
    from core import languages

    try:
        language = languages.get(code or languages.DEFAULT).asr_language
    except KeyError:
        return "ja"
    return language if language in settings.VOICE_ASR_LANGUAGES else "ja"


def transcribe(samples, language: str = "ja") -> Timed:
    return _timed(asr().transcribe, samples, language)


def synthesize(text: str) -> Timed:
    return _timed(tts().synthesize, text)

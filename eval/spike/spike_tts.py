"""Text-to-speech latency on CPU: Coqui XTTS-v2 vs Piper (ja_JP voice).

Each engine synthesises the same short tutor replies; we time synthesis
(warm-up + median of 5) and compute the real-time factor (RTF = synthesis
time / audio duration; below 1.0 means faster than real time).
XTTS-v2 weights are under the Coqui Public Model License (non-commercial);
the developer accepted it for this spike (COQUI_TOS_AGREED=1).
Output: eval/results/spike_tts.csv; audio samples in eval/results/raw/ (ignored).
"""

import os
import time
import wave

import numpy as np

from common import RAW, hardware, rss_mb, timed, write_csv

TEXTS = {
    "short": "いいですね。何の映画を見ましたか。",
    "long": "日本の食べ物はおいしいですね。わたしはすしとラーメンが好きです。",
}
PIPER_REPO = "rhasspy/piper-voices"
PIPER_VOICE = "ja/ja_JP/hi_fi_captain/medium/ja_JP-hi_fi_captain-medium"


def save_wav(path, audio: np.ndarray, rate: int):
    pcm = np.clip(audio, -1.0, 1.0)
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes((pcm * 32767).astype("<i2").tobytes())


def xtts_engine():
    os.environ.setdefault("COQUI_TOS_AGREED", "1")
    from TTS.api import TTS

    tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to("cpu")
    rate = tts.synthesizer.output_sample_rate

    def speak(text: str) -> np.ndarray:
        return np.asarray(
            tts.tts(text=text, speaker="Ana Florence", language="ja"), dtype=np.float32
        )

    return speak, rate


def piper_engine():
    from huggingface_hub import hf_hub_download
    from piper import PiperVoice

    model = hf_hub_download(PIPER_REPO, f"{PIPER_VOICE}.onnx")
    hf_hub_download(PIPER_REPO, f"{PIPER_VOICE}.onnx.json")
    voice = PiperVoice.load(model)

    def speak(text: str) -> np.ndarray:
        chunks = [c.audio_float_array for c in voice.synthesize(text)]
        return np.concatenate(chunks).astype(np.float32)

    return speak, voice.config.sample_rate


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    rows = []
    for name, factory in [
        ("piper ja_JP-hi_fi_captain-medium", piper_engine),
        ("xtts_v2", xtts_engine),
    ]:
        t0 = time.perf_counter()
        try:
            speak, rate = factory()
        except Exception as exc:  # record the failure as a result, don't hide it
            print(f"{name}: FAILED to load: {exc!r}")
            rows.append({"engine": name, "text": "-", "error": repr(exc)[:200]})
            continue
        cold_ms = round((time.perf_counter() - t0) * 1000, 1)
        for label, text in TEXTS.items():
            try:
                median_ms, samples, audio = timed(speak, text)
            except Exception as exc:
                print(f"{name}/{label}: FAILED: {exc!r}")
                rows.append({"engine": name, "text": label, "error": repr(exc)[:200]})
                continue
            duration_s = len(audio) / rate
            save_wav(RAW / f"tts_{name.split()[0]}_{label}.wav", audio, rate)
            row = {
                "engine": name,
                "text": label,
                "chars": len(text),
                "cold_start_ms": cold_ms,
                "median_ms": median_ms,
                "max_ms": max(samples),
                "audio_s": round(duration_s, 2),
                "rtf": round(median_ms / 1000 / duration_s, 3),
                "process_rss_mb": rss_mb(),
                "error": "",
                **hardware(),
            }
            print(row)
            rows.append(row)
    keys = list(max(rows, key=len))
    write_csv("spike_tts.csv", [{k: r.get(k, "") for k in keys} for r in rows])


if __name__ == "__main__":
    main()

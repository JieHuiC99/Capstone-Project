"""Can the laptop decode the phone's recordings, and do all three models fit in RAM? (ADR-005)

expo-audio on Android records AAC (MPEG-4), AMR or WebM only, and Smart App
Control blocks PyAV/torchcodec. This spike checks the bundled FFmpeg binary
from the ``imageio-ffmpeg`` wheel:

1. encode the synthetic reference clips to AAC/m4a the way expo-audio's
   HIGH_QUALITY preset does (44.1 kHz, 128 kbps, mono);
2. decode them back to 16 kHz float PCM (Whisper's input) and time it;
3. transcribe WAV and m4a versions with Whisper base and compare kana CER;
4. record memory with Whisper base + Piper (this process) + Qwen2.5-1.5B (Ollama).

Run from eval/spike with the spike venv, Ollama running:
  python spike_audio.py
Output: eval/results/spike_audio.csv
"""

import subprocess
import time

import imageio_ffmpeg
import numpy as np
import psutil
import requests
import soundfile as sf
import torch
from scipy.signal import resample_poly

from common import RAW, REFERENCES, hardware, write_csv
from kana import kana_cer

FF = imageio_ffmpeg.get_ffmpeg_exe()
SRC = RAW / "synthetic"
M4A = RAW / "synthetic_m4a"
PIPER_REPO = "rhasspy/piper-voices"
PIPER_VOICE = "ja/ja_JP/hi_fi_captain/medium/ja_JP-hi_fi_captain-medium"


def system_used_gb() -> float:
    return round(psutil.virtual_memory().used / 2**30, 2)


def encode_m4a(wav, m4a):
    subprocess.run(
        [FF, "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", "44100",
         "-c:a", "aac", "-b:a", "128k", str(m4a)],
        check=True,
    )  # fmt: skip


def decode_16k(path) -> np.ndarray:
    pcm = subprocess.run(
        [FF, "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", "16000",
         "pipe:1"],
        check=True,
        capture_output=True,
    ).stdout  # fmt: skip
    return np.frombuffer(pcm, dtype=np.float32)


def load_wav_16k(path) -> np.ndarray:
    audio, rate = sf.read(path, dtype="float32")
    return resample_poly(audio, 16000, rate).astype(np.float32) if rate != 16000 else audio


def main():
    from huggingface_hub import hf_hub_download
    from piper import PiperVoice
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    M4A.mkdir(parents=True, exist_ok=True)
    meta = {**hardware(), "ffmpeg": FF.rsplit("ffmpeg-", 1)[-1]}
    mem = {"system_total_gb": round(psutil.virtual_memory().total / 2**30, 2)}
    mem["system_used_start_gb"] = system_used_gb()

    processor = WhisperProcessor.from_pretrained("openai/whisper-base")
    model = WhisperForConditionalGeneration.from_pretrained("openai/whisper-base").eval()

    def transcribe(audio):
        feats = processor(audio, sampling_rate=16000, return_tensors="pt")
        with torch.inference_mode():
            ids = model.generate(
                feats.input_features, language="ja", task="transcribe", max_new_tokens=64
            )
        return processor.batch_decode(ids, skip_special_tokens=True)[0].strip()

    transcribe(np.zeros(16000, dtype=np.float32))  # warm-up
    hf_hub_download(PIPER_REPO, f"{PIPER_VOICE}.onnx.json")
    voice = PiperVoice.load(hf_hub_download(PIPER_REPO, f"{PIPER_VOICE}.onnx"))
    list(voice.synthesize("こんにちは。"))
    mem["backend_rss_whisper_piper_mb"] = round(psutil.Process().memory_info().rss / 2**20)
    requests.post(
        "http://127.0.0.1:11434/api/chat",
        json={
            "model": "qwen2.5:1.5b",
            "stream": False,
            "keep_alive": "10m",
            "messages": [{"role": "user", "content": "こんにちは"}],
            "options": {"num_predict": 16},
        },
        timeout=300,
    ).raise_for_status()
    mem["system_used_all_models_gb"] = system_used_gb()

    rows = []
    for clip_id, reference in REFERENCES.items():
        wav, m4a = SRC / f"{clip_id}.wav", M4A / f"{clip_id}.m4a"
        encode_m4a(wav, m4a)
        start = time.perf_counter()
        audio = decode_16k(m4a)
        decode_ms = round((time.perf_counter() - start) * 1000, 1)
        start = time.perf_counter()
        m4a_text = transcribe(audio)
        asr_ms = round((time.perf_counter() - start) * 1000, 1)
        wav_text = transcribe(load_wav_16k(wav))
        rows.append(
            {
                "clip": clip_id,
                "m4a_kb": m4a.stat().st_size // 1024,
                "duration_s": round(len(audio) / 16000, 2),
                "decode_ms": decode_ms,
                "asr_ms_m4a": asr_ms,
                "kana_cer_wav": round(kana_cer(reference, wav_text), 3),
                "kana_cer_m4a": round(kana_cer(reference, m4a_text), 3),
                **mem,
                **meta,
            }
        )
        print(rows[-1]["clip"], rows[-1]["decode_ms"], rows[-1]["kana_cer_wav"],
              rows[-1]["kana_cer_m4a"])  # fmt: skip
    print(mem)
    print("wrote", write_csv("spike_audio.csv", rows))


if __name__ == "__main__":
    main()

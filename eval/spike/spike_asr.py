"""Whisper ASR latency and CER on CPU via HF Transformers (PyTorch).

faster-whisper (CTranslate2) is blocked on the development laptop by Windows
Smart App Control, so OpenAI's Whisper weights are run through Transformers.
Input: the developer's own recordings eval/audio/s1..s5.(wav|mp3|flac)
(learner speech; git-ignored). Reports median latency (warm-up + 5 runs),
raw CER and kana-normalised CER per clip, per model size.
Outputs: eval/results/spike_asr.csv (per clip) and spike_asr_summary.csv.
"""

import statistics
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from scipy.signal import resample_poly

from common import AUDIO, RAW, REFERENCES, hardware, rss_mb, timed, write_csv
from kana import cer, kana_cer

MODELS = ["openai/whisper-tiny", "openai/whisper-base", "openai/whisper-small"]
TARGET_RATE = 16_000
# `--synthetic` times ASR on Piper-generated clips (make_synthetic_clips.py)
# when learner recordings are not available yet. Results are labelled as such.
SYNTHETIC = "--synthetic" in sys.argv
AUDIO_DIR: Path = RAW / "synthetic" if SYNTHETIC else AUDIO
SOURCE = "synthetic (Piper TTS)" if SYNTHETIC else "developer recording (learner)"
SUFFIX = "_synthetic" if SYNTHETIC else ""


def load_clip(clip_id: str) -> tuple[np.ndarray, float]:
    for ext in ("wav", "flac", "mp3", "ogg"):
        path = AUDIO_DIR / f"{clip_id}.{ext}"
        if path.exists():
            audio, rate = sf.read(path, dtype="float32", always_2d=True)
            audio = audio.mean(axis=1)  # mono
            if rate != TARGET_RATE:
                audio = resample_poly(audio, TARGET_RATE, rate).astype(np.float32)
            return audio, len(audio) / TARGET_RATE
    raise FileNotFoundError(f"{clip_id}: no .wav/.flac/.mp3/.ogg in {AUDIO_DIR}")


def main():
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    clips = {cid: load_clip(cid) for cid in REFERENCES}
    rows, summary = [], []
    for model_id in MODELS:
        t0 = time.perf_counter()
        processor = WhisperProcessor.from_pretrained(model_id)
        model = WhisperForConditionalGeneration.from_pretrained(model_id).eval()
        cold_ms = round((time.perf_counter() - t0) * 1000, 1)

        def transcribe(audio: np.ndarray) -> str:
            features = processor(audio, sampling_rate=TARGET_RATE, return_tensors="pt")
            with torch.inference_mode():
                ids = model.generate(
                    features.input_features, language="ja", task="transcribe", max_new_tokens=64
                )
            return processor.batch_decode(ids, skip_special_tokens=True)[0].strip()

        latencies, kana_cers = [], []
        for clip_id, (audio, seconds) in clips.items():
            median_ms, _, text = timed(transcribe, audio)
            ref = REFERENCES[clip_id]
            row = {
                "model": model_id,
                "audio_source": SOURCE,
                "clip": clip_id,
                "audio_s": round(seconds, 2),
                "median_ms": median_ms,
                "rtf": round(median_ms / 1000 / seconds, 3),
                "reference": ref,
                "transcript": text,
                "cer_raw": cer(ref, text),
                "cer_kana": kana_cer(ref, text),
            }
            print(row)
            rows.append(row)
            latencies.append(median_ms)
            kana_cers.append(row["cer_kana"])
        summary.append(
            {
                "model": model_id,
                "runtime": "transformers (PyTorch fp32)",
                "audio_source": SOURCE,
                "cold_start_ms": cold_ms,
                "median_ms_across_clips": round(statistics.median(latencies), 1),
                "max_ms": max(latencies),
                "mean_cer_kana": round(statistics.mean(kana_cers), 4),
                "clips": len(clips),
                "process_rss_mb": rss_mb(),
                **hardware(),
            }
        )
    write_csv(f"spike_asr{SUFFIX}.csv", rows)
    write_csv(f"spike_asr_summary{SUFFIX}.csv", summary)


if __name__ == "__main__":
    main()

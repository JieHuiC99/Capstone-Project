"""Speech-recognition accuracy on real recordings (NFR-ACC-01).

Runs each recording through exactly the app's path: the engines set in settings
(default: the local ASR service, services/asr, ADR-008: FAAD2 + Whisper base in
WebAssembly; see backend/voice/engines.py). It scores with the same
kana-normalised CER the learner sees (backend/voice/kana.py).

Recordings: eval/audio/p01.<ext> ... p20.<ext> (git-ignored; m4a, wav, mp3 or
flac). pNN is the NN-th sentence in backend/voice/data/practice_sentences.json;
p01-p05 are also the reference sentences s1-s5. Optional speaker groups:
eval/audio/<group>/pNN.<ext>, e.g. eval/audio/developer/, eval/audio/N5/
(reported separately, as NFR-ACC-01 asks for CER by proficiency).

Usage (start the ASR service first: node services/asr/server.mjs):
  python eval/asr_cer.py
Outputs:
  eval/results/asr_cer.csv          aggregate per group and overall (committed)
  eval/results/raw/asr_cer_items.csv per recording, incl. transcripts (git-ignored)
"""

import csv
import datetime as dt
import json
import os
import platform
import statistics
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
AUDIO = REPO / "eval" / "audio"
RESULTS = REPO / "eval" / "results"
sys.path.insert(0, str(REPO / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("DJANGO_SECRET_KEY", "eval-only")

import django  # noqa: E402

django.setup()

from django.conf import settings  # noqa: E402

from voice import engines, kana  # noqa: E402

EXTENSIONS = (".m4a", ".wav", ".mp3", ".flac", ".aac", ".3gp")
SENTENCES = json.loads(
    (REPO / "backend" / "voice" / "data" / "practice_sentences.json").read_text(encoding="utf-8")
)["sentences"]


def recordings():
    for path in sorted(AUDIO.rglob("p[0-9][0-9].*")):
        if path.suffix.lower() not in EXTENSIONS:
            continue
        index = int(path.stem[1:]) - 1
        if not 0 <= index < len(SENTENCES):
            continue
        group = path.parent.name if path.parent != AUDIO else "default"
        yield group, path, SENTENCES[index]["text"]


def ci95(values):
    if len(values) < 2:
        return 0.0
    return 1.96 * statistics.stdev(values) / len(values) ** 0.5


def main():
    found = list(recordings())
    if not found:
        sys.exit(f"No recordings found. Put p01..p20 audio files in {AUDIO}")
    items = []
    for group, path, reference in found:
        decoded = engines.decode_upload(path.read_bytes())
        heard = engines.transcribe(decoded.value)
        items.append(
            {
                "group": group,
                "file": str(path.relative_to(AUDIO)),
                "reference": reference,
                "transcript": heard.value,
                "kana_cer": round(kana.kana_cer(reference, heard.value), 4),
                "raw_cer": round(kana.raw_cer(reference, heard.value), 4),
                "seconds": round(len(decoded.value) / engines.SAMPLE_RATE, 2),
                "asr_ms": heard.ms,
            }
        )
        print(f"{items[-1]['file']:24} kana CER {items[-1]['kana_cer']:.3f}  {heard.value}")

    meta = {
        "asr_model": engines.asr().name,
        "decoder": getattr(engines.decoder(), "name", settings.VOICE_DECODER),
        "cpu": platform.processor() or platform.machine(),
        "date": dt.date.today().isoformat(),
    }
    rows = []
    for group in sorted({i["group"] for i in items}) + ["ALL"]:
        subset = [i for i in items if group in ("ALL", i["group"])]
        kana_values = [i["kana_cer"] for i in subset]
        raw_values = [i["raw_cer"] for i in subset]
        rows.append(
            {
                "group": group,
                "n": len(subset),
                "kana_cer_mean": round(statistics.mean(kana_values), 4),
                "kana_cer_ci95": round(ci95(kana_values), 4),
                "kana_cer_median": round(statistics.median(kana_values), 4),
                "raw_cer_mean": round(statistics.mean(raw_values), 4),
                "asr_ms_median": statistics.median(i["asr_ms"] for i in subset),
                **meta,
            }
        )

    (RESULTS / "raw").mkdir(parents=True, exist_ok=True)
    for path, data in [(RESULTS / "raw" / "asr_cer_items.csv", items), (RESULTS / "asr_cer.csv", rows)]:
        with path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(data[0]))
            writer.writeheader()
            writer.writerows(data)
    for row in rows:
        print(f"{row['group']:10} n={row['n']:3} kana CER {row['kana_cer_mean']:.3f} "
              f"± {row['kana_cer_ci95']:.3f} (raw {row['raw_cer_mean']:.3f})")  # fmt: skip
    print("Wrote eval/results/asr_cer.csv")


if __name__ == "__main__":
    main()

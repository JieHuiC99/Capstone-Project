"""Mandarin speech-recognition smoke test through the app's own path (Workstream D, Phase 1).

Checks that the speech service really transcribes Mandarin when asked for ``language=zh``
(FR-WORLD-02 needs it for the Chinese town) and scores each clip with the same toneless-pinyin
error rate the learner sees (``core.languages.zh.feedback``). Each clip is also run with
``language=ja`` to show what a spoken Mandarin turn gets today if the language is not passed
(L-27: spoken chat still uses Japanese).

Recordings: eval/audio/zh/zNN.<ext> (git-ignored; m4a, wav, mp3 or flac). zNN is the NN-th
sentence in backend/content/zh/sentences.json (z01 = 你好！我叫小明。).

Usage (start the ASR service first: node services/asr/server.mjs):
  python eval/asr_zh_smoke.py
Outputs:
  eval/results/asr_zh_smoke.csv            aggregate (committed)
  eval/results/raw/asr_zh_smoke_items.csv  per clip, incl. transcripts (git-ignored)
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
AUDIO = REPO / "eval" / "audio" / "zh"
RESULTS = REPO / "eval" / "results"
sys.path.insert(0, str(REPO / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("DJANGO_SECRET_KEY", "eval-only")

import django  # noqa: E402

django.setup()

from core import languages  # noqa: E402
from voice import engines  # noqa: E402

EXTENSIONS = (".m4a", ".wav", ".mp3", ".flac", ".aac", ".3gp")
SENTENCES = json.loads(
    (REPO / "backend" / "content" / "zh" / "sentences.json").read_text(encoding="utf-8")
)["sentences"]


def recordings():
    for path in sorted(AUDIO.glob("z[0-9][0-9].*")):
        index = int(path.stem[1:]) - 1
        if path.suffix.lower() in EXTENSIONS and 0 <= index < len(SENTENCES):
            yield path, SENTENCES[index]["text"]


def main():
    found = list(recordings())
    if not found:
        sys.exit(f"No recordings found. Put z01.. audio files in {AUDIO}")
    zh = languages.get("zh")
    items = []
    for path, reference in found:
        decoded = engines.decode_upload(path.read_bytes())
        row = {"file": path.name, "reference": reference}
        for language in ("zh", "ja"):
            heard = engines.transcribe(decoded.value, language)
            result = zh.feedback(reference, heard.value)
            row[f"{language}_text"] = heard.value
            row[f"{language}_pinyin_er"] = round(result.cer, 4)
            row[f"{language}_ms"] = heard.ms
        items.append(row)
        print(f"{path.name}: zh {row['zh_pinyin_er']:.3f} {row['zh_text']}  |  "
              f"ja {row['ja_pinyin_er']:.3f} {row['ja_text']}")  # fmt: skip

    summary = {
        "n": len(items),
        "zh_pinyin_er_mean": round(statistics.mean(i["zh_pinyin_er"] for i in items), 4),
        "ja_pinyin_er_mean": round(statistics.mean(i["ja_pinyin_er"] for i in items), 4),
        "zh_ms_median": statistics.median(i["zh_ms"] for i in items),
        "asr_model": engines.asr().name,
        "cpu": platform.processor() or platform.machine(),
        "date": dt.date.today().isoformat(),
    }
    (RESULTS / "raw").mkdir(parents=True, exist_ok=True)
    targets = [(RESULTS / "raw" / "asr_zh_smoke_items.csv", items),
               (RESULTS / "asr_zh_smoke.csv", [summary])]  # fmt: skip
    for out, data in targets:
        with out.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(data[0]))
            writer.writeheader()
            writer.writerows(data)
    print(summary)
    print("Wrote eval/results/asr_zh_smoke.csv")


if __name__ == "__main__":
    main()

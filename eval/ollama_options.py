"""Chat latency and reply check for one Ollama configuration (Workstream R, NFR-RES-01).

Sends N chat turns with the real chat system prompt (N5) and 10 history messages, like a turn
in the app, and appends one aggregate row to eval/results/ollama_options.csv: latency p50/p90,
prompt tokens, and the share of replies that pass the Japanese language filter (L-14). Runner
RAM is measured separately by scripts/ram-report.ps1 or the wrapper that starts the server.

No participant data: the prompts are fixed, written by the developer.

Usage (from backend/, signed venv):
    python ../eval/ollama_options.py --url http://127.0.0.1:11435 --label ctx2048_q8 \
        --num-ctx 2048 --runner-mb 1100 -n 10
"""

import argparse
import csv
import os
import statistics
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.test_settings")
import django  # noqa: E402

django.setup()
from core import languages  # noqa: E402
from dialogue.prompts import chat_system_prompt  # noqa: E402

HISTORY = [
    ("user", "こんにちは。"),
    ("assistant", "こんにちは!今日は何をしましたか?"),
    ("user", "学校に行きました。"),
    ("assistant", "いいですね。学校で何を勉強しましたか?"),
    ("user", "日本語を勉強しました。"),
    ("assistant", "すごいですね。日本語は好きですか?"),
    ("user", "はい、好きです。"),
    ("assistant", "よかったです。毎日勉強しますか?"),
    ("user", "はい、毎日少し勉強します。"),
    ("assistant", "えらいですね。週末は何をしますか?"),
]
TURNS = [
    "週末は友だちと映画を見ます。",
    "私は毎日学校に行きます。",
    "きのう、すしを食べました。",
    "コーヒーが好きです。あなたは?",
    "あした、雨がふりますか。",
    "わたしの家はえきの近くです。",
    "日本語はむずかしいですが、おもしろいです。",
    "あさ七時におきます。",
    "スーパーでりんごを買いました。",
    "らいねん、日本に行きたいです。",
]


def pct(values, q):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(q * (len(ordered) - 1)))]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:11434")
    ap.add_argument("--model", default="qwen2.5:1.5b")
    ap.add_argument("--label", required=True)
    ap.add_argument("--num-ctx", type=int, default=0, help="0 = Ollama's default")
    ap.add_argument("--runner-mb", type=int, default=0, help="runner private MB, from the wrapper")
    ap.add_argument("-n", type=int, default=10)
    ap.add_argument("--out", default=str(ROOT / "eval" / "results" / "ollama_options.csv"))
    args = ap.parse_args()

    pack = languages.get("ja")
    system = chat_system_prompt("N5")
    latencies, prompt_tokens, passed = [], [], 0
    for i in range(args.n):
        messages = [{"role": "system", "content": system}]
        messages += [{"role": r, "content": c} for r, c in HISTORY]
        messages.append({"role": "user", "content": TURNS[i % len(TURNS)]})
        options = {"num_predict": 64, "temperature": 0.7, "seed": i}
        if args.num_ctx:
            options["num_ctx"] = args.num_ctx
        payload = {
            "model": args.model,
            "messages": messages,
            "stream": False,
            "keep_alive": "30m",
            "options": options,
        }
        started = time.perf_counter()
        response = requests.post(f"{args.url}/api/chat", json=payload, timeout=300)
        response.raise_for_status()
        latency = round((time.perf_counter() - started) * 1000)
        body = response.json()
        if i > 0:  # the first turn includes the model load; report warm turns only
            latencies.append(latency)
        prompt_tokens.append(body.get("prompt_eval_count") or 0)
        if pack.reply_problem(body["message"]["content"].strip()) is None:
            passed += 1
        print(f"{i}: {latency} ms")

    row = {
        "timestamp_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "label": args.label,
        "model": args.model,
        "num_ctx": args.num_ctx or "default",
        "n_warm": len(latencies),
        "latency_p50_ms": round(statistics.median(latencies)),
        "latency_p90_ms": pct(latencies, 0.9),
        "prompt_tokens_max": max(prompt_tokens),
        "language_filter_pass": f"{passed}/{args.n}",
        "runner_private_mb": args.runner_mb or "",
    }
    out = Path(args.out)
    new = not out.exists()
    with out.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(row))
        if new:
            writer.writeheader()
        writer.writerow(row)
    print(row)


if __name__ == "__main__":
    main()

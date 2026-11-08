"""Voice round-trip latency per stage (NFR-PERF-01, NFR-PERF-02).

Reads the voice attempts the app recorded (table voice_attempts) from the
database configured in backend/.env, so run it after the phone sessions.
Only timings and device model names are read; no transcripts or audio.

Stages (ms):
  decode, asr, dialogue (grammar check + reply), tts, server (all server work),
  client_total (phone: end of recording -> reply starts playing),
  network_est = client_total - server (upload + download + phone overhead).

Usage (backend venv):
  python eval/voice_latency.py [--kind conversation|practice] [--since YYYY-MM-DD]
Output: eval/results/voice_latency_<kind>.csv (aggregate p50/p90 per stage and device)
"""

import argparse
import csv
import datetime as dt
import os
import statistics
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
RESULTS = REPO / "eval" / "results"
sys.path.insert(0, str(REPO / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from voice.models import VoiceAttempt  # noqa: E402

STAGES = ["decode_ms", "asr_ms", "dialogue_ms", "tts_ms", "server_ms", "client_total_ms"]
BUDGET_MS = 5000  # NFR-PERF-01: p50 <= 5 s
MIN_N = 30


def percentile(values, q):
    ordered = sorted(values)
    if not ordered:
        return None
    position = (len(ordered) - 1) * q
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return round(ordered[low] + (ordered[high] - ordered[low]) * (position - low))


def summarise(attempts, device):
    rows = []
    for stage in [*STAGES, "network_est_ms"]:
        if stage == "network_est_ms":
            values = [
                a.client_total_ms - a.server_ms
                for a in attempts
                if a.client_total_ms is not None and a.server_ms is not None
            ]
        else:
            values = [getattr(a, stage) for a in attempts if getattr(a, stage) is not None]
        rows.append(
            {
                "device": device,
                "stage": stage.removesuffix("_ms"),
                "n": len(values),
                "p50_ms": percentile(values, 0.5),
                "p90_ms": percentile(values, 0.9),
                "mean_ms": round(statistics.mean(values)) if values else None,
                "max_ms": max(values) if values else None,
            }
        )
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--kind", default="conversation", choices=["conversation", "practice"])
    parser.add_argument("--since", help="only attempts on or after this date (YYYY-MM-DD)")
    args = parser.parse_args()

    attempts = VoiceAttempt.objects.filter(kind=args.kind)
    if args.since:
        attempts = attempts.filter(created_at__date__gte=dt.date.fromisoformat(args.since))
    attempts = list(attempts)
    if not attempts:
        sys.exit("No voice attempts recorded yet.")

    rows = summarise(attempts, "ALL")
    by_device = {}
    for attempt in attempts:
        by_device.setdefault(attempt.device.get("model", "unknown"), []).append(attempt)
    for device, group in sorted(by_device.items()):
        rows += summarise(group, device)
    for row in rows:
        row["kind"] = args.kind
        row["date"] = dt.date.today().isoformat()

    RESULTS.mkdir(parents=True, exist_ok=True)
    path = RESULTS / f"voice_latency_{args.kind}.csv"
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    for row in (r for r in rows if r["device"] == "ALL"):
        print(f"{row['stage']:12} n={row['n']:3}  p50 {row['p50_ms']}  p90 {row['p90_ms']}")
    total = next(r for r in rows if r["device"] == "ALL" and r["stage"] == "client_total")
    if total["n"] < MIN_N:
        print(f"Note: n={total['n']} phone measurements; NFR-PERF-01 needs at least {MIN_N}.")
    elif total["p50_ms"] is not None:
        verdict = "meets" if total["p50_ms"] <= BUDGET_MS else "does NOT meet"
        print(f"p50 end-to-end {total['p50_ms']} ms {verdict} the 5 s budget.")
    print(f"Wrote {path.relative_to(REPO)}")


if __name__ == "__main__":
    main()

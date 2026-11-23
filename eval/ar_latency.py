"""Camera-AR detection latency per stage (NFR-PERF-04, ADR-016).

Reads the frame timings the app recorded (table ar_frames) from the database configured in
backend/.env, so run it after an AR session on the phone. Only numbers, the detector name and
the device model are read: no picture data exists anywhere (NFR-PRIV-02).

Stages (ms):
  decode (JPEG decode on the laptop), infer (detector), server (all server work for a frame),
  client_total (phone: snapshot taken -> tags handed to the screen),
  upload_est = client_total - server (upload, download and phone overhead).

Run the laptop on mains power: on battery it detects several times more slowly (ADR-016).

Usage (backend venv):
  python eval/ar_latency.py [--since YYYY-MM-DD]
Output: eval/results/ar_latency.csv (aggregate p50/p90 per stage, overall and per device)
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

from ar.models import ArFrame  # noqa: E402

STAGES = ["decode_ms", "infer_ms", "server_ms", "client_total_ms"]
BUDGET_MS = 1000  # NFR-PERF-04 target: p50 total <= 1.0 s (DRAFT, fixed after the spike)
MIN_N = 30


def percentile(values, q):
    ordered = sorted(values)
    if not ordered:
        return None
    position = (len(ordered) - 1) * q
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return round(ordered[low] + (ordered[high] - ordered[low]) * (position - low))


def summarise(frames, device):
    rows = []
    for stage in [*STAGES, "upload_est_ms"]:
        if stage == "upload_est_ms":
            values = [
                f.client_total_ms - f.server_ms
                for f in frames
                if f.client_total_ms is not None and f.server_ms is not None
            ]
        else:
            values = [getattr(f, stage) for f in frames if getattr(f, stage) is not None]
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
    parser.add_argument("--since", help="only frames on or after this date (YYYY-MM-DD)")
    args = parser.parse_args()

    frames = ArFrame.objects.all()
    if args.since:
        frames = frames.filter(created_at__date__gte=dt.date.fromisoformat(args.since))
    frames = list(frames)
    if not frames:
        sys.exit("No AR frames recorded yet. Use Look & label on the phone first.")

    models = sorted({f.model for f in frames if f.model})
    rows = summarise(frames, "ALL")
    by_device = {}
    for frame in frames:
        by_device.setdefault(frame.device.get("model", "unknown"), []).append(frame)
    for device, group in sorted(by_device.items()):
        rows += summarise(group, device)
    for row in rows:
        row["detector"] = ";".join(models)
        row["date"] = dt.date.today().isoformat()

    RESULTS.mkdir(parents=True, exist_ok=True)
    path = RESULTS / "ar_latency.csv"
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    for row in (r for r in rows if r["device"] == "ALL"):
        print(f"{row['stage']:12} n={row['n']:3}  p50 {row['p50_ms']}  p90 {row['p90_ms']}")
    total = next(r for r in rows if r["device"] == "ALL" and r["stage"] == "client_total")
    if total["n"] < MIN_N:
        print(f"Note: n={total['n']} phone measurements; NFR-PERF-04 needs at least {MIN_N}.")
    elif total["p50_ms"] is not None:
        verdict = "meets" if total["p50_ms"] <= BUDGET_MS else "does NOT meet"
        print(f"p50 end-to-end {total['p50_ms']} ms {verdict} the 1.0 s target.")
    print(f"Wrote {path.relative_to(REPO)}")


if __name__ == "__main__":
    main()

"""Live-room delivery latency (NFR-PERF-05, ADR-020).

Reads what the app recorded in the database configured in backend/.env:
- measure-mode runs (table live_latency_runs): round trips ping -> partner's automatic echo,
  timed on one device's own clock, so one-way delay = round trip / 2 (clocks are not shared);
- push-to-talk turns (voice_attempts, kind "live"): client_total_ms = end of recording ->
  recognised text back on the speaker's phone. Delivery to the partner is estimated as
  client_total_ms + the one-way message p50 of the newest run.
Only timings, counts and device model names are read; no message text and no audio.

Usage (backend venv):
  python eval/live_latency.py [--run ID] [--since YYYY-MM-DD]
Output: eval/results/live_latency.csv (aggregate rows only)
"""

import argparse
import csv
import datetime as dt
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
RESULTS = REPO / "eval" / "results"
sys.path.insert(0, str(REPO / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from django.db import connection  # noqa: E402

from live.models import LiveLatencyRun  # noqa: E402
from voice.models import VoiceAttempt  # noqa: E402

TARGET_MS = 1000  # NFR-PERF-05: message delivery p50 <= 1 s
MIN_MESSAGES = 50
MIN_VOICE = 20


def percentile(values, q):
    """Linear interpolation between closest ranks (same as eval/voice_latency.py)."""
    ordered = sorted(values)
    if not ordered:
        return None
    position = (len(ordered) - 1) * q
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return round(ordered[low] + (ordered[high] - ordered[low]) * (position - low), 1)


def database_label() -> str:
    host = connection.settings_dict.get("HOST") or ""
    return "supabase" if "supabase" in host else connection.vendor


def row(measure, values, n_required, extra):
    p50 = percentile(values, 0.5)
    return {
        "measure": measure,
        "n": len(values),
        "n_required": n_required,
        "p50_ms": p50,
        "p90_ms": percentile(values, 0.9),
        "max_ms": round(max(values), 1) if values else None,
        "meets_1s_p50": None if p50 is None else p50 <= TARGET_MS,
        **extra,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", type=int, help="a measure-mode run id (default: the newest)")
    parser.add_argument("--since", help="push-to-talk turns on or after this date (YYYY-MM-DD)")
    args = parser.parse_args()

    runs = LiveLatencyRun.objects.order_by("-created_at")
    run = runs.filter(pk=args.run).first() if args.run else runs.first()
    common = {
        "database": database_label(),
        "measured_at_utc": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
    }
    rows = []
    oneway_p50 = None
    if run:
        rtts = [float(s) for s in run.samples_ms]
        oneway = [r / 2 for r in rtts]
        info = {
            "run": run.pk,
            "path": run.path,
            "device": run.device.get("model", ""),
            "sent": run.sent,
            "lost": run.lost,
        }
        rows.append(row("message_round_trip", rtts, MIN_MESSAGES, info))
        rows.append(row("message_one_way_est", oneway, MIN_MESSAGES, info))
        oneway_p50 = percentile(oneway, 0.5)
    else:
        print("No measure-mode run yet: open a room with ?measure=1 on the laptop page.")

    turns = VoiceAttempt.objects.filter(kind=VoiceAttempt.Kind.LIVE, client_total_ms__isnull=False)
    if args.since:
        turns = turns.filter(created_at__date__gte=dt.date.fromisoformat(args.since))
    turns = list(turns)
    devices = sorted({t.device.get("model", "") for t in turns if t.device})
    voice_info = {
        "run": run.pk if run else "",
        "path": "push-to-talk",
        "device": ";".join(devices),
        "sent": len(turns),
        "lost": "",
    }
    back = [float(t.client_total_ms) for t in turns]
    rows.append(row("voice_to_text_on_speaker", back, MIN_VOICE, voice_info))
    for stage in ("asr_ms", "server_ms"):
        values = [float(getattr(t, stage)) for t in turns if getattr(t, stage) is not None]
        rows.append(row(f"voice_{stage.removesuffix('_ms')}", values, MIN_VOICE, voice_info))
    if oneway_p50 is not None:
        rows.append(
            row(
                "voice_to_partner_est",
                [b + oneway_p50 for b in back],
                MIN_VOICE,
                voice_info,
            )
        )

    RESULTS.mkdir(parents=True, exist_ok=True)
    out = RESULTS / "live_latency.csv"
    fields = [
        *["measure", "n", "n_required", "p50_ms", "p90_ms", "max_ms", "meets_1s_p50"],
        *["run", "path", "device", "sent", "lost", "database", "measured_at_utc"],
    ]
    with out.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for r in rows:
            writer.writerow({**r, **common})
    for r in rows:
        stats = f"p50={r['p50_ms']} p90={r['p90_ms']} max={r['max_ms']}"
        print(f"{r['measure']:<26} n={r['n']:<4} {stats}")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()

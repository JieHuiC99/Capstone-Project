"""FSRS retention measured from the review logs (NFR-EVAL-01).

Measured retention = share of reviews of cards in the Review state (state_before
= Review) that were not rated Again, with a 95% Wilson interval, compared with
the desired retention (0.9 by default) and with FSRS's own predictions
(retrievability_before), binned for a calibration table.

Reads the database configured in backend/.env. Learners are never identified:
results are pooled, plus a count of contributing learners.

Usage (backend venv):  python eval/fsrs_retention.py [--since YYYY-MM-DD]
Outputs: eval/results/fsrs_retention.csv, eval/results/fsrs_calibration.csv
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

from dashboard.stats import wilson_interval  # noqa: E402
from learning.models import Card, ReviewLog  # noqa: E402

BINS = [(0.0, 0.7), (0.7, 0.8), (0.8, 0.85), (0.85, 0.9), (0.9, 0.95), (0.95, 1.0001)]


def write(name, rows):
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / name).open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def summary(logs, label):
    n = len(logs)
    recalled = sum(log.rating != ReviewLog.Rating.AGAIN for log in logs)
    interval = wilson_interval(recalled, n)
    predicted = [log.retrievability_before for log in logs if log.retrievability_before is not None]
    return {
        "group": label,
        "n_reviews": n,
        "n_learners": len({log.user_id for log in logs}),
        "recalled": recalled,
        "retention": round(recalled / n, 4) if n else None,
        "ci95_low": round(interval[0], 4) if interval else None,
        "ci95_high": round(interval[1], 4) if interval else None,
        "mean_predicted": round(sum(predicted) / len(predicted), 4) if predicted else None,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--since", help="only reviews on or after this date (YYYY-MM-DD)")
    args = parser.parse_args()
    logs = ReviewLog.objects.filter(state_before=Card.State.REVIEW).select_related("user")
    if args.since:
        logs = logs.filter(reviewed_at__date__gte=dt.date.fromisoformat(args.since))
    logs = list(logs)
    if not logs:
        sys.exit("No reviews of Review-state cards yet: cards reach Review after a few days.")

    meta = {"date": dt.date.today().isoformat(), "scheduler": logs[-1].scheduler_version}
    rows = [{**summary(logs, "ALL"), "desired_retention": "mixed", **meta}]
    by_target = {}
    for log in logs:
        by_target.setdefault(round(log.user.desired_retention, 2), []).append(log)
    for target, group in sorted(by_target.items()):
        rows.append({**summary(group, f"desired={target}"), "desired_retention": target, **meta})
    write("fsrs_retention.csv", rows)

    calibration = []
    for low, high in BINS:
        group = [
            log for log in logs
            if log.retrievability_before is not None and low <= log.retrievability_before < high
        ]  # fmt: skip
        if group:
            calibration.append({**summary(group, f"predicted {low:.2f}-{min(high, 1):.2f}"), **meta})
    if calibration:
        write("fsrs_calibration.csv", calibration)

    for row in rows:
        ci = f"[{row['ci95_low']}, {row['ci95_high']}]"
        print(f"{row['group']:14} n={row['n_reviews']:4} retention {row['retention']} 95% CI {ci} "
              f"(FSRS predicted {row['mean_predicted']})")  # fmt: skip
    for row in calibration:
        print(f"  {row['group']:22} n={row['n_reviews']:4} observed {row['retention']}")
    print("Wrote eval/results/fsrs_retention.csv and fsrs_calibration.csv")


if __name__ == "__main__":
    main()

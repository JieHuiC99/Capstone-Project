"""Controlled retention study: FSRS vs a Leitner baseline (NFR-EVAL-02, ADR-010).

Only meaningful once the study is switched on (EVAL_SCHEDULER_SPLIT=0.5, after supervisor
and ethics approval) and consenting learners have reviewed for a few weeks. Each new
vocabulary card of a consenting learner is assigned to one arm by a stable hash, so
every learner has cards in both arms (a within-subject design).

The statistics live in backend/learning/study.py (unit-tested). This script reads the
review logs from the database in backend/.env and writes aggregates only. Learners are
never identified.

Usage (backend venv):  python eval/fsrs_vs_leitner.py [--since YYYY-MM-DD] [--min-reviews 10]
Outputs: eval/results/fsrs_vs_leitner_arms.csv, eval/results/fsrs_vs_leitner_summary.csv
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

from learning.models import ReviewLog  # noqa: E402
from learning.study import analyse  # noqa: E402

FIELDS = ["user_id", "card_id", "scheduler", "state_before", "rating", "retrievability_before"]


def write(name, rows):
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / name).open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--since", help="only reviews on or after this date (YYYY-MM-DD)")
    parser.add_argument("--min-reviews", type=int, default=10, help="per learner and arm")
    args = parser.parse_args()
    logs = ReviewLog.objects.filter(card__item__kind="vocab", user__retention_study=True)
    if args.since:
        logs = logs.filter(reviewed_at__date__gte=dt.date.fromisoformat(args.since))
    rows = list(logs.values(*FIELDS))
    if not any(r["scheduler"] == "leitner" for r in rows):
        sys.exit("No Leitner-arm reviews: the study is off (EVAL_SCHEDULER_SPLIT=0) or too new.")

    result = analyse(rows, args.min_reviews)
    today = dt.date.today().isoformat()
    write("fsrs_vs_leitner_arms.csv", [{**a, "date": today} for a in result["arms"].values()])
    write(
        "fsrs_vs_leitner_summary.csv",
        [{**result["difference"], **{f"paired_{k}": v for k, v in result["paired"].items()},
          "date": today}],
    )  # fmt: skip

    for arm in result["arms"].values():
        print(f"{arm['arm']:8} learners={arm['n_learners']:3}"
              f" reviews={arm['n_reviews_review_state']:5} retention={arm['retention']}"
              f" [{arm['ci95_low']}, {arm['ci95_high']}]"
              f" reviews/card={arm['reviews_per_card']} gap={arm['calibration_gap']}")  # fmt: skip
    d, p = result["difference"], result["paired"]
    print(
        f"FSRS - Leitner = {d['fsrs_minus_leitner']} [{d['ci95_low']}, {d['ci95_high']}] (pooled)"
    )
    print(f"Paired: {p['n_learners']} learners, mean diff {p['mean_difference']} "
          f"(SD {p['sd_difference']}), FSRS better for {p['fsrs_better']}, "
          f"sign test p={p['sign_test_p']}")  # fmt: skip
    print("Wrote eval/results/fsrs_vs_leitner_arms.csv and fsrs_vs_leitner_summary.csv")


if __name__ == "__main__":
    main()

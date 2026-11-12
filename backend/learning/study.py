"""Analysis of the controlled FSRS vs Leitner retention study (NFR-EVAL-02, ADR-010).

Pure functions over review-log rows, so the statistics are unit-tested; the script
``eval/fsrs_vs_leitner.py`` only reads the logs and writes aggregate CSVs.

Each row is a dict with: user_id, card_id, scheduler ("fsrs" / "leitner"), state_before,
rating, retrievability_before.

* **Retention** (primary outcome): share of reviews of Review-state cards not rated Again,
  per arm, with a 95% Wilson interval. The same definition as NFR-EVAL-01.
* **Difference** FSRS − Leitner with a Newcombe (Wilson-based) 95% interval. This treats
  reviews as independent, but they cluster by learner, so the **paired per-learner**
  comparison is the main test.
* **Paired:** for learners with enough Review-state reviews in *both* arms, the
  per-learner retention difference (mean, SD) and an exact two-sided sign test. The arms
  are split within each learner, so ability and study habits cancel out.
* **Workload:** reviews per card (all states). A scheduler that keeps retention by
  reviewing more often is not better.
* **Calibration gap:** mean FSRS-predicted recall minus observed retention. Both arms
  have predictions, because Leitner cards keep an FSRS memory state in shadow.
"""

import math
from collections import defaultdict

from dashboard.stats import wilson_interval

from .models import Card, ReviewLog

ARMS = (Card.Scheduler.FSRS, Card.Scheduler.LEITNER)


def _recalled(row) -> bool:
    return row["rating"] != ReviewLog.Rating.AGAIN


def _review_state(rows):
    return [r for r in rows if r["state_before"] == Card.State.REVIEW]


def arm_summary(rows: list[dict], arm: str) -> dict:
    mine = [r for r in rows if r["scheduler"] == arm]
    reviewed = _review_state(mine)
    n, recalled = len(reviewed), sum(map(_recalled, reviewed))
    ci = wilson_interval(recalled, n)
    predicted = [
        r["retrievability_before"] for r in reviewed if r["retrievability_before"] is not None
    ]
    retention = recalled / n if n else None
    mean_predicted = sum(predicted) / len(predicted) if predicted else None
    cards = len({r["card_id"] for r in mine})
    return {
        "arm": arm,
        "n_learners": len({r["user_id"] for r in mine}),
        "n_cards": cards,
        "n_reviews_all": len(mine),
        "n_reviews_review_state": n,
        "recalled": recalled,
        "retention": _round(retention),
        "ci95_low": _round(ci[0]) if ci else None,
        "ci95_high": _round(ci[1]) if ci else None,
        "reviews_per_card": _round(len(mine) / cards) if cards else None,
        "mean_predicted": _round(mean_predicted),
        "calibration_gap": _round(mean_predicted - retention)
        if mean_predicted is not None and retention is not None
        else None,
    }


def newcombe_difference(x1: int, n1: int, x2: int, n2: int) -> tuple[float, float, float] | None:
    """p1 − p2 with Newcombe's hybrid Wilson-score 95% interval (method 10)."""
    if not n1 or not n2:
        return None
    p1, p2 = x1 / n1, x2 / n2
    l1, u1 = wilson_interval(x1, n1)
    l2, u2 = wilson_interval(x2, n2)
    diff = p1 - p2
    low = diff - math.sqrt((p1 - l1) ** 2 + (u2 - p2) ** 2)
    high = diff + math.sqrt((u1 - p1) ** 2 + (p2 - l2) ** 2)
    return diff, low, high


def sign_test(wins: int, losses: int) -> float | None:
    """Exact two-sided sign test p-value (ties dropped)."""
    n = wins + losses
    if n == 0:
        return None
    k = min(wins, losses)
    tail = sum(math.comb(n, i) for i in range(k + 1)) / 2**n
    return min(1.0, 2 * tail)


def paired(rows: list[dict], min_reviews: int = 10) -> dict:
    """Per-learner FSRS − Leitner retention, for learners with enough data in both arms."""
    by_learner: dict = defaultdict(lambda: {arm: [0, 0] for arm in ARMS})
    for r in _review_state(rows):
        counts = by_learner[r["user_id"]][r["scheduler"]]
        counts[0] += _recalled(r)
        counts[1] += 1
    diffs = []
    for arms in by_learner.values():
        (xf, nf), (xl, nl) = arms[Card.Scheduler.FSRS], arms[Card.Scheduler.LEITNER]
        if nf >= min_reviews and nl >= min_reviews:
            diffs.append(xf / nf - xl / nl)
    n = len(diffs)
    mean = sum(diffs) / n if n else None
    sd = math.sqrt(sum((d - mean) ** 2 for d in diffs) / (n - 1)) if n > 1 else None
    wins, losses = sum(d > 0 for d in diffs), sum(d < 0 for d in diffs)
    return {
        "n_learners": n,
        "min_reviews_per_arm": min_reviews,
        "mean_difference": _round(mean),
        "sd_difference": _round(sd),
        "fsrs_better": wins,
        "leitner_better": losses,
        "ties": n - wins - losses,
        "sign_test_p": _round(sign_test(wins, losses)),
    }


def analyse(rows: list[dict], min_reviews: int = 10) -> dict:
    arms = {arm: arm_summary(rows, arm) for arm in ARMS}
    f, lt = arms[Card.Scheduler.FSRS], arms[Card.Scheduler.LEITNER]
    diff = newcombe_difference(
        f["recalled"], f["n_reviews_review_state"], lt["recalled"], lt["n_reviews_review_state"]
    )
    return {
        "arms": arms,
        "difference": {
            "fsrs_minus_leitner": _round(diff[0]) if diff else None,
            "ci95_low": _round(diff[1]) if diff else None,
            "ci95_high": _round(diff[2]) if diff else None,
        },
        "paired": paired(rows, min_reviews),
    }


def _round(value: float | None) -> float | None:
    return None if value is None else round(value, 4)

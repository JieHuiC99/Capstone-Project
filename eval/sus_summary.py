"""System Usability Scale summary (NFR-USAB-01).

Input: eval/data/sus_responses.csv with one row per participant:
  participant (an anonymous code such as P01), q1 ... q10 (each 1-5).
Never put names, emails or other identifying data in this file.

SUS score per participant (Brooke, 1996): odd items contribute (answer - 1),
even items (5 - answer); the sum times 2.5 gives 0-100. Reported: n, mean,
SD, a 95% t-interval, and the comparison with the benchmarks 70.09
(educational technology) and 73.62 (mobile apps) from Vlachogianni and
Tselios (2022).

Usage:  python eval/sus_summary.py
Output: eval/results/sus_summary.csv (aggregate only)
"""

import csv
import datetime as dt
import statistics
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DATA = REPO / "eval" / "data" / "sus_responses.csv"
RESULTS = REPO / "eval" / "results"
BENCHMARKS = {"educational technology": 70.09, "mobile apps": 73.62}
# Two-sided 95% critical values of Student's t for df = 1..30.
T95 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179,
       2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064,
       2.060, 2.056, 2.052, 2.048, 2.045, 2.042]  # fmt: skip


def sus_score(answers: list[int]) -> float:
    if len(answers) != 10 or any(a not in (1, 2, 3, 4, 5) for a in answers):
        raise ValueError("Each participant needs 10 answers between 1 and 5.")
    odd = sum(a - 1 for a in answers[0::2])
    even = sum(5 - a for a in answers[1::2])
    return (odd + even) * 2.5


def t_critical(df: int) -> float:
    return T95[df - 1] if 1 <= df <= len(T95) else 1.96


def summarise(scores: list[float]) -> dict:
    n = len(scores)
    mean = statistics.mean(scores)
    sd = statistics.stdev(scores) if n > 1 else 0.0
    half = t_critical(n - 1) * sd / n**0.5 if n > 1 else 0.0
    row = {
        "n": n,
        "mean": round(mean, 2),
        "sd": round(sd, 2),
        "ci95_low": round(mean - half, 2),
        "ci95_high": round(mean + half, 2),
        "median": round(statistics.median(scores), 2),
    }
    for name, value in BENCHMARKS.items():
        if mean - half > value:
            verdict = "above"
        elif mean + half < value:
            verdict = "below"
        else:
            verdict = "not distinguishable"
        row[f"vs {name} ({value})"] = verdict
    return row


def main():
    if not DATA.exists():
        sys.exit(f"No responses yet. Create {DATA.relative_to(REPO)} (see sus_responses.template.csv).")
    with DATA.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    scores = [sus_score([int(r[f"q{i}"]) for i in range(1, 11)]) for r in rows]
    if not scores:
        sys.exit("The responses file has no rows.")
    summary = {**summarise(scores), "date": dt.date.today().isoformat()}
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / "sus_summary.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(summary))
        writer.writeheader()
        writer.writerow(summary)
    for key, value in summary.items():
        print(f"{key:40} {value}")
    print("Wrote eval/results/sus_summary.csv")


if __name__ == "__main__":
    main()

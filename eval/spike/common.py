"""Shared helpers for the Phase 3 inference spike (throwaway code).

Timing rule used by every stage: one untimed warm-up run, then the median of
N timed runs. Model load time is recorded separately as the "cold start".
"""

import csv
import datetime as dt
import os
import platform
import statistics
import time
from pathlib import Path

import psutil

REPO = Path(__file__).resolve().parents[2]
RESULTS = REPO / "eval" / "results"
RAW = RESULTS / "raw"  # git-ignored
AUDIO = REPO / "eval" / "audio"  # git-ignored
RUNS = 5

# Five JLPT N5 reference sentences recorded by the developer (s1..s5).
REFERENCES = {
    "s1": "私は毎日学校に行きます。",
    "s2": "昨日友達と映画を見ました。",
    "s3": "このりんごはいくらですか。",
    "s4": "週末に何をしますか。",
    "s5": "コーヒーを一杯ください。",
}


def hardware() -> dict:
    return {
        "cpu": platform.processor() or platform.machine(),
        "logical_cores": psutil.cpu_count(),
        "ram_gb": round(psutil.virtual_memory().total / 2**30, 1),
        "device": "cpu",
        "date": dt.date.today().isoformat(),
    }


def rss_mb() -> float:
    return round(psutil.Process(os.getpid()).memory_info().rss / 2**20, 1)


def timed(fn, *args, runs: int = RUNS, **kwargs):
    """Warm up once, then return (median_ms, all_ms, last_result)."""
    result = fn(*args, **kwargs)
    samples = []
    for _ in range(runs):
        start = time.perf_counter()
        result = fn(*args, **kwargs)
        samples.append((time.perf_counter() - start) * 1000)
    return round(statistics.median(samples), 1), [round(s, 1) for s in samples], result


def write_csv(name: str, rows: list[dict]) -> Path:
    RESULTS.mkdir(parents=True, exist_ok=True)
    path = RESULTS / name
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(f"wrote {path.relative_to(REPO)} ({len(rows)} rows)")
    return path

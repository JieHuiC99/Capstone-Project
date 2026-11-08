"""Non-voice API response times (NFR-PERF-03: p95 < 500 ms on a single-user LAN).

Times GET /api/me/, GET /api/reviews/due/ and POST /api/reviews/ against a
running backend. Use a throwaway TEST account: the rating requests change that
account's flashcard schedule.

Authentication (pick one; never commit either):
  set ACCESS_TOKEN=<a Supabase access token>
  or set TEST_EMAIL and TEST_PASSWORD for a test account; the script signs in
  with the publishable key from mobile/.env.

Usage (any Python with requests):
  python eval/api_latency.py [--base http://192.168.0.101:8000] [--runs 50]
Output: eval/results/api_latency.csv
"""

import argparse
import csv
import datetime as dt
import os
import statistics
import sys
import time
from pathlib import Path

import requests

REPO = Path(__file__).resolve().parents[1]
RESULTS = REPO / "eval" / "results"
TARGET_P95_MS = 500


def mobile_env() -> dict:
    values = {}
    path = REPO / "mobile" / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip()
    return values


def access_token() -> str:
    if os.environ.get("ACCESS_TOKEN"):
        return os.environ["ACCESS_TOKEN"]
    email, password = os.environ.get("TEST_EMAIL"), os.environ.get("TEST_PASSWORD")
    env = mobile_env()
    url, key = env.get("EXPO_PUBLIC_SUPABASE_URL"), env.get("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
    if not (email and password and url and key):
        sys.exit("Set ACCESS_TOKEN, or TEST_EMAIL and TEST_PASSWORD (with mobile/.env filled in).")
    response = requests.post(
        f"{url}/auth/v1/token?grant_type=password",
        headers={"apikey": key},
        json={"email": email, "password": password},
        timeout=15,
    )
    if response.status_code != 200:
        sys.exit(f"Sign-in failed: HTTP {response.status_code}")
    return response.json()["access_token"]


def percentile(values, q):
    ordered = sorted(values)
    position = (len(ordered) - 1) * q
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return round(ordered[low] + (ordered[high] - ordered[low]) * (position - low), 1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default=mobile_env().get("EXPO_PUBLIC_API_BASE_URL", "http://127.0.0.1:8000"))
    parser.add_argument("--runs", type=int, default=50)
    args = parser.parse_args()
    session = requests.Session()
    session.headers["Authorization"] = f"Bearer {access_token()}"
    base = args.base.rstrip("/")

    def timed(method, path, **kwargs):
        start = time.perf_counter()
        response = session.request(method, base + path, timeout=30, **kwargs)
        return (time.perf_counter() - start) * 1000, response

    timed("GET", "/api/me/")  # warm-up (connection, token cache)
    samples = {"GET /api/me/": [], "GET /api/reviews/due/": [], "POST /api/reviews/": []}
    for _ in range(args.runs):
        ms, response = timed("GET", "/api/me/")
        response.raise_for_status()
        samples["GET /api/me/"].append(ms)
        ms, response = timed("GET", "/api/reviews/due/")
        response.raise_for_status()
        samples["GET /api/reviews/due/"].append(ms)
        cards = response.json()["cards"]
        if cards:
            ms, response = timed("POST", "/api/reviews/", json={"card_id": cards[0]["id"], "rating": 3})
            response.raise_for_status()
            samples["POST /api/reviews/"].append(ms)

    rows = []
    for endpoint, values in samples.items():
        if not values:
            continue
        rows.append(
            {
                "endpoint": endpoint,
                "n": len(values),
                "p50_ms": percentile(values, 0.5),
                "p95_ms": percentile(values, 0.95),
                "mean_ms": round(statistics.mean(values), 1),
                "meets_target": percentile(values, 0.95) < TARGET_P95_MS,
                "base_url": base,
                "date": dt.date.today().isoformat(),
            }
        )
        print(f"{endpoint:22} n={len(values):3} p50 {rows[-1]['p50_ms']} ms  p95 {rows[-1]['p95_ms']} ms")
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / "api_latency.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print("Wrote eval/results/api_latency.csv")


if __name__ == "__main__":
    main()

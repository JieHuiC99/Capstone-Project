"""How much of typical N5/N4 learner grammar does LanguageTool's Japanese module catch?

Runs a local LanguageTool HTTP server (Java) and checks 10 typical learner
errors plus their corrected forms, so both misses (false negatives) and false
alarms on correct sentences (false positives) are measured. The errors were
drafted for this spike and must be verified by the developer before use.
Output: eval/results/spike_languagetool.csv
"""

import subprocess
import sys
import time
from pathlib import Path

import requests

from common import write_csv

LT_HOME = next(Path.home().joinpath("tools").glob("LanguageTool-*"))
PORT = 8081
URL = f"http://127.0.0.1:{PORT}/v2/check"

# (error type, learner sentence with the error, corrected sentence)
CASES = [
    ("double copula", "私は学生だです。", "私は学生です。"),
    ("object particle が/を", "昨日、本が読みました。", "昨日、本を読みました。"),
    ("destination particle を/に", "毎日学校を行きます。", "毎日学校に行きます。"),
    ("i-adjective past", "日本語は難しいでした。", "日本語は難しかったです。"),
    ("na-adjective with い", "この部屋は静かいです。", "この部屋は静かです。"),
    ("tense vs time word", "明日、友達と映画を見ました。", "明日、友達と映画を見ます。"),
    ("missing nominaliser", "私の趣味は本を読むです。", "私の趣味は本を読むことです。"),
    ("location particle で/に", "東京で住んでいます。", "東京に住んでいます。"),
    ("i-adjective with な", "大きいな犬がいます。", "大きい犬がいます。"),
    ("wrong counter", "りんごを三人買いました。", "りんごを三つ買いました。"),
]


def check(text: str) -> list[dict]:
    response = requests.post(URL, data={"language": "ja-JP", "text": text}, timeout=30)
    response.raise_for_status()
    return response.json()["matches"]


def main():
    server = subprocess.Popen(
        [
            "java",
            "-cp",
            str(LT_HOME / "languagetool-server.jar"),
            "org.languagetool.server.HTTPServer",
            "--port",
            str(PORT),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(60):
            try:
                check("テスト")
                break
            except requests.ConnectionError:
                time.sleep(1)
        else:
            sys.exit("LanguageTool server did not start")

        version = requests.get(f"http://127.0.0.1:{PORT}/v2/languages", timeout=10).ok
        rows = []
        for error_type, wrong, right in CASES:
            hits_wrong, hits_right = check(wrong), check(right)
            rows.append(
                {
                    "error_type": error_type,
                    "learner_sentence": wrong,
                    "flagged": bool(hits_wrong),
                    "rules_on_error": "; ".join(m["rule"]["id"] for m in hits_wrong),
                    "message": "; ".join(m["message"] for m in hits_wrong)[:200],
                    "corrected_sentence": right,
                    "false_alarm_on_corrected": bool(hits_right),
                    "server_ok": version,
                }
            )
            print(rows[-1])
        caught = sum(r["flagged"] for r in rows)
        false_alarms = sum(r["false_alarm_on_corrected"] for r in rows)
        print(f"caught {caught}/{len(rows)} errors; {false_alarms} false alarms on corrected forms")
        write_csv("spike_languagetool.csv", rows)
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

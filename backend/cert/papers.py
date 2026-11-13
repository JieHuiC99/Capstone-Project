"""Bring-your-own past papers (FR-CERT-03, ADR-014).

The learner downloads an official paper from the exam body's own site and does it on paper or
on screen; Lotl gives the timed answer sheet, marks it against the key the learner enters, and
reports section scores with the official pass rules from ``content/<code>/exams.json``. No
question text is ever stored, so no copyrighted material is held or redistributed.
"""

import json
import re
from functools import cache

from core.languages import content

MAX_QUESTIONS = 80  # per section
OPTIONS = (1, 2, 3, 4)


@cache
def exams(language: str) -> list[dict]:
    path = content.folder(language) / "exams.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))["exams"]


def exam(language: str, exam_id: str) -> dict | None:
    return next((e for e in exams(language) if e["id"] == exam_id), None)


def parse_key(text: str) -> list[int]:
    """'1 3 2 4', '1,3,2,4' or '1324' -> [1, 3, 2, 4]; anything outside 1-4 is rejected."""
    digits = re.findall(r"\d", text)
    if not digits or any(int(d) not in OPTIONS for d in digits):
        raise ValueError("Use the option numbers 1 to 4.")
    return [int(d) for d in digits]


def mark(layout: dict, sections: list[dict], answers: dict, key: dict) -> dict:
    """Correct answers per section, estimated scores per scoring group, and the result."""
    per_section = {}
    wrong = []
    for section in sections:
        sid, count = section["id"], section["questions"]
        given = (answers.get(sid) or [])[:count]
        correct_key = (key.get(sid) or [])[:count]
        if len(correct_key) != count:
            raise ValueError(
                f"{section['name']}: the key needs {count} answers, got {len(correct_key)}."
            )
        right = 0
        for number, expected in enumerate(correct_key, start=1):
            chosen = given[number - 1] if number - 1 < len(given) else None
            if chosen == expected:
                right += 1
            else:
                wrong.append(
                    {"section": sid, "question": number, "chosen": chosen, "answer": expected}
                )
        per_section[sid] = {"correct": right, "questions": count}

    scoring = layout["scoring"]
    groups = []
    total = 0
    for group in scoring["groups"]:
        right = sum(per_section[s]["correct"] for s in group["sections"])
        out_of = sum(per_section[s]["questions"] for s in group["sections"])
        estimate = round(group["max"] * right / out_of) if out_of else 0
        total += estimate
        groups.append(
            {
                "name": group["name"],
                "correct": right,
                "questions": out_of,
                "score": estimate,
                "max": group["max"],
                "min": group.get("min", 0),
                "meets_min": estimate >= group.get("min", 0),
            }
        )

    result = {
        "sections": per_section,
        "groups": groups,
        "total": total,
        "total_max": scoring["total_max"],
        "percent": round(100 * total / scoring["total_max"]) if scoring["total_max"] else 0,
        "wrong": wrong,
        "estimate": True,
    }
    if "total_pass" in scoring:
        result["pass_mark"] = scoring["total_pass"]
        result["passed"] = total >= scoring["total_pass"] and all(g["meets_min"] for g in groups)
    if "grades" in scoring:
        reached = [g["name"] for g in scoring["grades"] if total >= g["min"]]
        result["grade"] = reached[-1] if reached else None
        result["passed"] = bool(reached)
    return result

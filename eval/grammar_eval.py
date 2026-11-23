"""Grammar feedback detection rate and false alarms (FR-CHAT-02, ADR-004).

Compares three methods on learner-error sentences and their corrected forms:

* rules  - the curated N5/N4 rules only
* llm    - the dialogue model's JSON check only (validated as in the app)
* hybrid - rules + LLM merged, exactly as the app shows them

A sentence counts as **detected** if at least one error-severity finding is
reported for it; a **false alarm** is any error-severity finding on the
corrected sentence. ``exact_fix`` counts findings whose suggested fix turns
the learner sentence into the corrected one.

Data sets (eval/data/):
  grammar_dev.csv      the 10 spike sentences. The rule categories were written
                       from these, so this is a development set, NOT a test.
  grammar_heldout.csv  sentences the developer writes and verifies without
                       looking at the rules; only this set gives a fair figure.

Usage (backend venv, Ollama running for the llm/hybrid methods):
  python eval/grammar_eval.py [--no-llm]          model from DIALOGUE_MODEL (default 1.5B)
  set DIALOGUE_MODEL=qwen2.5:3b to compare another model; with lotl-jlpt installed it is used
  (set DIALOGUE_MODELS= to force the base model)
Outputs (<tag> = model name, e.g. qwen2.5-1.5b, or "rules"):
  eval/results/grammar_detection_<tag>.csv        aggregate per data set and method
  eval/results/grammar_detection_items_<tag>.csv  per-sentence results (developer-authored text)
"""

import argparse
import csv
import datetime as dt
import os
import platform
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DATA = REPO / "eval" / "data"
RESULTS = REPO / "eval" / "results"
sys.path.insert(0, str(REPO / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("DJANGO_SECRET_KEY", "eval-only")

import django  # noqa: E402

django.setup()

from dialogue import grammar  # noqa: E402
from dialogue.llm import model_for  # noqa: E402

SETS = {"dev": DATA / "grammar_dev.csv", "heldout": DATA / "grammar_heldout.csv"}


def errors_only(findings):
    return [f for f in findings if f["severity"] == grammar.ERROR]


def apply_fix(text, finding):
    return text[: finding["start"]] + finding["fix"] + text[finding["end"] :]


def run_methods(text, use_llm):
    rules = grammar.rule_findings(text)
    out = {"rules": (rules, 0)}
    if use_llm:
        llm, ms = grammar.llm_findings(text)
        out["llm"] = (llm, ms)
        out["hybrid"] = (grammar.merge(rules, llm), ms)
    return out


def write(name, rows):
    RESULTS.mkdir(parents=True, exist_ok=True)
    path = RESULTS / name
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    return path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-llm", action="store_true", help="rules only (no Ollama needed)")
    args = parser.parse_args()
    use_llm = not args.no_llm
    methods = ["rules"] + (["llm", "hybrid"] if use_llm else [])
    # The model that answers Japanese (FR-CHAT-08): lotl-jlpt once installed, else the base.
    model = model_for("ja") if use_llm else "-"
    meta = {
        "model": model,
        "cpu": platform.processor() or platform.machine(),
        "date": dt.date.today().isoformat(),
    }

    items, summary = [], []
    for set_name, path in SETS.items():
        with path.open(encoding="utf-8") as f:
            cases = list(csv.DictReader(f))
        if not cases:
            print(f"{set_name}: no sentences yet ({path.name}), skipped")
            continue
        totals = {m: {"detected": 0, "false_alarms": 0, "exact_fix": 0, "ms": []} for m in methods}
        for case in cases:
            wrong, right = case["learner_sentence"], case["corrected_sentence"]
            on_wrong = run_methods(wrong, use_llm)
            on_right = run_methods(right, use_llm)
            for m in methods:
                found, ms = on_wrong[m]
                found = errors_only(found)
                alarms = errors_only(on_right[m][0])
                exact = any(apply_fix(wrong, f) == right for f in found)
                t = totals[m]
                t["detected"] += bool(found)
                t["false_alarms"] += bool(alarms)
                t["exact_fix"] += exact
                t["ms"].append(ms)
                items.append(
                    {
                        "set": set_name,
                        "method": m,
                        "error_type": case["error_type"],
                        "learner_sentence": wrong,
                        "detected": bool(found),
                        "findings": " | ".join(f"{f['span']}→{f['fix']}" for f in found),
                        "exact_fix": exact,
                        "false_alarm_on_corrected": bool(alarms),
                        "alarms": " | ".join(f"{f['span']}→{f['fix']}" for f in alarms),
                        **meta,
                    }
                )
        n = len(cases)
        for m in methods:
            t = totals[m]
            ms = sorted(t["ms"])
            summary.append(
                {
                    "set": set_name,
                    "method": m,
                    "n_sentences": n,
                    "detected": t["detected"],
                    "detection_rate": round(t["detected"] / n, 2),
                    "exact_fix": t["exact_fix"],
                    "false_alarms": t["false_alarms"],
                    "false_alarm_rate": round(t["false_alarms"] / n, 2),
                    "llm_median_ms": ms[len(ms) // 2] if m != "rules" else 0,
                    **meta,
                }
            )

    if not summary:
        sys.exit("No data to evaluate.")
    tag = model.replace(":", "-") if use_llm else "rules"
    write(f"grammar_detection_items_{tag}.csv", items)
    path = write(f"grammar_detection_{tag}.csv", summary)
    for row in summary:
        print(
            f"{row['set']:8} {row['method']:7} detected {row['detected']}/{row['n_sentences']}"
            f"  exact fix {row['exact_fix']}  false alarms {row['false_alarms']}"
            f"/{row['n_sentences']}  llm median {row['llm_median_ms']} ms"
        )
    print(f"Wrote {path.relative_to(REPO)}")


if __name__ == "__main__":
    main()

"""Ablation of level control (NFR-EVAL-03, ADR-019).

Four conditions on the same held-out prompts (``eval/data/level_prompts.jsonl``, made by
``training/build_dataset.py`` from the 6 test topics; ≥ 100 per level):

    base_prompt    base model, the app's chat prompt, no checker      (what the model writes)
    base_checker   base model through generate_reply (filter + level checker, ADR-019)
    tuned          lotl-jlpt with its level tag, no checker
    tuned_checker  lotl-jlpt through generate_reply

For each reply the learner would see it records: out-of-level (the level checker), not in
Japanese (language filter, L-14), retries, fallback, latency and the model. Results:

    eval/results/level_ablation.csv        per condition and level: rates with Wilson 95% CIs,
                                           retries, fallbacks, latency p50/p90
    eval/results/level_ablation_pairs.csv  paired comparisons on the same prompts: exact
                                           McNemar test (sign test on discordant pairs)

Two human checks break the circularity of scoring with the checker that filtered the
training data (L-53):

    audit / audit-score   a rater marks out-of-level words in 100 replies without seeing the
                          checker's verdict -> the checker's precision and recall
    ab / ab-score         blind A/B of ≥ 30 reply pairs (side randomised) -> preference share
                          with Wilson CI and an exact sign test

Raw replies and rating sheets stay in the git-ignored eval/results/raw/ (they hold generated
text only; no participant data). Run from the repository root with the signed venv:

    python eval/level_ablation.py run --label base --conditions base_prompt,base_checker
    python eval/level_ablation.py run --label tuned --conditions tuned,tuned_checker
    python eval/level_ablation.py audit --labels base,tuned
    python eval/level_ablation.py audit-score --rater developer
    python eval/level_ablation.py ab --labels base,tuned
    python eval/level_ablation.py ab-score --rater developer

Ollama must be running with the models (`demo.ps1 -Only ollama`); apply the RAM checklist
(docs/demo/checklist.md) first: each model is ~1 GB and only one is loaded at a time.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import platform
import random
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "eval" / "results"
RAW = RESULTS / "raw"
PROMPTS = ROOT / "eval" / "data" / "level_prompts.jsonl"
sys.path.insert(0, str(ROOT / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.test_settings")

import django  # noqa: E402

django.setup()

from django.conf import settings  # noqa: E402

from core import languages  # noqa: E402
from core.languages import curriculum  # noqa: E402
from dashboard.stats import wilson_interval  # noqa: E402
from dialogue import level as levels  # noqa: E402
from dialogue import llm  # noqa: E402
from dialogue.replies import generate_reply  # noqa: E402
from learning.study import sign_test  # noqa: E402

PACK = languages.get("ja")
TUNED = "lotl-jlpt"
CONDITIONS = ("base_prompt", "base_checker", "tuned", "tuned_checker")
PAIRS = (  # (A, B): is A better than B on the same prompts?
    ("base_checker", "base_prompt"),  # what the checker changes for the learner
    ("tuned", "base_prompt"),  # what fine-tuning alone changes
    ("tuned_checker", "base_checker"),  # does tuning reduce retries and fallbacks?
)
AUDIT_N = 100
AB_N = 30


# --- one reply ------------------------------------------------------------------------
def _allow(prompt: dict) -> frozenset[str]:
    learner = [m["content"] for m in prompt["history"] if m["role"] == "user"]
    return levels.allow_keys(PACK, [*learner, prompt["learner"]])


def judge(text: str, lvl: str, allow: frozenset[str]) -> dict:
    """What the learner sees, judged the same way for every condition."""
    language = PACK.reply_problem(text)
    result = levels.check(text, lvl, PACK, allow)
    analysis = curriculum.analyse("ja", text)
    return {
        "language_problem": language,
        "out_of_level": [i["surface"] for i in result.out_of_level],
        "words": len(analysis.words) if analysis else 0,
        "bad": bool(language) or not result.ok,
    }


def run_one(condition: str, prompt: dict) -> dict:
    lvl = prompt["level"]
    system = PACK.chat_prompt(lvl)
    history = [*prompt["history"], {"role": "user", "content": prompt["learner"]}]
    allow = _allow(prompt)
    tuned = condition.startswith("tuned")
    settings.DIALOGUE_MODELS = {"ja": TUNED} if tuned else {}
    llm.forget_installed()
    started = time.perf_counter()
    if condition.endswith("_checker"):
        reply = generate_reply(system, history, PACK, level=lvl, allow=allow)
        text, model = reply.text, reply.model
        retries, fallback = reply.level_retries, reply.filter == "fallback"
        rejected = list(reply.rejected)
    else:
        if tuned:
            system = f"{system}\n{levels.level_tag(lvl)}"
        model_name = TUNED if tuned else settings.DIALOGUE_MODEL
        completion = llm.get_client().chat(
            [{"role": "system", "content": system}, *history], model=model_name
        )
        text, model, retries, fallback, rejected = completion.text, completion.model, 0, False, []
    total_ms = round((time.perf_counter() - started) * 1000)
    return {
        "prompt_id": prompt["id"],
        "level": lvl,
        "condition": condition,
        "text": text,
        "model": model,
        "retries": retries,
        "fallback": fallback,
        "rejected": rejected,
        "latency_ms": total_ms,
        **judge(text, lvl, allow),
    }


# --- statistics -----------------------------------------------------------------------
def _pct(values: list[float], q: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(q * (len(ordered) - 1)))]


def summarise(rows: list[dict]) -> list[dict]:
    out = []
    keys = sorted({(r["condition"], r["level"]) for r in rows})
    for condition, lvl in keys:
        group = [r for r in rows if r["condition"] == condition and r["level"] == lvl]
        n = len(group)
        bad = sum(r["bad"] for r in group)
        oov = sum(bool(r["out_of_level"]) for r in group)
        lang = sum(bool(r["language_problem"]) for r in group)
        fallback = sum(r["fallback"] for r in group)
        retried = sum(r["retries"] > 0 for r in group)
        words = sum(r["words"] for r in group)
        oov_words = sum(len(r["out_of_level"]) for r in group)
        lo, hi = wilson_interval(bad, n) or (None, None)
        flo, fhi = wilson_interval(fallback, n) or (None, None)
        latency = [r["latency_ms"] for r in group]
        out.append(
            {
                "condition": condition,
                "level": lvl,
                "n": n,
                "bad_rate": round(bad / n, 4),
                "bad_ci_low": _round(lo),
                "bad_ci_high": _round(hi),
                "out_of_level_rate": round(oov / n, 4),
                "not_japanese_rate": round(lang / n, 4),
                "out_of_level_word_rate": round(oov_words / words, 4) if words else None,
                "retried_rate": round(retried / n, 4),
                "mean_retries": round(statistics.mean(r["retries"] for r in group), 3),
                "fallback_rate": round(fallback / n, 4),
                "fallback_ci_low": _round(flo),
                "fallback_ci_high": _round(fhi),
                "latency_p50_ms": _pct(latency, 0.5),
                "latency_p90_ms": _pct(latency, 0.9),
                "models": ";".join(sorted({r["model"] for r in group})),
            }
        )
    return out


def _round(x):
    return None if x is None else round(x, 4)


def paired(rows: list[dict], a: str, b: str, outcome: str = "bad") -> list[dict]:
    """Exact McNemar test per level: A better = A good where B bad (lower is better)."""
    out = []
    by = {(r["condition"], r["prompt_id"]): r for r in rows}
    for lvl in sorted({r["level"] for r in rows}):
        ids = sorted(
            {r["prompt_id"] for r in rows if r["level"] == lvl}
            & {p for c, p in by if c == a}
            & {p for c, p in by if c == b}
        )
        if not ids:
            continue
        a_better = sum(1 for i in ids if not by[(a, i)][outcome] and by[(b, i)][outcome])
        b_better = sum(1 for i in ids if by[(a, i)][outcome] and not by[(b, i)][outcome])
        out.append(
            {
                "a": a,
                "b": b,
                "level": lvl,
                "outcome": outcome,
                "n_pairs": len(ids),
                "a_better": a_better,
                "b_better": b_better,
                "difference": round((b_better - a_better) / len(ids), 4),  # A rate − B rate
                "mcnemar_exact_p": _round(sign_test(a_better, b_better)),
            }
        )
    return out


# --- human checks ---------------------------------------------------------------------
def audit_sheet(rows: list[dict], n: int = AUDIT_N, seed: int = 19) -> tuple[list, dict]:
    """Replies from the no-checker conditions, half flagged by the checker and half not (so
    both precision and recall can be estimated). The verdict goes only into the key."""
    pool = [
        r for r in rows if not r["condition"].endswith("_checker") and not r["language_problem"]
    ]
    rng = random.Random(seed)
    flagged = [r for r in pool if r["out_of_level"]]
    clean = [r for r in pool if not r["out_of_level"]]
    half = n // 2
    chosen = rng.sample(flagged, min(half, len(flagged)))
    chosen += rng.sample(clean, min(n - len(chosen), len(clean)))
    rng.shuffle(chosen)
    sheet, key = [], {}
    for i, r in enumerate(chosen):
        item = f"a{i:03d}"
        sheet.append(
            {
                "item": item,
                "level": r["level"],
                "reply": r["text"],
                "out_of_level_words": "",
                "any_out_of_level": "",
            }
        )
        key[item] = {"checker": r["out_of_level"], "condition": r["condition"]}
    return sheet, key


def _words(cell: str) -> set[str]:
    return {w.strip() for w in cell.replace("、", ",").split(",") if w.strip()}


def audit_score(sheet: list[dict], key: dict) -> dict:
    tp = fp = fn = tn = 0
    word_tp = word_fp = word_fn = 0
    for row in sheet:
        human = row["any_out_of_level"].strip().lower() == "y"
        checker_words = set(key[row["item"]]["checker"])
        checker = bool(checker_words)
        tp += checker and human
        fp += checker and not human
        fn += human and not checker
        tn += not checker and not human
        human_words = _words(row["out_of_level_words"])
        word_tp += len(checker_words & human_words)
        word_fp += len(checker_words - human_words)
        word_fn += len(human_words - checker_words)
    n = tp + fp + fn + tn
    precision = wilson_interval(tp, tp + fp)
    recall = wilson_interval(tp, tp + fn)
    agreement = (tp + tn) / n if n else None
    p_yes = ((tp + fp) / n) * ((tp + fn) / n) if n else 0
    p_no = ((fn + tn) / n) * ((fp + tn) / n) if n else 0
    expected = p_yes + p_no
    kappa = (agreement - expected) / (1 - expected) if n and expected < 1 else None
    return {
        "n": n,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": _round(tp / (tp + fp)) if tp + fp else None,
        "precision_ci_low": _round(precision[0]) if precision else None,
        "precision_ci_high": _round(precision[1]) if precision else None,
        "recall": _round(tp / (tp + fn)) if tp + fn else None,
        "recall_ci_low": _round(recall[0]) if recall else None,
        "recall_ci_high": _round(recall[1]) if recall else None,
        "agreement": _round(agreement),
        "cohen_kappa": _round(kappa),
        "word_precision": _round(word_tp / (word_tp + word_fp)) if word_tp + word_fp else None,
        "word_recall": _round(word_tp / (word_tp + word_fn)) if word_tp + word_fn else None,
    }


def ab_sheet(rows: list[dict], a: str, b: str, n: int = AB_N, seed: int = 23):
    by = {(r["condition"], r["prompt_id"]): r for r in rows}
    ids = sorted({p for c, p in by if c == a} & {p for c, p in by if c == b})
    rng = random.Random(seed)
    ids = [i for i in ids if by[(a, i)]["text"] != by[(b, i)]["text"]]  # identical: no choice
    chosen = rng.sample(ids, min(n, len(ids)))
    prompts = {p["id"]: p for p in _read_jsonl(PROMPTS)} if PROMPTS.exists() else {}
    sheet, key = [], {}
    for i, pid in enumerate(chosen):
        first_is_a = rng.random() < 0.5
        left, right = (by[(a, pid)], by[(b, pid)]) if first_is_a else (by[(b, pid)], by[(a, pid)])
        prompt = prompts.get(pid, {})
        item = f"p{i:03d}"
        sheet.append(
            {
                "item": item,
                "level": left["level"],
                "learner": prompt.get("learner", ""),
                "reply_A": left["text"],
                "reply_B": right["text"],
                "preferred": "",
                "note": "",
            }
        )
        key[item] = {"A": left["condition"], "B": right["condition"]}
    return sheet, key


def ab_score(sheet: list[dict], key: dict, a: str) -> dict:
    wins = losses = ties = 0
    for row in sheet:
        choice = row["preferred"].strip().upper()
        if choice in ("A", "B"):
            if key[row["item"]][choice] == a:
                wins += 1
            else:
                losses += 1
        else:
            ties += 1
    decided = wins + losses
    ci = wilson_interval(wins, decided)
    return {
        "condition": a,
        "pairs": len(sheet),
        "preferred": wins,
        "other_preferred": losses,
        "no_preference": ties,
        "preference_share": _round(wins / decided) if decided else None,
        "share_ci_low": _round(ci[0]) if ci else None,
        "share_ci_high": _round(ci[1]) if ci else None,
        "sign_test_p": _round(sign_test(wins, losses)),
    }


# --- files ----------------------------------------------------------------------------
def _read_jsonl(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def _write_csv(path: Path, rows: list[dict], meta: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = [{**r, **meta} for r in rows]
    with path.open("w", encoding="utf-8", newline="") as f:
        if not rows:
            return
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def _read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def _meta(**extra) -> dict:
    return {
        "date": dt.date.today().isoformat(),
        "cpu": platform.processor() or platform.machine(),
        "level_retries_setting": settings.LEVEL_MAX_RETRIES,
        "on_fail": settings.LEVEL_ON_FAIL,
        **extra,
    }


def _raw_rows(labels: list[str]) -> list[dict]:
    rows = []
    for label in labels:
        rows += _read_jsonl(RAW / f"level_ablation_{label}.jsonl")
    return rows


def cmd_run(args) -> None:
    settings.DIALOGUE_CLIENT = "dialogue.llm.OllamaClient"
    llm.get_client.cache_clear()
    prompts = _read_jsonl(Path(args.prompts))
    if args.limit:
        prompts = [p for lvl in ("N5", "N4") for p in [q for q in prompts if q["level"] == lvl]
                   [: args.limit]]  # fmt: skip
    conditions = args.conditions.split(",")
    unknown = set(conditions) - set(CONDITIONS)
    if unknown:
        sys.exit(f"unknown conditions: {sorted(unknown)}")
    if any(c.startswith("tuned") for c in conditions):
        if f"{TUNED}:latest" not in llm.get_client().installed():
            sys.exit(f"{TUNED} is not installed in Ollama (training/jlpt_lora.ipynb, Part B)")
    raw_path = RAW / f"level_ablation_{args.label}.jsonl"
    raw_path.parent.mkdir(parents=True, exist_ok=True)
    rows = []
    with raw_path.open("w", encoding="utf-8", newline="\n") as out:
        # One condition at a time, so Ollama loads each model once (ADR-018).
        for condition in conditions:
            for i, prompt in enumerate(prompts, 1):
                row = run_one(condition, prompt)
                rows.append(row)
                out.write(json.dumps(row, ensure_ascii=False) + "\n")
                if i % 20 == 0:
                    print(f"{condition}: {i}/{len(prompts)}")
    all_rows = _raw_rows(sorted({p.stem.removeprefix("level_ablation_")
                                 for p in RAW.glob("level_ablation_*.jsonl")}))  # fmt: skip
    meta = _meta(prompts_file=Path(args.prompts).name)
    _write_csv(RESULTS / "level_ablation.csv", summarise(all_rows), meta)
    pairs = [p for a, b in PAIRS for p in paired(all_rows, a, b)]
    pairs += paired(all_rows, "tuned_checker", "base_checker", outcome="fallback")
    _write_csv(RESULTS / "level_ablation_pairs.csv", pairs, meta)
    for row in summarise(rows):
        print(row["condition"], row["level"], f"n={row['n']}", f"bad={row['bad_rate']}",
              f"fallback={row['fallback_rate']}", f"p50={row['latency_p50_ms']} ms")  # fmt: skip


def cmd_audit(args) -> None:
    sheet, key = audit_sheet(_raw_rows(args.labels.split(",")), args.n)
    _write_csv(RAW / "level_audit_sheet.csv", sheet, {})
    (RAW / "level_audit_key.json").write_text(json.dumps(key, ensure_ascii=False), "utf-8")
    print(
        f"{len(sheet)} replies in {RAW / 'level_audit_sheet.csv'}: for each, list the words "
        "above the level and write y/n in any_out_of_level (do not open the key file)."
    )


def cmd_audit_score(args) -> None:
    sheet = _read_csv(RAW / "level_audit_sheet.csv")
    key = json.loads((RAW / "level_audit_key.json").read_text("utf-8"))
    blank = [r["item"] for r in sheet if r["any_out_of_level"].strip().lower() not in ("y", "n")]
    if blank:
        sys.exit(f"{len(blank)} rows still need y/n in any_out_of_level")
    score = audit_score(sheet, key)
    _write_csv(RESULTS / "level_checker_audit.csv", [score], _meta(rater=args.rater))
    print(score)


def cmd_ab(args) -> None:
    sheet, key = ab_sheet(_raw_rows(args.labels.split(",")), args.a, args.b, args.n)
    _write_csv(RAW / "level_ab_sheet.csv", sheet, {})
    (RAW / "level_ab_key.json").write_text(json.dumps({"a": args.a, "items": key}), "utf-8")
    print(
        f"{len(sheet)} pairs in {RAW / 'level_ab_sheet.csv'}: write A, B or = in preferred "
        "(more natural and easier for a learner at that level)."
    )


def cmd_ab_score(args) -> None:
    sheet = _read_csv(RAW / "level_ab_sheet.csv")
    key = json.loads((RAW / "level_ab_key.json").read_text("utf-8"))
    score = ab_score(sheet, key["items"], key["a"])
    _write_csv(RESULTS / "level_ab.csv", [score], _meta(rater=args.rater))
    print(score)


def main() -> None:
    parser = argparse.ArgumentParser(description="Ablation of level control (NFR-EVAL-03).")
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run")
    run.add_argument("--label", required=True, help="name of this run (raw file name)")
    run.add_argument("--conditions", default=",".join(CONDITIONS))
    run.add_argument("--prompts", default=str(PROMPTS))
    run.add_argument("--limit", type=int, default=0, help="first N prompts per level (pilot)")
    run.set_defaults(func=cmd_run)
    audit = sub.add_parser("audit")
    audit.add_argument("--labels", required=True)
    audit.add_argument("--n", type=int, default=AUDIT_N)
    audit.set_defaults(func=cmd_audit)
    score = sub.add_parser("audit-score")
    score.add_argument("--rater", required=True, help="role only, e.g. developer or native")
    score.set_defaults(func=cmd_audit_score)
    ab = sub.add_parser("ab")
    ab.add_argument("--labels", required=True)
    ab.add_argument("--a", default="tuned_checker")
    ab.add_argument("--b", default="base_checker")
    ab.add_argument("--n", type=int, default=AB_N)
    ab.set_defaults(func=cmd_ab)
    ab_score_cmd = sub.add_parser("ab-score")
    ab_score_cmd.add_argument("--rater", required=True, help="role only, e.g. developer")
    ab_score_cmd.set_defaults(func=cmd_ab_score)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()

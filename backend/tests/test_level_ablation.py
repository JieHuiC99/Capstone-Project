"""Ablation of level control (NFR-EVAL-03): conditions, statistics and the human checks."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "eval"))

import level_ablation as la  # noqa: E402

PROMPT = {
    "id": "chat-N5-animals-00-t1",
    "level": "N5",
    "topic": "animals",
    "history": [
        {"role": "user", "content": "犬が好きです。"},
        {"role": "assistant", "content": "いいですね。犬がいますか。"},
    ],
    "learner": "はい、います。",
}


@pytest.fixture
def models(settings):
    settings.DIALOGUE_MODELS = {}  # through the fixture, so the run's changes are undone
    return settings


def test_NFR_EVAL_03_base_prompt_is_the_raw_reply(fake_llm, models):
    fake_llm.replies = ["会議の準備をしました。"]
    row = la.run_one("base_prompt", PROMPT)
    assert row["text"] == "会議の準備をしました。" and row["bad"]
    assert row["out_of_level"] == ["会議", "準備"] and row["retries"] == 0
    assert fake_llm.calls[0]["model"] == models.DIALOGUE_MODEL
    assert len(fake_llm.calls) == 1


def test_NFR_EVAL_03_checker_condition_uses_generate_reply(fake_llm, models):
    fake_llm.replies = ["会議の準備をしました。", "いいですね。"]
    row = la.run_one("base_checker", PROMPT)
    assert (row["text"], row["retries"], row["bad"], row["fallback"]) == (
        "いいですね。",
        1,
        False,
        False,
    )


def test_NFR_EVAL_03_tuned_condition_sends_the_level_tag(fake_llm, models):
    fake_llm.models = {"lotl-jlpt"}
    fake_llm.replies = ["いいですね。"]
    row = la.run_one("tuned", PROMPT)
    call = fake_llm.calls[0]
    assert call["model"] == "lotl-jlpt" and call["messages"][0]["content"].endswith("<level=N5>")
    assert row["model"] == "fake:lotl-jlpt"


def test_NFR_EVAL_03_learner_words_are_allowed_as_in_the_app(fake_llm, models):
    prompt = {**PROMPT, "learner": "郵便局に行きます。"}
    fake_llm.replies = ["郵便局はどこですか。"]
    assert not la.run_one("base_prompt", prompt)["bad"]


def _row(pid, condition, bad, fallback=False, level="N5", oov=None):
    return {"prompt_id": pid, "condition": condition, "level": level, "bad": bad,
            "out_of_level": oov if oov is not None else (["x"] if bad else []),
            "language_problem": None, "fallback": fallback, "retries": int(fallback),
            "words": 4, "latency_ms": 100, "model": "m", "text": f"{pid}-{condition}"}  # fmt: skip


def test_NFR_EVAL_03_summary_reports_rates_with_wilson_ci():
    rows = [_row(f"p{i}", "base_prompt", bad=i < 3) for i in range(10)]
    (summary,) = la.summarise(rows)
    assert summary["n"] == 10 and summary["bad_rate"] == 0.3
    assert summary["bad_ci_low"] == pytest.approx(0.1078, abs=1e-3)  # Wilson 3/10
    assert summary["bad_ci_high"] == pytest.approx(0.6032, abs=1e-3)
    assert summary["out_of_level_word_rate"] == 0.075  # 3 of 40 words


def test_NFR_EVAL_03_paired_mcnemar_counts_discordant_prompts():
    rows = []
    for i in range(10):
        rows.append(_row(f"p{i}", "base_prompt", bad=i < 6))
        rows.append(_row(f"p{i}", "base_checker", bad=i == 9))
    (pair,) = la.paired(rows, "base_checker", "base_prompt")
    assert (pair["a_better"], pair["b_better"], pair["n_pairs"]) == (6, 1, 10)
    assert pair["difference"] == -0.5  # checker rate 0.1 − prompt rate 0.6
    assert pair["mcnemar_exact_p"] == pytest.approx(0.125, abs=1e-4)  # exact, 7 discordant


def test_NFR_EVAL_03_audit_hides_the_verdict_and_scores_precision_and_recall():
    rows = [_row(f"p{i}", "base_prompt", bad=i % 2 == 0) for i in range(40)]
    rows += [_row(f"p{i}", "base_checker", bad=False) for i in range(40)]  # never audited
    sheet, key = la.audit_sheet(rows, n=20)
    assert len(sheet) == 20 and "checker" not in sheet[0] and "condition" not in sheet[0]
    assert sum(bool(key[r["item"]]["checker"]) for r in sheet) == 10  # half flagged
    assert {key[r["item"]]["condition"] for r in sheet} == {"base_prompt"}
    # The rater agrees on every flagged reply but also flags 2 clean ones, and lists one
    # extra word on the first flagged reply.
    flagged_seen = clean_seen = 0
    for row in sheet:
        if key[row["item"]]["checker"]:
            row["any_out_of_level"] = "y"
            row["out_of_level_words"] = "x, y" if flagged_seen == 0 else "x"
            flagged_seen += 1
        else:
            row["any_out_of_level"] = "y" if clean_seen < 2 else "n"
            clean_seen += 1
    score = la.audit_score(sheet, key)
    assert (score["tp"], score["fn"], score["n"]) == (10, 2, 20)
    assert score["precision"] == 1.0 and score["recall"] == pytest.approx(10 / 12, abs=1e-4)
    assert score["word_recall"] == pytest.approx(10 / 11, abs=1e-4)


def test_NFR_EVAL_03_ab_sides_are_randomised_and_scored_blind():
    rows = []
    for i in range(40):
        rows.append(_row(f"p{i}", "tuned_checker", bad=False))
        rows.append(_row(f"p{i}", "base_checker", bad=False))
    sheet, key = la.ab_sheet(rows, "tuned_checker", "base_checker", n=30)
    assert len(sheet) == 30
    sides = [key[r["item"]]["A"] for r in sheet]
    assert 5 < sides.count("tuned_checker") < 25  # both sides used
    for row in sheet:  # the rater always prefers the tuned reply, except 2 ties
        row["preferred"] = "A" if key[row["item"]]["A"] == "tuned_checker" else "B"
    sheet[0]["preferred"] = sheet[1]["preferred"] = "="
    score = la.ab_score(sheet, key, "tuned_checker")
    assert (score["preferred"], score["other_preferred"], score["no_preference"]) == (28, 0, 2)
    assert score["preference_share"] == 1.0 and score["sign_test_p"] < 0.001

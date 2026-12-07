"""Level compliance of the stored AI replies (FR-CHAT-07, docs/level-control.md)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "eval"))

import level_compliance as lc  # noqa: E402


def test_FR_CHAT_07_compliance_separates_what_the_model_wrote_from_what_was_shown():
    replies = [
        ("ja", "N5", "ok", 0),
        ("ja", "N5", "retried", 0),
        ("ja", "N5", "fallback", 0),
        ("ja", "N5", "ok", 0),
        ("en", "A1", "reported", 0),
        ("en", "A1", "reported", 2),
        ("ko", "K1", "off", 0),
    ]
    rows = {(r["language"], r["level"]): r for r in lc.summarise(replies)}
    ja = rows[("ja", "N5")]
    assert (ja["replies"], ja["ok"], ja["retried"], ja["fallback"]) == (4, 2, 1, 1)
    assert ja["model_in_level_first_try"] == 0.5  # 2 of 4 without help
    assert ja["shown_in_level"] == 1.0  # the checker replaced or retried the rest
    low, high = (float(x) for x in ja["first_try_ci95"].split("-"))
    assert low < 0.5 < high
    en = rows[("en", "A1")]
    assert en["model_in_level_first_try"] == 0.5 and en["shown_in_level"] == 0.5
    ko = rows[("ko", "K1")]
    assert ko["off"] == 1 and ko["model_in_level_first_try"] == ""  # not checked


def test_FR_CHAT_07_wilson_interval_handles_no_data():
    assert lc.wilson(0, 0) == (None, None)
    low, high = lc.wilson(10, 10)
    assert high == 1.0 and 0.6 < low < 0.8

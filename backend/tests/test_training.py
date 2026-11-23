"""Fine-tuning data pipeline (FR-CHAT-08): job list, parsing and the local dataset builder.

The GPU notebook cannot run in CI, so everything it relies on that runs without a GPU is
tested here: the teacher prompts, the parser for what the teacher writes, and the filter that
turns raw output into training data with the app's own checks.
"""

import csv
import json
import sys
from pathlib import Path

import pytest

from dialogue import level

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "training"))

import build_dataset as bd  # noqa: E402
import lotl_training as lt  # noqa: E402

WORDS = {"N5": ["食べる", "学校"], "N4": ["準備", "会議"]}


def test_FR_CHAT_08_topics_are_split_by_topic():
    topics = lt.load_topics()["topics"]
    splits = [t["split"] for t in topics]
    assert (splits.count("train"), splits.count("val"), splits.count("test")) == (28, 6, 6)
    assert len({t["id"] for t in topics}) == len(topics)


def test_FR_CHAT_08_jobs_cover_both_levels_and_never_grammar_on_test_topics():
    jobs = lt.all_jobs(WORDS)
    assert len({j["id"] for j in jobs}) == len(jobs)
    chat = [j for j in jobs if j["kind"] == "chat"]
    assert len(chat) == 40 * 2 * lt.CHAT_CONVERSATIONS_PER_TOPIC
    assert not [j for j in jobs if j["kind"] == "grammar" and j["split"] == "test"]
    n5 = next(j for j in chat if j["level"] == "N5")
    n4 = next(j for j in chat if j["level"] == "N4")
    assert "食べる" in n5["prompt"] and "準備" not in n5["prompt"]
    assert "食べる" in n4["prompt"] and "準備" in n4["prompt"]  # N4 includes N5


def test_FR_CHAT_08_teacher_output_is_parsed_defensively():
    fenced = (
        '```json\n{"turns": [{"learner": "こんにちは", "partner": "こんにちは。"}, '
        '{"learner": 3, "partner": "x"}, {"learner": " ", "partner": "はい"}]}\n```'
    )
    assert lt.chat_turns({"output": fenced}) == [
        {"learner": "こんにちは", "partner": "こんにちは。"}
    ]
    assert lt.chat_turns({"output": "no json here"}) == []
    items = lt.grammar_items(
        {"output": '{"items": [{"sentence": "a", "check": {"errors": []}}, {"sentence": "b"}]}'}
    )
    assert items == [{"sentence": "a", "check": {"errors": []}}]


def test_FR_CHAT_08_level_tag():
    assert level.level_tag("N5") == "<level=N5>"


def _raw(job_id, kind, lvl, topic, split, output):
    return {"id": job_id, "kind": kind, "level": lvl, "topic": topic, "split": split,
            "output": json.dumps(output, ensure_ascii=False)}  # fmt: skip


@pytest.fixture
def built(tmp_path, monkeypatch):
    monkeypatch.setattr(bd, "DATA", tmp_path / "data")
    monkeypatch.setattr(bd, "REVIEW", tmp_path / "review")
    monkeypatch.setattr(bd, "EVAL_PROMPTS", tmp_path / "eval" / "level_prompts.jsonl")
    turns = [
        {"learner": "学校に行きました。", "partner": "いいですね。何を勉強しましたか。"},
        {"learner": "日本語です。", "partner": "会議の準備をしました。"},  # N4 words: split here
        {"learner": "はい。", "partner": "Nice!"},  # not Japanese
        {"learner": "パンを食べました。", "partner": "おいしいですか。"},
    ]
    grammar_items = [
        {"sentence": "きのうは寒いでした。",
         "check": {"errors": [{"span": "寒いでした", "fix": "寒かったです", "explain": "Past."}]}},
        {"sentence": "私は学生です。", "check": {"errors": []}},
        {"sentence": "本を読みます。",
         "check": {"errors": [{"span": "ない部分", "fix": "x", "explain": "Not in text."}]}},
    ]  # fmt: skip
    raws = [
        _raw("chat-N5-food-00", "chat", "N5", "food", "train", {"turns": turns}),
        _raw("chat-N5-music-00", "chat", "N5", "music", "val", {"turns": turns[:1]}),
        _raw("chat-N5-animals-00", "chat", "N5", "animals", "test", {"turns": turns}),
        _raw("chat-N5-food-01", "chat", "N5", "food", "train", "not json"),
        _raw("grammar-N5-food-00", "grammar", "N5", "food", "train", {"items": grammar_items}),
    ]
    raw_path = tmp_path / "raw.jsonl"
    raw_path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in raws) + "\n",
                        encoding="utf-8")  # fmt: skip
    monkeypatch.setattr(bd, "GRAMMAR_SHARE", 1.0)
    bd.cmd_build(type("Args", (), {"raw": str(raw_path)})())
    return tmp_path


def _jsonl(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def test_FR_CHAT_08_builder_keeps_only_clean_in_level_replies(built):
    train = _jsonl(built / "data" / "train.jsonl")
    chat = [e for e in train if e["kind"] == "chat"]
    # The conversation is cut at the N4 reply and at the English one: two clean segments.
    assert [e["id"] for e in chat] == ["chat-N5-food-00-s0", "chat-N5-food-00-s1"]
    first = chat[0]["messages"]
    assert first[0]["role"] == "system" and first[0]["content"].endswith("<level=N5>")
    assert [m["content"] for m in first[1:]] == [
        "学校に行きました。",
        "いいですね。何を勉強しましたか。",
    ]
    stats = json.loads((built / "data" / "stats.json").read_text(encoding="utf-8"))
    assert stats["filter"]["level"] == 1 and stats["filter"]["language:latin"] == 1
    assert stats["filter"]["unparsable_output"] == 1
    assert any(w.startswith("会議") for w, _ in stats["top_out_of_level"])


def test_FR_CHAT_08_grammar_examples_are_verified_against_the_sentence(built):
    grammar = [e for e in _jsonl(built / "data" / "train.jsonl") if e["kind"] == "grammar"]
    answers = {
        e["messages"][1]["content"]: json.loads(e["messages"][2]["content"]) for e in grammar
    }
    assert answers["きのうは寒いでした。"]["errors"][0]["fix"] == "寒かったです"
    assert answers["私は学生です。"] == {"errors": []}
    assert "本を読みます。" not in answers  # its span is not in the sentence


def test_FR_CHAT_08_test_topics_only_become_evaluation_prompts(built):
    train_val = _jsonl(built / "data" / "train.jsonl") + _jsonl(built / "data" / "val.jsonl")
    assert not [e for e in train_val if e["topic"] == "animals"]
    prompts = _jsonl(built / "eval" / "level_prompts.jsonl")
    assert prompts and all(p["topic"] == "animals" for p in prompts)
    assert prompts[1]["history"][-1]["role"] == "assistant"
    assert prompts[1]["learner"] == "日本語です。"


def test_FR_CHAT_08_review_drops_rejected_examples(built):
    sample = built / "review" / "review_sample.csv"
    with sample.open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    assert rows and rows[0]["ok"] == ""
    rows[0]["ok"] = "n"
    for row in rows[1:]:
        row["ok"] = "y"
    with sample.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    bd.cmd_review(type("Args", (), {"csv": str(sample)})())
    train_ids = {e["id"] for e in _jsonl(built / "data" / "train.jsonl")}
    assert rows[0]["example_id"] not in train_ids
    stats = json.loads((built / "data" / "stats.json").read_text(encoding="utf-8"))
    assert stats["review"]["rejected"] == 1 and stats["review"]["reviewed"] == len(rows)

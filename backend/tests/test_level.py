"""Curriculum inventories and the runtime level checker (FR-CHAT-06, FR-CHAT-07, ADR-019)."""

import json
import uuid
from pathlib import Path

import pytest
from django.conf import settings

from core import languages
from core.languages import curriculum
from dialogue import level
from dialogue.prompts import FALLBACK_REPLY
from dialogue.replies import FILTER_FALLBACK, FILTER_OK, FILTER_RETRIED, generate_reply

JA = languages.get("ja")
ZH = languages.get("zh")
EN = languages.get("en")
CONTENT = Path(settings.BASE_DIR) / "content"
HISTORY = [{"role": "user", "content": "週末に映画を見ました。"}]


def out_words(result):
    return [(i["surface"], i["kind"], i["level"]) for i in result.out_of_level]


# --- FR-CHAT-06: inventory ---------------------------------------------------------------
def test_FR_CHAT_06_inventories_exist_for_each_certificate_level():
    ja, zh, en = curriculum.get("ja"), curriculum.get("zh"), curriculum.get("en")
    assert ja.levels[:2] == ("N5", "N4") and zh.levels[:2] == ("H1", "H2")
    assert en.levels[:2] == ("A1", "A2")
    for cur, course in ((ja, ("N5", "N4")), (zh, ("H1", "H2")), (en, ("A1", "A2"))):
        counts = {lv: sum(1 for v in cur.level_of_key.values() if v == lv) for lv in course}
        assert all(n > 100 for n in counts.values()), counts
        assert cur.course_levels() == list(course)  # an authored fallback for every level


def test_FR_CHAT_06_korean_has_no_inventory_so_the_check_is_off():
    # TOPIK publishes no list and no reusable graded list was confirmed (ADR-019).
    assert curriculum.get("ko") is None
    assert level.check("안녕하세요", "K1", languages.get("ko")).mode == "off"


def test_FR_CHAT_06_every_source_is_documented_with_its_licence():
    for code, licence in (("ja", "CC BY"), ("zh", "MIT"), ("en", "CEFR-J")):
        sources = (CONTENT / code / "curriculum" / "SOURCES.md").read_text(encoding="utf-8")
        assert licence in sources
        for path in (CONTENT / code / "curriculum").glob("*.json"):
            data = json.loads(path.read_text(encoding="utf-8"))
            if "source" in data:
                assert data["source"]["id"] in sources, path
                assert data["source"]["retrieved"]


def test_FR_CHAT_06_n4_includes_n5():
    n4 = json.loads((CONTENT / "ja/curriculum/N4.json").read_text(encoding="utf-8"))
    assert n4["includes"] == ["N5"]
    assert level.check("きのう美術館に行きました。", "N4", JA).ok  # 美術館 is N4
    assert out_words(level.check("きのう美術館に行きました。", "N5", JA)) == [
        ("美術館", "word", "N4")
    ]


@pytest.mark.parametrize(
    "text, point",
    [
        ("雨が降ったら、行きません。", "ja-tara"),
        ("読めば分かります。", "ja-ba"),
        ("雨なら行きません。", "ja-nara"),
        ("雨が降っても行きます。", "ja-temo"),
        ("全部食べてしまいました。", "ja-te-shimau"),
        ("ビールを買っておきます。", "ja-te-oku"),
        ("この服を着てみます。", "ja-te-miru"),
        ("友だちが教えてくれました。", "ja-te-giving"),
        ("おいしそうですね。", "ja-sou-looks"),
        ("あしたは雨が降るそうです。", "ja-sou-hearsay"),
        ("雨かもしれません。", "ja-kamoshirenai"),
        ("先生は来るはずです。", "ja-hazu"),
        ("コーヒーを飲みながら話します。", "ja-nagara"),
        ("映画を見に行こう。", "ja-volitional"),
        ("あの人に名前を聞かれました。", "ja-rareru"),
        ("日本語が話せます。", "ja-potential"),
        ("日本語が話せるようになりました。", "ja-you-ni-naru"),
        ("学生らしいです。", "ja-rashii"),
        ("雨のために、行きませんでした。", "ja-tame"),
    ],
)
def test_FR_CHAT_06_grammar_points_above_n5_are_detected(text, point):
    found = [i.get("id") for i in level.check(text, "N5", JA).out_of_level]
    assert point in found


@pytest.mark.parametrize(
    "text",
    [
        "行ってもいいですか。",  # 〜てもいい is N5, not 〜ても
        "いっしょに行きましょう。",  # ましょう is not the volitional form
        "勉強しなければなりません。",  # the ば inside なければ is not a conditional
        "本を読んでいます。",
        "名前を言いました。",  # quotation と/言う is not 〜という
        "3時に駅で会いましょう。",
    ],
)
def test_FR_CHAT_06_n5_grammar_is_not_flagged(text):
    assert level.check(text, "N5", JA).ok, level.check(text, "N5", JA).out_of_level


def test_FR_CHAT_06_longest_grammar_match_wins():
    result = level.check("日本語が話せるようになりました。", "N4", JA)
    assert [i["id"] for i in result.out_of_level] == ["ja-you-ni-naru"]  # not ja-you (N4)


# --- FR-CHAT-07: checker ------------------------------------------------------------------
def test_FR_CHAT_07_out_of_level_word_has_level_and_gloss():
    result = level.check("本を読み進めるのは楽しいです。", "N5", JA)
    (item,) = result.out_of_level
    assert (item["surface"], item["kind"], item["level"]) == ("進める", "word", "N3")
    assert item["gloss"]


def test_FR_CHAT_07_names_numbers_and_set_phrases_are_allowed():
    assert level.check("田中さん、こんにちは。3時に会いましょう。", "N5", JA).ok
    assert level.check("すみません、もう一度言ってください。", "N5", JA).ok


def test_FR_CHAT_07_learner_words_and_given_words_are_allowed():
    text = "コンビニでおにぎりを買いましたか。"
    assert not level.check(text, "N5", JA).ok
    allow = level.allow_keys(JA, ["コンビニに行きました。"], ["おにぎり"])
    assert level.check(text, "N5", JA, allow).ok


def test_FR_CHAT_07_chinese_words_are_checked_against_hsk():
    assert level.check("你好！你今天做什么了？", "H1", ZH).ok
    assert out_words(level.check("他把书给我了。", "H1", ZH)) == [("把", "word", "H3")]
    assert out_words(level.check("我喜欢喝咖啡。", "H1", ZH)) == [("咖啡", "word", "H2")]
    assert level.check("我喜欢喝咖啡。", "H2", ZH).ok


def test_FR_CHAT_07_english_is_report_only():
    result = level.check("The economic policy is controversial.", "A1", EN)
    assert result.mode == "report" and not result.ok
    assert level.check("I went to the shop and bought some apples.", "A1", EN).ok


def test_FR_CHAT_07_english_allowed_phrases_never_cut_a_word_in_two():
    # "hi" and "ok" are allowed interjections; "this" and "book" must stay whole words.
    assert level.check("I like this book.", "A1", EN).ok
    assert level.check("Hi! Ok, I like this book.", "A1", EN).ok


def _authored_lines():
    files = [*(Path(settings.BASE_DIR) / "dialogue/data/scenarios").glob("*.json")]
    files += [*CONTENT.glob("*/scenarios/*.json")]
    for path in files:
        script = json.loads(path.read_text(encoding="utf-8"))
        for name, state in script["states"].items():
            for key in ("line", "redirect"):
                if state.get(key):
                    yield path.name, script, f"{name}.{key}", state[key]


def test_FR_CHAT_07_authored_lines_are_in_level():
    """Roleplay lines are authored, so they are checked here instead of at run time."""
    problems = []
    for name, script, where, line in _authored_lines():
        pack = languages.for_level(script["level"])
        words = [w["expression"] for w in script.get("vocabulary", [])]
        words += curriculum.scenario_words(pack.code).get(script["slug"], [])
        result = level.check(line, script["level"], pack, level.allow_keys(pack, [], words))
        if result.mode == "enforce" and not result.ok:
            problems.append((name, where, line, out_words(result)))
    assert not problems


def test_FR_CHAT_07_fallback_lines_are_in_level():
    for pack in languages.packs():
        cur = curriculum.get(pack.code)
        if cur is None:
            continue
        for lv in pack.levels:
            for line in [pack.fallback_reply(), *cur.fallback[lv]]:
                result = level.check(line, lv, pack)
                assert result.ok, (pack.code, lv, line, result.out_of_level)


# --- FR-CHAT-07: generate_reply -----------------------------------------------------------
def test_FR_CHAT_07_in_level_reply_is_sent_unchanged(fake_llm):
    fake_llm.replies = ["いいですね。何の映画を見ましたか。"]
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert (reply.filter, reply.level_check, reply.level) == (FILTER_OK, "ok", "N5")
    assert reply.level_fields() == {
        "level": "N5",
        "level_check": "ok",
        "out_of_level": [],
        "level_retries": 0,
    }


def test_FR_CHAT_07_out_of_level_reply_is_retried_naming_the_words(fake_llm):
    fake_llm.replies = ["本を読み進めるのは楽しいです。", "本を読むのは楽しいです。"]
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert reply.text == "本を読むのは楽しいです。"
    assert (reply.filter, reply.level_check, reply.level_retries) == (FILTER_RETRIED, "retried", 1)
    note = fake_llm.calls[1]["messages"][-1]
    assert note["role"] == "system" and "進める" in note["content"] and "N5" in note["content"]
    assert reply.latency_ms == 2


def test_FR_CHAT_07_still_out_of_level_after_two_retries_falls_back(fake_llm):
    fake_llm.replies = ["会議の準備をしました。"] * 3
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert len(fake_llm.calls) == 1 + settings.LEVEL_MAX_RETRIES == 3
    assert reply.filter == FILTER_FALLBACK and reply.level_check == "fallback"
    assert reply.text in curriculum.get("ja").fallback["N5"]
    assert reply.rejected == ("level", "level", "level")
    assert [i["surface"] for i in reply.out_of_level] == ["会議", "準備"]


def test_FR_CHAT_07_gloss_setting_keeps_reply_with_glosses(fake_llm, settings):
    settings.LEVEL_ON_FAIL = "gloss"
    fake_llm.replies = ["会議の準備をしました。"] * 3
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert (reply.text, reply.level_check) == ("会議の準備をしました。", "glossed")
    from dialogue.conversation import partner_entry

    tokens = partner_entry(reply, JA)["tokens"]
    ticket = next(t for t in tokens if t["surface"] == "会議")
    assert ticket["level"] == "N4" and ticket["gloss"]


def test_FR_CHAT_07_language_filter_still_retries_once(fake_llm):
    fake_llm.replies = ["Nice movie!", "我也喜欢。"]
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert reply.text == FALLBACK_REPLY and reply.rejected == ("latin", "no_kana")
    assert len(fake_llm.calls) == 2


def test_FR_CHAT_07_check_can_be_switched_off(fake_llm, settings):
    settings.LEVEL_CHECK = False
    fake_llm.replies = ["会議の準備をしました。"]
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert (reply.text, reply.level_check, reply.level) == ("会議の準備をしました。", "off", None)


def test_FR_CHAT_07_report_only_language_is_never_retried_for_level(fake_llm):
    fake_llm.replies = ["The economic policy is controversial."]
    reply = generate_reply("system", [{"role": "user", "content": "Hi"}], EN, level="A1")
    assert reply.level_check == "reported" and len(fake_llm.calls) == 1
    assert reply.out_of_level


def test_FR_CHAT_07_level_of_another_language_uses_the_packs_first_level(fake_llm):
    fake_llm.replies = ["我喜欢喝咖啡。", "我喜欢喝茶。"]
    reply = generate_reply("system", [{"role": "user", "content": "你好"}], ZH, level="N5")
    assert reply.level == "H1" and reply.text == "我喜欢喝茶。"


@pytest.mark.django_db
def test_FR_CHAT_07_chat_stores_level_result_per_message(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = client.post("/api/conversations/", {}, format="json").data["id"]
    # Grammar check (JSON), then a reply that reuses the learner's own N3 word 郵便局:
    # words the learner used are allowed.
    fake_llm.replies = ['{"errors": []}', "郵便局はどこですか。"]
    response = client.post(
        f"/api/conversations/{cid}/messages/", {"text": "郵便局に行きます。"}, format="json"
    )
    assert response.status_code == 201
    partner = response.data["messages"][1]
    assert partner["text"] == "郵便局はどこですか。"
    assert partner["level"] == "N5" and partner["level_check"] == "ok"
    assert partner["out_of_level"] == [] and partner["level_retries"] == 0

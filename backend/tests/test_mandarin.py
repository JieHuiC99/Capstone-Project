"""Mandarin Chinese language pack (FR-LANG-03, Could, DRAFT; ADR-011).

Content, segmentation, pinyin scoring, the three grammar rules (positive and negative),
the language filter and the roleplay / mock test / pinyin lessons end to end.
"""

import uuid
from collections import Counter

import pytest
from django.core.management import call_command

from cert import mock_tests
from core import languages
from core.languages import content, zh
from dialogue.models import Conversation, Scenario
from learning.models import Card, Item
from voice.models import PracticeSentence

ZH = languages.get("zh")


# --- content ----------------------------------------------------------------------
def test_FR_LANG_03_mandarin_pack_is_registered():
    assert languages.is_available("zh")
    assert list(ZH.levels) == ["H1", "H2"] and ZH.tts_locale == "zh-CN"


def test_FR_LANG_03_vocabulary_counts_and_provenance():
    rows = content.vocabulary("zh")
    levels = Counter(r["level"] for r in rows)
    assert levels["H1"] >= 120 and levels["H2"] >= 30
    assert len({(r["expression"], r["reading"]) for r in rows}) == len(rows)
    assert all(zh.HAN_CHAR.search(r["expression"]) and r["reading"] and r["meaning"] for r in rows)
    # every measure word named in the list is one the rules know
    assert {r["measure"] for r in rows if r["measure"]} <= set(zh.MEASURES)
    assert "Authored for this project" in content.meta("zh")["source"]


def test_FR_LANG_03_pinyin_lessons_cover_tones_initials_and_finals():
    units = content.alphabet("zh")["kana"]
    chars = [u["char"] for u in units]
    assert len(chars) == len(set(chars))
    assert {"mā", "má", "mǎ", "mà"} <= set(chars)  # the four tones
    for initial in "b p m f d t n l g k h j q x zh ch sh r z c s".split():
        assert initial in chars
    assert all(u["say"] and zh.HAN_CHAR.search(u["say"]) for u in units)  # spoken as a character
    assert len({u["romaji"] for u in units}) == len(units)  # the match step needs unique sounds


def test_FR_LANG_03_mock_questions_are_well_formed():
    grammar = [q for q in content.questions()["grammar"] if q["level"] in ZH.levels]
    assert len(grammar) >= mock_tests.GRAMMAR
    assert all(0 <= q["answer"] < len(q["options"]) for q in grammar)


# --- segmentation and scoring ------------------------------------------------------
@pytest.mark.parametrize(
    ("text", "surfaces"),
    [
        ("我喜欢喝咖啡", ["我", "喜欢", "喝", "咖啡"]),
        ("我买了两本书", ["我", "买", "了", "两", "本", "书"]),
        ("我是学生。", ["我", "是", "学生"]),
    ],
)
def test_FR_LANG_03_segmentation_offers_known_words(text, surfaces):
    assert ZH.surfaces(text) == surfaces


def test_FR_LANG_03_tokens_carry_pinyin():
    tokens = ZH.tokens("我是学生。")
    student = next(t for t in tokens if t["surface"] == "学生")
    assert student["reading"] == "xuésheng" and student["addable"] and not student["space"]
    assert not next(t for t in tokens if t["surface"] == "。")["addable"]


def test_FR_LANG_03_speech_is_scored_on_pinyin_so_homophones_count_as_right():
    assert ZH.feedback("他是我的老师", "她是我的老师").cer == 0  # tā = tā
    assert ZH.feedback("我去银行。", "我去银行").cer == 0  # punctuation ignored
    wrong = ZH.feedback("我喜欢喝茶", "我喜欢喝咖啡")
    assert wrong.cer > 0
    assert [w["ok"] for w in wrong.words] == [True, True, True, False]


# --- grammar rules -------------------------------------------------------------------
@pytest.mark.parametrize(
    ("text", "rule", "span", "fix", "severity"),
    [
        ("我有一书。", "ZH_MEASURE", "一书", "一本书", "error"),
        ("我要三苹果。", "ZH_MEASURE", "三苹果", "三个苹果", "error"),
        ("这书很好。", "ZH_MEASURE", "这书", "这本书", "hint"),
        ("我要二个苹果。", "ZH_LIANG", "二", "两", "error"),
        ("我是很高兴。", "ZH_SHI_ADJ", "是很高兴", "很高兴", "error"),
        ("今天是冷。", "ZH_SHI_ADJ", "是冷", "很冷", "error"),
    ],
)
def test_FR_LANG_03_rules_flag_the_mistake(text, rule, span, fix, severity):
    findings = ZH.grammar(text)
    assert [(f["rule"], f["span"], f["fix"], f["severity"]) for f in findings] == [
        (rule, span, fix, severity)
    ]


@pytest.mark.parametrize(
    "text",
    [
        "我有一本书。",
        "我要两个苹果。",
        "十二个人。",
        "第二个。",
        "星期一上午我去学校。",
        "那家饭店很好。",
        "他是很好的老师。",
        "我很高兴。",
        "一天。",
    ],
)
def test_FR_LANG_03_rules_accept_correct_sentences(text):
    assert ZH.grammar(text) == []


def test_FR_LANG_03_language_filter():
    assert ZH.reply_problem("你好！你喜欢喝茶吗？") is None
    assert ZH.reply_problem("Hello 你好") == "latin"
    assert ZH.reply_problem("こんにちは") == "kana"
    assert ZH.reply_problem("안녕하세요") == "hangul"
    assert ZH.reply_problem("123") == "no_han"


# --- end to end -------------------------------------------------------------------------
@pytest.fixture
def mandarin(db):
    call_command("seed_language", "zh")


def mandarin_client(client_for, user_id=None):
    client = client_for(user_id or uuid.uuid4())
    response = client.patch("/api/me/", {"target_language": "zh", "level": "H1"}, format="json")
    assert response.status_code == 200, response.data
    return client


@pytest.mark.django_db
def test_FR_LANG_03_seed_loads_everything_with_provenance(mandarin):
    assert Item.objects.filter(kind=Item.Kind.VOCAB, level__in=["H1", "H2"]).count() == len(
        content.vocabulary("zh")
    )
    assert Item.objects.filter(kind=Item.Kind.KANA, key__startswith="kana:pinyin:").count() == 41
    assert PracticeSentence.objects.filter(level="H1").count() == 20
    assert not Item.objects.filter(level__in=["H1", "H2"], source="").exists()


ZH_CAFE_PATHS = [
    ["两位。", "我要一杯咖啡。", "冰的，谢谢。", "不要了，谢谢。", "用手机。"],
    ["一个人。", "我要一杯茶。", "我要芝士蛋糕。", "现金。"],
]


@pytest.mark.django_db
@pytest.mark.parametrize("lines", ZH_CAFE_PATHS)
def test_FR_LANG_03_mandarin_cafe_roleplay_completes(client_for, mandarin, lines):
    client = mandarin_client(client_for)
    scenario = Scenario.objects.get(slug="zh-cafe-order")
    started = client.post(f"/api/scenarios/{scenario.pk}/start/", format="json")
    assert started.status_code == 201
    cid = started.data["id"]
    for text in lines:
        response = client.post(f"/api/conversations/{cid}/messages/", {"text": text}, format="json")
        assert response.status_code == 201
    assert response.data["messages"][1]["completed"] is True
    assert Conversation.objects.get(pk=cid).completed_at is not None


@pytest.mark.django_db
def test_FR_LANG_03_mandarin_mock_test_asks_pinyin_readings_and_scores(client_for, mandarin):
    from cert.models import CertAttempt

    client = mandarin_client(client_for)
    created = client.post("/api/cert/attempts/", {"level": "H1"}, format="json")
    assert created.status_code == 201
    stored = CertAttempt.objects.get(pk=created.data["id"]).questions
    kinds = Counter(q["type"] for q in stored)
    assert kinds["vocab_reading"] > 0 and kinds["grammar"] == mock_tests.GRAMMAR
    answers = {q["id"]: q["answer"] for q in stored if q["type"] != "free_text"}
    answers.update({q["id"]: q["references"][0] for q in stored if q["type"] == "free_text"})
    result = client.post(
        f"/api/cert/attempts/{created.data['id']}/submit/", {"answers": answers}, format="json"
    )
    assert float(result.data["score"]) == float(result.data["max_score"]) == len(stored)


@pytest.mark.django_db
def test_FR_LANG_03_pinyin_lessons_become_cards(client_for, mandarin):
    user_id = uuid.uuid4()
    client = mandarin_client(client_for, user_id)
    lessons = client.get("/api/kana/lessons/").data["lessons"]
    assert lessons[0]["title"] == "The four tones" and lessons[1]["status"] == "locked"
    done = client.post(f"/api/kana/lessons/{lessons[0]['id']}/complete/")
    assert done.status_code == 200
    assert Card.objects.filter(user_id=user_id, item__kind=Item.Kind.KANA).count() == 5
    chart = client.get("/api/kana/").data["kana"]
    assert {k["script"] for k in chart} == {"pinyin"}


@pytest.mark.django_db
def test_FR_LANG_03_mandarin_learner_sees_only_mandarin(client_for, mandarin):
    call_command("seed_language", "ko")
    call_command("seed_n5")
    client = mandarin_client(client_for)
    cards = client.get("/api/reviews/due/").data
    cards = cards["cards"] if isinstance(cards, dict) else cards
    assert cards and all(c["level"] in ("H1", "H2") for c in cards)
    assert [s["slug"] for s in client.get("/api/scenarios/").data] == ["zh-cafe-order"]

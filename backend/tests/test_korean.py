"""Korean language pack (FR-LANG-02, Could, DRAFT; ADR-011).

Content, tokenizer, jamo scoring, batchim grammar rules, the language filter and the
roleplay / mock test / alphabet lessons end to end, plus isolation from Japanese.
"""

import uuid
from collections import Counter

import pytest
from django.core.management import call_command

from cert import mock_tests
from core import languages
from core.languages import content, ko
from dialogue.models import Conversation, Scenario
from learning import kana_lessons
from learning.models import Card, Item
from voice.models import PracticeSentence

KO = languages.get("ko")


# --- content and provenance ------------------------------------------------------
def test_FR_LANG_02_korean_pack_is_registered():
    assert languages.is_available("ko")
    assert KO.levels == {"K1": "TOPIK I · level 1", "K2": "TOPIK I · level 2"}
    assert KO.tts_locale == "ko-KR"


def test_FR_LANG_02_vocabulary_counts_levels_and_provenance():
    rows = content.vocabulary("ko")
    levels = Counter(r["level"] for r in rows)
    assert levels["K1"] >= 120 and levels["K2"] >= 25
    assert len({(r["expression"], r["reading"]) for r in rows}) == len(rows)  # no duplicates
    assert all(r["meaning"] and r["reading"].isascii() and ko.HANGUL.search(r["expression"])
               for r in rows)  # fmt: skip
    meta = content.meta("ko")
    assert "Authored for this project" in meta["source"] and meta["licence"]


def test_FR_LANG_02_alphabet_lessons_cover_every_letter_once():
    letters = content.alphabet("ko")["kana"]
    chars = [letter["char"] for letter in letters]
    assert len(chars) == len(set(chars))
    taught = [
        c for lesson in content.lessons() if lesson["language"] == "ko" for c in lesson["kana"]
    ]
    assert sorted(taught) == sorted(chars)
    # all 14 basic consonants and the 10 basic vowels of Hangul are taught
    for jamo_letter in "ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ":
        assert jamo_letter in chars
    assert all(letter["say"] and letter["hint"] for letter in letters)


def test_FR_LANG_02_mock_questions_are_well_formed():
    grammar = [q for q in content.questions()["grammar"] if q["level"] in KO.levels]
    assert len(grammar) >= mock_tests.GRAMMAR
    for q in grammar:
        assert 0 <= q["answer"] < len(q["options"]) and q["explain"]
    free = [q for q in content.questions()["free_text"] if q["level"] in KO.levels]
    assert len(free) >= mock_tests.FREE_TEXT and all(q["references"] for q in free)


# --- tokenizer and jamo ------------------------------------------------------------
def test_FR_LANG_02_jamo_decomposition():
    assert ko.jamo("한") == ["ㅎ", "ㅏ", "ㄴ"]
    assert ko.jamo("가") == ["ㄱ", "ㅏ"]
    assert ko.jamo("ㅏ") == ["ㅏ"] and ko.jamo("a") == []
    assert ko.final_consonant("학") == "ㄱ" and ko.final_consonant("교") == ""


def test_FR_LANG_02_tokens_split_a_particle_after_a_known_noun():
    tokens = KO.tokens("학교에 가요.")
    assert [t["surface"] for t in tokens] == ["학교에", "가요"]
    assert tokens[0]["base"] == "학교" and tokens[0]["pos"] == "noun"
    assert tokens[1]["base"] == "가요"  # not a noun: left whole
    assert "학교" in KO.surfaces("학교에 가요.")


def test_FR_LANG_02_speech_score_is_on_jamo():
    perfect = KO.feedback("학교에 가요", "학교에 가요")
    assert perfect.cer == 0 and all(w["ok"] for w in perfect.words)
    # one wrong vowel (가요 -> 거요) is one jamo out of 11, and only that word is marked
    near = KO.feedback("학교에 가요", "학교에 거요")
    assert 0 < near.cer < 0.15
    assert [w["ok"] for w in near.words] == [True, False]
    assert near.words[1]["wrong"] == [0]


# --- grammar rules (positive and negative) ----------------------------------------
@pytest.mark.parametrize(
    ("text", "wrong", "fix"),
    [
        ("저는 학생는 아니에요.", "는", "은"),
        ("친구을 만나요.", "을", "를"),
        ("책를 읽어요.", "를", "을"),
        ("학교이 커요.", "이", "가"),
        ("가방가 비싸요.", "가", "이"),
        ("친구과 가요.", "과", "와"),
        ("버스으로 가요.", "으로", "로"),
        ("현금로 할게요.", "로", "으로"),
        ("저는 학생예요.", "예요", "이에요"),
        ("이것은 의자이에요.", "이에요", "예요"),
    ],
)
def test_FR_LANG_02_batchim_rules_flag_the_wrong_form(text, wrong, fix):
    findings = KO.grammar(text)
    assert [(f["span"], f["fix"]) for f in findings] == [(wrong, fix)], findings
    assert findings[0]["explain"] and findings[0]["rule"].startswith("KO_")


@pytest.mark.parametrize(
    "text",
    [
        "저는 학생이에요.",
        "친구를 만나요.",
        "책을 읽어요.",
        "물로 해요.",  # ㄹ takes 로
        "김치가 맛있어요.",
        "먹는 사람이 많아요.",  # 먹는 is a verb form, not the particle 는
        "선생님은 바빠요.",
    ],
)
def test_FR_LANG_02_batchim_rules_accept_correct_sentences(text):
    assert KO.grammar(text) == []


def test_FR_LANG_02_language_filter():
    assert KO.reply_problem("안녕하세요. 커피를 좋아해요?") is None
    assert KO.reply_problem("Hello, 안녕하세요") == "latin"
    assert KO.reply_problem("こんにちは") == "kana"
    assert KO.reply_problem("学校에 가요") == "han"
    assert KO.reply_problem("") == "empty"


# --- end to end through the API ---------------------------------------------------
@pytest.fixture
def korean(db):
    call_command("seed_language", "ko")


def korean_client(client_for, user_id=None):
    client = client_for(user_id or uuid.uuid4())
    response = client.patch("/api/me/", {"target_language": "ko", "level": "K1"}, format="json")
    assert response.status_code == 200, response.data
    return client


@pytest.mark.django_db
def test_FR_LANG_02_seed_is_idempotent_and_records_provenance(korean):
    words = Item.objects.filter(kind=Item.Kind.VOCAB, level__in=["K1", "K2"]).count()
    call_command("seed_language", "ko")
    assert Item.objects.filter(kind=Item.Kind.VOCAB, level__in=["K1", "K2"]).count() == words
    assert words == len(content.vocabulary("ko"))
    assert not Item.objects.filter(level__in=["K1", "K2"], source="").exists()
    assert PracticeSentence.objects.filter(level="K1").count() == 20
    assert Scenario.objects.filter(slug="ko-cafe-order", level="K1").exists()


@pytest.mark.django_db
def test_FR_LANG_02_seed_refuses_japanese_and_unknown_codes():
    from django.core.management.base import CommandError

    for code in ("ja", "xx"):
        with pytest.raises(CommandError):
            call_command("seed_language", code)


KO_CAFE_PATHS = [
    ["두 명이에요.", "커피 주세요.", "아이스로 주세요.", "아니요, 괜찮아요.", "카드로 할게요."],
    ["혼자예요.", "녹차 주세요.", "치즈 케이크 주세요.", "현금으로 할게요."],
]


@pytest.mark.django_db
@pytest.mark.parametrize("lines", KO_CAFE_PATHS)
def test_FR_LANG_02_korean_cafe_roleplay_completes(client_for, korean, lines):
    client = korean_client(client_for)
    scenario = Scenario.objects.get(slug="ko-cafe-order")
    started = client.post(f"/api/scenarios/{scenario.pk}/start/", format="json")
    assert started.status_code == 201
    assert started.data["transcript"][0]["text"] == "어서 오세요. 몇 분이세요?"
    cid = started.data["id"]
    for text in lines:
        response = client.post(f"/api/conversations/{cid}/messages/", {"text": text}, format="json")
        assert response.status_code == 201
    assert response.data["messages"][1]["completed"] is True
    assert Conversation.objects.get(pk=cid).completed_at is not None


@pytest.mark.django_db
def test_FR_LANG_02_korean_mock_test_is_built_and_scored(client_for, korean):
    client = korean_client(client_for)
    created = client.post("/api/cert/attempts/", {"level": "K1"}, format="json")
    assert created.status_code == 201
    from cert.models import CertAttempt

    stored = CertAttempt.objects.get(pk=created.data["id"]).questions
    kinds = Counter(q["type"] for q in stored)
    assert kinds["vocab_word"] > 0 and kinds["grammar"] == mock_tests.GRAMMAR
    assert all(ko.HANGUL.search(q["prompt"]) for q in stored if q["type"] == "grammar")
    answers = {q["id"]: q["answer"] for q in stored if q["type"] != "free_text"}
    answers.update({q["id"]: q["references"][0] for q in stored if q["type"] == "free_text"})
    result = client.post(
        f"/api/cert/attempts/{created.data['id']}/submit/", {"answers": answers}, format="json"
    )
    assert result.status_code == 200
    assert float(result.data["score"]) == float(result.data["max_score"]) == len(stored)


@pytest.mark.django_db
def test_FR_LANG_02_hangul_lessons_in_order_and_become_cards(client_for, korean):
    user_id = uuid.uuid4()
    client = korean_client(client_for, user_id)
    lessons = client.get("/api/kana/lessons/").data["lessons"]
    assert lessons and all(lesson["language"] == "ko" for lesson in lessons)
    assert [lesson["status"] for lesson in lessons[:2]] == ["available", "locked"]

    first = lessons[0]
    done = client.post(f"/api/kana/lessons/{first['id']}/complete/")
    assert done.status_code == 200 and done.data["lesson"]["status"] == "completed"
    assert sorted(done.data["added"]) == sorted(first["kana"])
    chart = client.get("/api/kana/").data["kana"]
    assert {k["script"] for k in chart} == {"hangul"}
    assert next(k for k in chart if k["char"] == "ㅏ")["say"] == "아"
    assert Card.objects.filter(user_id=user_id, item__kind=Item.Kind.KANA).count() == len(
        first["kana"]
    )


@pytest.mark.django_db
def test_FR_LANG_02_japanese_lessons_cannot_be_completed_while_learning_korean(client_for, korean):
    client = korean_client(client_for)
    assert client.post("/api/kana/lessons/h01-a/complete/").status_code == 404


@pytest.mark.django_db
def test_FR_LANG_02_japanese_learner_sees_no_korean_content(client_for, korean):
    call_command("seed_kana")
    client = client_for(uuid.uuid4())  # default language: Japanese
    lessons = kana_lessons.lessons()
    assert {lesson["language"] for lesson in lessons} >= {"ja", "ko"}
    listed = client.get("/api/kana/lessons/").data["lessons"]
    assert listed and all(lesson["language"] == "ja" for lesson in listed)
    assert {k["script"] for k in client.get("/api/kana/").data["kana"]} == {
        "hiragana",
        "katakana",
    }
    assert all(s["level"] in ("N5", "N4") for s in client.get("/api/scenarios/").data)


@pytest.mark.django_db
def test_FR_LANG_02_korean_review_queue_has_only_korean_cards(client_for, korean):
    call_command("seed_n5")
    client = korean_client(client_for)
    queue = client.get("/api/reviews/due/").data
    cards = queue["cards"] if isinstance(queue, dict) else queue
    assert cards, "new Korean words are introduced"
    assert all(ko.HANGUL.search(c["expression"]) and c["level"] in ("K1", "K2") for c in cards)


@pytest.mark.django_db
def test_FR_DASH_03_hangul_lessons_count_in_the_alphabet_skill(client_for, korean):
    from datetime import UTC

    from dashboard.learner_model import learner_model

    user_id = uuid.uuid4()
    client = korean_client(client_for, user_id)
    first = client.get("/api/kana/lessons/").data["lessons"][0]
    client.post(f"/api/kana/lessons/{first['id']}/complete/")
    alphabet = learner_model(user_id, UTC)["skills"]["alphabet"]
    assert alphabet["n"] == 1 and alphabet["value"] > 0

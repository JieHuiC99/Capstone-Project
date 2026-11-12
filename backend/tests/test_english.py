"""English language pack (FR-LANG-04, Could, DRAFT; ADR-011).

Content, tokenizer and lemmas, word error rate, the three grammar rules (positive and
negative), the language filter, whole-word roleplay patterns, and the roleplay and mock
test end to end.
"""

import uuid
from collections import Counter

import pytest
from django.core.management import call_command

from cert import mock_tests
from core import languages
from core.languages import content
from dialogue.models import Conversation, Scenario
from dialogue.roleplay import match_pattern
from learning.models import Item
from voice.models import PracticeSentence

EN = languages.get("en")


def test_FR_LANG_04_english_pack_is_registered_without_alphabet_lessons():
    assert languages.is_available("en")
    assert list(EN.levels) == ["A1", "A2"] and EN.tts_locale == "en-US"
    assert EN.has_alphabet_lessons is False
    assert not [lesson for lesson in content.lessons() if lesson["language"] == "en"]


def test_FR_LANG_04_vocabulary_counts_and_malay_meanings():
    rows = content.vocabulary("en")
    levels = Counter(r["level"] for r in rows)
    assert levels["A1"] >= 120 and levels["A2"] >= 30
    assert len({r["expression"].lower() for r in rows}) == len(rows)
    assert all(r["meaning"] for r in rows)
    # loanwords are spelt the same in Malay (hospital, bank, hotel); the rest must differ
    same = [r["expression"] for r in rows if r["meaning"] == r["expression"]]
    assert len(same) <= 6, same
    assert "Malay" in content.meta("en")["source"]


def test_FR_LANG_04_tokens_reduce_words_to_their_dictionary_form():
    tokens = EN.tokens("She likes books and studies.")
    assert [(t["surface"], t["base"]) for t in tokens] == [
        ("She", "she"), ("likes", "like"), ("books", "book"), ("and", "and"),
        ("studies", "study"),
    ]  # fmt: skip
    assert tokens[0]["space"] and not tokens[-1]["space"]


def test_FR_LANG_04_word_error_rate_ignores_spelling_choices():
    assert EN.feedback("I'm a student.", "I am a student").cer == 0  # contraction
    assert EN.feedback("I have two cats", "I have 2 cats").cer == 0  # digits
    assert EN.feedback("Hello, my name is Aina.", "hello my name is aina").cer == 0  # case
    one_wrong = EN.feedback("I have two cats", "I have two hats")
    assert one_wrong.cer == pytest.approx(0.25)
    assert [w["ok"] for w in one_wrong.words] == [True, True, True, False]


@pytest.mark.parametrize(
    ("text", "rule", "span", "fix"),
    [
        ("I have a apple.", "EN_A_AN", "a", "an"),
        ("She is an university student.", "EN_A_AN", "an", "a"),
        ("It takes a hour.", "EN_A_AN", "a", "an"),
        ("An cat.", "EN_A_AN", "An", "A"),
        ("She like coffee.", "EN_THIRD_PERSON", "like", "likes"),
        ("He go to school.", "EN_THIRD_PERSON", "go", "goes"),
        ("He study every day.", "EN_THIRD_PERSON", "study", "studies"),
        ("She have a car.", "EN_THIRD_PERSON", "have", "has"),
        ("I am agree with you.", "EN_BE_VERB", "am agree", "agree"),
        ("We are understand.", "EN_BE_VERB", "are understand", "understand"),
    ],
)
def test_FR_LANG_04_rules_flag_the_mistake(text, rule, span, fix):
    findings = EN.grammar(text)
    assert [(f["rule"], f["span"], f["fix"]) for f in findings] == [(rule, span, fix)]
    assert findings[0]["explain"]


@pytest.mark.parametrize(
    "text",
    [
        "I have an apple.",
        "It is an hour.",
        "He is a university student.",
        "A one-way ticket, please.",
        "She likes coffee.",
        "Does he like tea?",
        "He can swim.",
        "Let her go.",
        "It is like a dream.",
        "I agree with you.",
        "We are happy.",
    ],
)
def test_FR_LANG_04_rules_accept_correct_sentences(text):
    assert EN.grammar(text) == []


def test_FR_LANG_04_language_filter():
    assert EN.reply_problem("Hello! Do you like tea?") is None
    assert EN.reply_problem("こんにちは") == "kana"
    assert EN.reply_problem("안녕") == "hangul"
    assert EN.reply_problem("你好") == "han"
    assert EN.reply_problem("123") == "no_latin"


def test_FR_LANG_04_latin_roleplay_patterns_match_whole_words_ignoring_case():
    state = {
        "intents": [
            {"name": "decline", "patterns": ["no"], "next": "x"},
            {"name": "tea", "patterns": ["tea"], "next": "x"},
        ]
    }
    assert match_pattern(state, "No, thank you.", "A1") == "decline"
    assert match_pattern(state, "Another coffee", "A1") is None  # "no" inside "another"
    assert match_pattern(state, "Green TEA please", "A1") == "tea"
    assert match_pattern(state, "Steak", "A1") is None  # "tea" inside "steak"


# --- end to end ------------------------------------------------------------------------
@pytest.fixture
def english(db):
    call_command("seed_language", "en")


def english_client(client_for):
    client = client_for(uuid.uuid4())
    response = client.patch("/api/me/", {"target_language": "en", "level": "A1"}, format="json")
    assert response.status_code == 200, response.data
    return client


@pytest.mark.django_db
def test_FR_LANG_04_seed_loads_vocabulary_sentences_and_roleplay(english):
    assert Item.objects.filter(kind=Item.Kind.VOCAB, level__in=["A1", "A2"]).count() == len(
        content.vocabulary("en")
    )
    assert not Item.objects.filter(kind=Item.Kind.KANA, level__in=["A1", "A2"]).exists()
    assert PracticeSentence.objects.filter(level="A1").count() == 20
    assert Scenario.objects.filter(slug="en-cafe-order").exists()


EN_CAFE_PATHS = [
    ["Two, please.", "A coffee, please.", "Iced, please.", "No, thank you.", "By card."],
    ["Just me.", "Tea, please.", "Cheesecake, please.", "Cash."],
]


@pytest.mark.django_db
@pytest.mark.parametrize("lines", EN_CAFE_PATHS)
def test_FR_LANG_04_english_cafe_roleplay_completes(client_for, english, lines):
    client = english_client(client_for)
    scenario = Scenario.objects.get(slug="en-cafe-order")
    started = client.post(f"/api/scenarios/{scenario.pk}/start/", format="json")
    cid = started.data["id"]
    for text in lines:
        response = client.post(f"/api/conversations/{cid}/messages/", {"text": text}, format="json")
        assert response.status_code == 201
    assert response.data["messages"][1]["completed"] is True
    assert Conversation.objects.get(pk=cid).completed_at is not None


@pytest.mark.django_db
def test_FR_LANG_04_english_mock_test_is_built_and_scored(client_for, english):
    from cert.models import CertAttempt

    client = english_client(client_for)
    created = client.post("/api/cert/attempts/", {"level": "A1"}, format="json")
    assert created.status_code == 201
    stored = CertAttempt.objects.get(pk=created.data["id"]).questions
    kinds = Counter(q["type"] for q in stored)
    assert kinds["vocab_word"] > 0 and kinds["grammar"] == mock_tests.GRAMMAR
    answers = {q["id"]: q["answer"] for q in stored if q["type"] != "free_text"}
    answers.update({q["id"]: q["references"][0] for q in stored if q["type"] == "free_text"})
    result = client.post(
        f"/api/cert/attempts/{created.data['id']}/submit/", {"answers": answers}, format="json"
    )
    assert float(result.data["score"]) == float(result.data["max_score"]) == len(stored)


@pytest.mark.django_db
def test_FR_LANG_04_english_learner_has_no_alphabet_lessons(client_for, english):
    call_command("seed_kana")
    client = english_client(client_for)
    assert client.get("/api/kana/lessons/").data["lessons"] == []
    assert client.get("/api/kana/").data["kana"] == []

"""Language-pack architecture (ADR-011): one system, per-language behaviour and data.

Japanese behaviour is covered by the existing suites (unchanged after the refactor).
These tests check the language seams with a throwaway stub pack where a real one is
not installed yet.
"""

import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from accounts.models import Profile
from cert import mock_tests
from core import languages
from dialogue.models import Conversation, Scenario
from learning.models import Card, Item

pytestmark = pytest.mark.django_db


@pytest.fixture
def stub_korean(monkeypatch):
    """Register a minimal Korean pack for the duration of a test."""
    pack = languages.LanguagePack(
        code="ko", name="Korean", native="한국어", framework="TOPIK I",
        levels={"K1": "TOPIK I 1", "K2": "TOPIK I 2"}, tts_locale="ko-KR", asr_language="ko",
        tokens=lambda t: [{"surface": w, "base": w, "reading": w, "surface_reading": w,
                           "pos": "noun", "addable": True, "space": True} for w in t.split()],
        surfaces=lambda t: t.split(), grammar=lambda t: [], feedback=lambda r, h: None,
        reply_problem=lambda t: None, chat_prompt=lambda level: "한국어로 대답하세요.",
        strict_note=lambda: "한국어만", fallback_reply=lambda: "다시 말해 주세요.",
        grammar_llm_prompt=lambda: "check Korean",
    )  # fmt: skip
    languages._load()
    monkeypatch.setitem(languages._PACKS, "ko", pack)
    return pack


def item(level, key, kind=Item.Kind.VOCAB):
    return Item.objects.create(
        kind=kind, level=level, key=key, sequence=0, source="t", licence="t",
        content={"expression": key, "reading": key, "meaning": "m"},
    )  # fmt: skip


def test_FR_LANG_01_every_level_belongs_to_one_language():
    seen = {}
    for code, levels in languages.LANGUAGE_LEVELS.items():
        for level in levels:
            assert level not in seen and len(level) == 2
            seen[level] = code
    assert languages.language_of_level("N5") == "ja"
    assert languages.language_of_level("H1") == "zh"
    assert languages.language_of_level("") == "ja"
    assert set(languages.LANGUAGE_LEVELS) == {code for code, _ in Profile.Language.choices}
    assert set(seen) == {code for code, _ in Profile.Level.choices}


def test_FR_LANG_01_japanese_pack_is_registered_and_wraps_the_existing_code():
    ja = languages.get("ja")
    assert ja.tts_locale == "ja-JP" and ja.levels == {"N5": "JLPT N5", "N4": "JLPT N4"}
    assert ja.reply_problem("hello there") == "latin"
    assert ja.grammar("こんばんわ")[0]["rule"] == "GREETING_WA"


def test_FR_LANG_01_languages_endpoint(client_for):
    item("N5", "本|ほん")
    data = client_for(uuid.uuid4()).get("/api/languages/").data["languages"]
    ja = next(x for x in data if x["code"] == "ja")
    assert ja["available"] is True and ja["native"] == "日本語"
    assert [lv["code"] for lv in ja["levels"]] == ["N5", "N4"]


def test_FR_LANG_01_camera_words_alone_do_not_make_a_language_available(client_for):
    """Only course items count; seed_ar_words' "Around me" words do not (fixed 4 Dec, hosted)."""
    from django.core.management import call_command

    call_command("seed_ar_words", verbosity=0)
    data = client_for(uuid.uuid4()).get("/api/languages/").data["languages"]
    assert {x["code"]: x["available"] for x in data}["ko"] is False

    call_command("seed_language", "ko", verbosity=0)
    data = client_for(uuid.uuid4()).get("/api/languages/").data["languages"]
    assert {x["code"]: x["available"] for x in data}["ko"] is True


def test_FR_LANG_01_unavailable_language_cannot_be_chosen(client_for, monkeypatch):
    monkeypatch.setattr(languages, "is_available", lambda code: code == "ja")
    response = client_for(uuid.uuid4()).patch("/api/me/", {"target_language": "zh"}, format="json")
    assert response.status_code == 400


def test_FR_LANG_01_switching_language_clears_a_level_from_another_language(
    client_for, stub_korean
):
    client = client_for(uuid.uuid4())
    client.patch("/api/me/", {"level": "N5"}, format="json")

    switched = client.patch("/api/me/", {"target_language": "ko"}, format="json").data

    assert switched["target_language"] == "ko" and switched["level"] == ""
    chosen = client.patch("/api/me/", {"level": "K1"}, format="json")
    assert chosen.status_code == 200 and chosen.data["level"] == "K1"
    mismatch = client.patch("/api/me/", {"level": "N5"}, format="json")
    assert mismatch.status_code == 400


def test_FR_LANG_01_review_shows_only_the_current_languages_cards(client_for, stub_korean):
    user_id = uuid.uuid4()
    profile = Profile.objects.create(user_id=user_id, level="K1", target_language="ko")
    now = timezone.now() - timedelta(minutes=1)
    Card.objects.create(user=profile, item=item("N5", "本|ほん"), due=now)
    Card.objects.create(user=profile, item=item("K1", "책"), due=now)

    cards = client_for(user_id).get("/api/reviews/due/").data["cards"]

    assert [c["expression"] for c in cards] == ["책"]


def test_FR_LANG_01_chat_is_created_and_resumed_per_language(client_for, stub_korean):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    japanese = client.post("/api/conversations/", {"resume": True}, format="json").data

    client.patch("/api/me/", {"target_language": "ko", "level": "K1"}, format="json")
    korean = client.post("/api/conversations/", {"resume": True}, format="json").data

    assert korean["id"] != japanese["id"]
    assert Conversation.objects.get(pk=korean["id"]).language == "ko"
    assert Conversation.objects.get(pk=japanese["id"]).language == "ja"


def test_FR_LANG_01_chat_reply_uses_the_conversations_language_pack(
    client_for, stub_korean, fake_llm
):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"target_language": "ko", "level": "K1"}, format="json")
    cid = client.post("/api/conversations/", {}, format="json").data["id"]
    fake_llm.replies = ['{"errors": []}', "안녕하세요 반가워요"]

    response = client.post(f"/api/conversations/{cid}/messages/", {"text": "안녕"}, format="json")

    partner = response.data["messages"][1]
    assert partner["text"] == "안녕하세요 반가워요" and partner["filter"] == "ok"
    assert [t["surface"] for t in partner["tokens"]] == ["안녕하세요", "반가워요"]
    system = [m["content"] for m in fake_llm.calls[-1]["messages"] if m["role"] == "system"]
    assert any("한국어로" in c for c in system)


def test_FR_LANG_01_scenarios_are_listed_for_the_learners_language(client_for, stub_korean):
    Scenario.objects.create(slug="cafe-ja", title="ja", level="N5", script={"start": "a"})
    Scenario.objects.create(slug="cafe-ko", title="ko", level="K1", script={"start": "a"})
    client = client_for(uuid.uuid4())
    client.patch("/api/me/", {"target_language": "ko", "level": "K1"}, format="json")
    assert [s["slug"] for s in client.get("/api/scenarios/").data] == ["cafe-ko"]


def test_FR_LANG_01_mock_grammar_questions_never_come_from_another_language(monkeypatch):
    bank = {
        "grammar": [
            {"level": "N5", "q": "ja"},
            {"level": "K1", "q": "ko1"},
            {"level": "K2", "q": "ko2"},
        ]
    }
    monkeypatch.setattr(mock_tests, "BANK", bank)
    import random

    picked = mock_tests._from_bank("grammar", "K1", 5, random.Random(1))
    assert {q["q"] for q in picked} == {"ko1", "ko2"}


# --- FR-LANG-05: learners keep several languages and switch between them --------------------
def test_FR_LANG_05_switching_back_restores_the_level_and_lists_studied_languages(client_for):
    client = client_for(uuid.uuid4())
    assert client.patch("/api/me/", {"level": "N5"}, format="json").status_code == 200

    first_ko = client.patch("/api/me/", {"target_language": "ko"}, format="json").data
    assert first_ko["level"] == ""  # never studied: the app asks for a level
    client.patch("/api/me/", {"level": "K1"}, format="json")

    back = client.patch("/api/me/", {"target_language": "ja"}, format="json").data
    assert back["level"] == "N5"  # remembered, no onboarding again
    assert back["studied_languages"] == ["ja", "ko"]
    again = client.patch("/api/me/", {"target_language": "ko"}, format="json").data
    assert again["level"] == "K1"


def test_FR_LANG_05_words_are_checked_against_the_language_being_learnt(client_for):
    client = client_for(uuid.uuid4())
    client.patch("/api/me/", {"target_language": "en", "level": "A1"}, format="json")
    ok = client.post("/api/cards/from-word/", {"expression": "coffee"}, format="json")
    assert ok.status_code == 201
    wrong = client.post("/api/cards/from-word/", {"expression": "커피"}, format="json")
    assert wrong.status_code == 400
    client.patch("/api/me/", {"target_language": "ko", "level": "K1"}, format="json")
    assert (
        client.post("/api/cards/from-word/", {"expression": "커피"}, format="json").status_code
        == 201
    )


@pytest.mark.django_db
def test_FR_LANG_01_only_offered_languages_are_available(client_for, settings):
    # A deployment can hide a course by leaving it out of OFFERED_LANGUAGES (all four by default).
    from django.core.management import call_command

    call_command("seed_n5")
    settings.OFFERED_LANGUAGES = ["ja"]
    data = client_for(uuid.uuid4()).get("/api/languages/").data["languages"]
    available = {x["code"] for x in data if x["available"]}
    assert available == {"ja"}

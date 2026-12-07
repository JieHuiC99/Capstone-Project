"""Example sentences on vocabulary cards, chosen from Tatoeba (FR-CONT-04; Could)."""

import uuid

import pytest
from django.core.management import call_command

from accounts.models import Profile
from learning.management.commands import build_examples, seed_examples
from learning.models import Item

DUE_URL = "/api/reviews/due/"


def vocab(key, level="N5", added_by=None, **content):
    expression, reading = key.split("|")
    return Item.objects.create(
        kind=Item.Kind.VOCAB, level=level, key=key, sequence=1, source="t", licence="t",
        added_by=added_by, content={"expression": expression, "reading": reading,
                                    "meaning": "m", **content},
    )  # fmt: skip


EXAMPLES = {"examples": {"本|ほん": {"text": "本を読みます。", "id": 11, "en": "I read books."}}}


# --- choosing (build_examples) ---------------------------------------------------------------
def test_FR_CONT_04_korean_verbs_match_any_conjugated_form():
    words = build_examples.words_of("ko", "학교에 갔어요.")
    assert build_examples.matches("ko", {"expression": "가다"}, words, "학교에 갔어요.") is False
    words = build_examples.words_of("ko", "학교에 가요.")
    assert build_examples.matches("ko", {"expression": "가다"}, words, "학교에 가요.")
    assert build_examples.matches("ko", {"expression": "학교"}, words, "학교에 가요.")


def test_FR_CONT_04_the_shortest_translated_in_level_sentence_is_chosen(monkeypatch):
    monkeypatch.setattr(
        build_examples,
        "vocabulary",
        lambda code: [{"expression": "book", "reading": "", "level": "A1"}],
    )
    sentences = {
        1: "A book.",  # shortest, but no translation
        2: "I like this book.",
        3: "This is my favourite book about the sea.",
    }
    chosen = build_examples.Command().choose("en", sentences, {2: [90]}, {90: "translated"})
    assert chosen == {"book|": {"text": "I like this book.", "id": 2, "en": "translated",
                                "en_id": 90}}  # fmt: skip


def test_FR_CONT_04_a_sentence_above_the_level_is_never_chosen(monkeypatch):
    monkeypatch.setattr(
        build_examples,
        "vocabulary",
        lambda code: [{"expression": "本", "reading": "ほん", "level": "N5"}],
    )
    sentences = {1: "本を盗む。", 2: "本を読みます。"}  # 盗む is N4
    chosen = build_examples.Command().choose("ja", sentences, {}, {})
    assert chosen["本|ほん"]["id"] == 2


# --- storing (seed_examples) -----------------------------------------------------------------
@pytest.mark.django_db
def test_FR_CONT_04_seed_puts_the_example_on_the_apps_own_word_only(monkeypatch):
    monkeypatch.setattr(seed_examples, "load", lambda code: EXAMPLES if code == "ja" else None)
    own = vocab("本|ほん")
    learner = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    mined = vocab("本|ほん", added_by=learner)
    call_command("seed_examples")
    own.refresh_from_db()
    mined.refresh_from_db()
    assert own.content["example"] == "本を読みます。"
    assert own.content["example_en"] == "I read books." and own.content["example_id"] == 11
    assert own.content["meaning"] == "m"  # the rest of the word is kept
    assert "example" not in mined.content


@pytest.mark.django_db
def test_FR_CONT_04_seed_is_idempotent(monkeypatch, capsys):
    monkeypatch.setattr(seed_examples, "load", lambda code: EXAMPLES if code == "ja" else None)
    vocab("本|ほん")
    call_command("seed_examples")
    call_command("seed_examples")
    assert capsys.readouterr().out.strip().splitlines()[-1] == "ja: 0 card(s) updated"


@pytest.mark.django_db
def test_FR_CONT_04_review_cards_carry_the_example_and_its_translation(client_for, monkeypatch):
    monkeypatch.setattr(seed_examples, "load", lambda code: EXAMPLES if code == "ja" else None)
    vocab("本|ほん")
    vocab("水|みず")
    call_command("seed_examples")
    client = client_for(uuid.uuid4())
    client.patch("/api/me/", {"level": "N5"}, format="json")
    cards = {c["expression"]: c for c in client.get(DUE_URL).data["cards"]}
    assert cards["本"]["example"] == "本を読みます。"
    assert cards["本"]["example_en"] == "I read books."
    assert cards["水"]["example"] == "" and cards["水"]["example_en"] == ""


@pytest.mark.django_db
def test_FR_CONT_04_a_word_dropped_from_the_file_loses_its_old_example(monkeypatch):
    stale = vocab("水|みず", example="古い文。", example_en="old", example_id=1)
    monkeypatch.setattr(seed_examples, "load", lambda code: EXAMPLES if code == "ja" else None)
    call_command("seed_examples")
    stale.refresh_from_db()
    assert "example" not in stale.content and stale.content["meaning"] == "m"


@pytest.mark.django_db
def test_FR_CONT_04_letter_cards_have_no_sentence_example():
    from learning.models import Card
    from learning.serializers import CardSerializer

    letter = Item.objects.create(
        kind=Item.Kind.KANA, level="N5", key="kana:hiragana:あ", sequence=1, source="t",
        licence="t", content={"expression": "あ", "reading": "a", "meaning": "hiragana 'a'",
                              "script": "hiragana", "example": {"word": "あめ", "meaning": "rain"}},
    )  # fmt: skip
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    from django.utils import timezone

    card = Card.objects.create(user=profile, item=letter, due=timezone.now())
    data = CardSerializer(card).data
    assert data["example"] == "" and data["example_en"] == ""

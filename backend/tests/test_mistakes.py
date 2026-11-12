"""Mistakes become reviews (FR-FSRS-06, Could, DRAFT; ADR-010)."""

import uuid

import pytest
from django.core.management import call_command

from accounts.models import Profile
from learning import mistakes
from learning.models import Card, Item
from voice.models import PracticeSentence

pytestmark = pytest.mark.django_db


def finding(
    rule="GREETING_WA",
    start=0,
    span="こんばんわ",
    fix="こんばんは",
    source="rule",
    severity="error",
):
    return {
        "rule": rule, "category": "spelling", "severity": severity, "span": span, "fix": fix,
        "explain": "Use は.", "source": source, "start": start, "end": start + len(span),
    }  # fmt: skip


def learner(**kw):
    return Profile.objects.create(user_id=uuid.uuid4(), level="N5", **kw)


def test_FR_FSRS_06_rule_error_becomes_a_fix_the_sentence_card():
    profile = learner()
    made = mistakes.record_grammar_mistakes(profile, "こんばんわ!", [finding()])

    assert len(made) == 1
    item = made[0].item
    assert item.kind == Item.Kind.GRAMMAR and item.added_by == profile
    assert item.content["expression"] == "こんばんわ!" and item.content["reading"] == "こんばんは!"


def test_FR_FSRS_06_same_error_in_same_sentence_makes_one_card():
    profile = learner()
    mistakes.record_grammar_mistakes(profile, "こんばんわ!", [finding()])
    again = mistakes.record_grammar_mistakes(profile, "こんばんわ!", [finding()])
    assert again == [] and Card.objects.filter(user=profile).count() == 1


def test_FR_FSRS_06_llm_suggestions_and_hints_are_not_turned_into_cards():
    profile = learner()
    made = mistakes.record_grammar_mistakes(
        profile, "日本語て難しい", [finding(source="llm"), finding(severity="hint")]
    )
    assert made == []


def test_FR_FSRS_06_at_most_five_mistake_cards_a_day():
    profile = learner()
    for i in range(7):
        mistakes.record_grammar_mistakes(profile, f"こんばんわ{i}", [finding()])
    assert Card.objects.filter(user=profile, item__kind=Item.Kind.GRAMMAR).count() == 5


def test_FR_FSRS_06_switch_off_means_no_cards():
    profile = learner(mistakes_to_reviews=False)
    assert mistakes.record_grammar_mistakes(profile, "こんばんわ!", [finding()]) == []


def test_FR_FSRS_06_chat_error_appears_in_review_and_weak_points(client_for, fake_llm):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    cid = client.post("/api/conversations/", {}, format="json").data["id"]

    client.post(f"/api/conversations/{cid}/messages/", {"text": "こんばんわ!"}, format="json")

    cards = client.get("/api/reviews/due/").data["cards"]
    mistake = next(c for c in cards if c["kind"] == "grammar")
    assert mistake["mistake"]["rule"] == "GREETING_WA" and mistake["reading"] == "こんばんは!"
    weak = client.get("/api/weak-points/").data
    assert weak["grammar"][0]["rule"] == "GREETING_WA" and weak["grammar"][0]["count"] == 1
    assert weak["grammar"][0]["cards"] == 1


def test_FR_FSRS_06_mistake_cards_do_not_use_new_word_slots(settings):
    from learning.scheduling import introduce_new_cards

    settings.FSRS_NEW_CARDS_PER_DAY = 3
    profile = learner()
    for i in range(3):
        Item.objects.create(
            level="N5", key=f"v{i}|v{i}", sequence=i, source="t", licence="t",
            content={"expression": f"v{i}", "reading": f"v{i}", "meaning": "m"},
        )  # fmt: skip
    mistakes.record_grammar_mistakes(profile, "こんばんわ!", [finding()])
    assert introduce_new_cards(profile) == 3


def test_FR_FSRS_06_missed_words_in_listening_become_cards(client_for):
    call_command("seed_practice_sentences")
    sentence = PracticeSentence.objects.order_by("id").first()  # 私は毎日学校に行きます。
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")

    client.post(
        "/api/voice/listening/",
        {"sentence_id": sentence.pk, "answer": "わたしはまいにちびょういんにいきます"},
        format="json",
    )

    words = set(
        Card.objects.filter(user_id=user_id).values_list("item__content__expression", flat=True)
    )
    assert "学校" in words
    weak = client.get("/api/weak-points/").data
    assert any(w["surface"] == "学校" for w in weak["words"])


def test_NFR_SEC_01_weak_points_are_per_learner(client_for, fake_llm):
    alice = client_for(uuid.uuid4())
    alice.patch("/api/me/", {"level": "N5"}, format="json")
    cid = alice.post("/api/conversations/", {}, format="json").data["id"]
    alice.post(f"/api/conversations/{cid}/messages/", {"text": "こんばんわ!"}, format="json")

    bob = client_for(uuid.uuid4()).get("/api/weak-points/").data
    assert bob["grammar"] == [] and bob["words"] == []


def test_NFR_SEC_01_weak_points_require_token(api_client):
    assert api_client.get("/api/weak-points/").status_code == 401

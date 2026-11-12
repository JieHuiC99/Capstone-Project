"""Memory-aware chat partner (FR-CHAT-05, Could, DRAFT; ADR-010)."""

import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from accounts.models import Profile
from learning.models import Card, Item
from learning.targets import target_words, used_targets

pytestmark = pytest.mark.django_db


def studied(profile, expression, reading, days_ago, stability, kind=Item.Kind.VOCAB, level="N5"):
    """A card last reviewed `days_ago` with the given FSRS stability (lower recall = weaker)."""
    now = timezone.now()
    item = Item.objects.create(
        kind=kind, level=level, key=f"{expression}|{reading}", sequence=0, source="t", licence="t",
        content={"expression": expression, "reading": reading, "meaning": "m"},
    )  # fmt: skip
    return Card.objects.create(
        user=profile, item=item, state=Card.State.REVIEW, step=None, stability=stability,
        difficulty=5.0, last_review=now - timedelta(days=days_ago), due=now + timedelta(days=30),
    )  # fmt: skip


@pytest.fixture
def profile():
    return Profile.objects.create(user_id=uuid.uuid4(), level="N5")


def test_FR_CHAT_05_weakest_words_first(profile):
    studied(profile, "学校", "がっこう", days_ago=20, stability=2.0)  # very weak
    studied(profile, "映画", "えいが", days_ago=10, stability=5.0)  # weak
    studied(profile, "水", "みず", days_ago=1, stability=100.0)  # strong, not due soon
    assert target_words(profile) == ["学校", "映画"]


def test_FR_CHAT_05_due_soon_counts_even_if_recall_is_high(profile):
    card = studied(profile, "水", "みず", days_ago=1, stability=100.0)
    card.due = timezone.now() + timedelta(days=1)
    card.save()
    assert target_words(profile) == ["水"]


def test_FR_CHAT_05_at_most_five_and_never_kana_or_mistake_cards(profile):
    for i in range(7):
        studied(profile, f"語{i}", f"ご{i}", days_ago=30, stability=1.0 + i)
    studied(profile, "あ", "a", days_ago=30, stability=0.5, kind=Item.Kind.KANA)
    studied(profile, "こんばんわ", "こんばんは", days_ago=30, stability=0.5, kind=Item.Kind.GRAMMAR)
    words = target_words(profile)
    assert len(words) == 5 and "あ" not in words and "こんばんわ" not in words


def test_FR_CHAT_05_new_learner_has_no_targets(profile):
    assert target_words(profile) == []


def test_FR_CHAT_05_targets_used_by_spelling_or_reading():
    assert used_targets("学校に行きましたか。", ["学校", "映画"]) == ["学校"]
    assert used_targets("がっこうはどうですか。", ["学校"], {"学校": "がっこう"}) == ["学校"]


def test_FR_CHAT_05_chat_prompt_lists_targets_and_reply_records_use(client_for, fake_llm):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    studied(Profile.objects.get(user_id=user_id), "学校", "がっこう", days_ago=20, stability=2.0)
    cid = client.post("/api/conversations/", {}, format="json").data["id"]
    fake_llm.replies = ['{"errors": []}', "学校は楽しいですか。"]

    response = client.post(
        f"/api/conversations/{cid}/messages/", {"text": "こんにちは。"}, format="json"
    )

    system = [m["content"] for m in fake_llm.calls[-1]["messages"] if m["role"] == "system"]
    assert any("学校" in c and "使って" in c for c in system)
    partner = response.data["messages"][1]
    assert partner["targets"] == ["学校"] and partner["targets_used"] == ["学校"]


def test_NFR_SEC_01_targets_come_only_from_the_callers_cards(client_for, fake_llm):
    other = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    studied(other, "学校", "がっこう", days_ago=20, stability=2.0)
    client = client_for(uuid.uuid4())
    client.patch("/api/me/", {"level": "N5"}, format="json")
    cid = client.post("/api/conversations/", {}, format="json").data["id"]

    response = client.post(
        f"/api/conversations/{cid}/messages/", {"text": "こんにちは。"}, format="json"
    )

    assert response.data["messages"][1]["targets"] == []

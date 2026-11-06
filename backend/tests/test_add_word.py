"""Adding a word from a conversation to the flashcards (FR-CHAT-03)."""

import uuid

import pytest

from accounts.models import Profile
from dialogue.words import tokens
from learning.models import Card, Item
from learning.scheduling import introduce_new_cards

pytestmark = pytest.mark.django_db

URL = "/api/cards/from-word/"


def bank_item(expression, reading, meaning="m", level="N5", sequence=0):
    return Item.objects.create(
        level=level,
        key=f"{expression}|{reading}",
        content={"expression": expression, "reading": reading, "meaning": meaning},
        sequence=sequence,
        source="test",
        licence="test",
    )


def test_FR_CHAT_03_tokens_give_dictionary_form_and_reading():
    result = tokens("コーヒーを飲みました。")
    by_surface = {t["surface"]: t for t in result}
    assert by_surface["飲み"]["base"] == "飲む"
    assert by_surface["飲み"]["reading"] == "のむ"
    assert by_surface["飲み"]["addable"] is True
    assert by_surface["コーヒー"]["reading"] == "コーヒー"  # loanword stays katakana
    assert by_surface["を"]["addable"] is False
    assert by_surface["。"]["addable"] is False
    assert "".join(t["surface"] for t in result) == "コーヒーを飲みました。"


def test_FR_CHAT_03_chat_reply_includes_tokens(client_for):
    client = client_for(uuid.uuid4())
    cid = client.post("/api/conversations/", {}, format="json").data["id"]
    response = client.post(
        f"/api/conversations/{cid}/messages/", {"text": "こんにちは。"}, format="json"
    )
    partner = response.data["messages"][1]
    assert "".join(t["surface"] for t in partner["tokens"]) == partner["text"]


def test_FR_CHAT_03_word_in_bank_creates_card_due_now(client_for):
    item = bank_item("飲む", "のむ", "to drink")
    user_id = uuid.uuid4()
    client = client_for(user_id)

    response = client.post(URL, {"expression": "飲む", "reading": "のむ"}, format="json")

    assert response.status_code == 201
    assert response.data["created"] is True and response.data["from_bank"] is True
    card = Card.objects.get(user_id=user_id)
    assert card.item == item
    due = client.get("/api/reviews/due/").data
    assert card.pk in [c["id"] for c in due["cards"]]


def test_FR_CHAT_03_no_duplicate_card(client_for):
    bank_item("飲む", "のむ")
    client = client_for(uuid.uuid4())
    client.post(URL, {"expression": "飲む", "reading": "のむ"}, format="json")
    again = client.post(URL, {"expression": "飲む", "reading": "のむ"}, format="json")
    assert again.status_code == 200 and again.data["created"] is False
    assert Card.objects.count() == 1


def test_FR_CHAT_03_kana_spelling_matches_unique_reading(client_for):
    item = bank_item("分かる", "わかる")
    client = client_for(uuid.uuid4())
    response = client.post(URL, {"expression": "わかる"}, format="json")
    assert response.data["from_bank"] is True
    assert Card.objects.get().item == item


def test_FR_CHAT_03_ambiguous_kana_is_not_guessed(client_for):
    bank_item("橋", "はし")
    bank_item("箸", "はし", sequence=1)
    client = client_for(uuid.uuid4())
    response = client.post(URL, {"expression": "はし", "reading": "はし"}, format="json")
    assert response.data["from_bank"] is False


def test_FR_CHAT_03_unknown_word_is_private_to_the_learner(client_for):
    alice_id, bob_id = uuid.uuid4(), uuid.uuid4()
    alice = client_for(alice_id)
    response = alice.post(
        URL, {"expression": "喫茶店", "reading": "きっさてん", "meaning": "cafe"}, format="json"
    )
    assert response.status_code == 201 and response.data["from_bank"] is False
    assert response.data["card"]["meaning"] == "cafe"
    item = Item.objects.get(key="喫茶店|きっさてん")
    assert item.added_by_id == alice_id

    # Another learner adding the same word gets their own item, and the learner-added
    # item never enters anyone's new-card queue.
    bob = client_for(bob_id)
    bob.post(URL, {"expression": "喫茶店", "reading": "きっさてん"}, format="json")
    assert Item.objects.filter(key="喫茶店|きっさてん").count() == 2
    carol = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    introduce_new_cards(carol)
    assert not Card.objects.filter(user=carol).exists()


@pytest.mark.parametrize(
    "payload",
    [{"expression": "coffee"}, {"expression": ""}, {"expression": "飲む", "reading": "nomu"}],
)
def test_FR_CHAT_03_invalid_word_rejected(client_for, payload):
    response = client_for(uuid.uuid4()).post(URL, payload, format="json")
    assert response.status_code == 400
    assert not Card.objects.exists()


def test_NFR_SEC_01_add_word_requires_token(api_client):
    assert api_client.post(URL, {"expression": "飲む"}, format="json").status_code == 401


def test_FR_CONT_01_seed_leaves_learner_items_alone():
    from django.core.management import call_command

    learner = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    own = Item.objects.create(
        added_by=learner,
        level="N5",
        key="会う|あう",
        content={"expression": "会う", "reading": "あう", "meaning": "my note"},
        source="learner",
        licence="n/a",
    )
    call_command("seed_n5")
    own.refresh_from_db()
    assert own.content["meaning"] == "my note"
    assert Item.objects.filter(key="会う|あう", added_by__isnull=True).count() == 1

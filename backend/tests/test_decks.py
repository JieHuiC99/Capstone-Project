"""Decks, own flashcards and study sessions (FR-FSRS-14..18; ADR-029)."""

import uuid
from datetime import timedelta

import pytest
from django.utils import timezone

from learning.models import Card, Deck, Item, ReviewLog

pytestmark = pytest.mark.django_db


def learner(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    return client, user_id


def new_deck(client, name="Food words"):
    response = client.post("/api/decks/", {"name": name, "description": "Menu"}, format="json")
    assert response.status_code == 201
    return response.data


def add_card(client, deck_id, front="寿司", back="sushi", **extra):
    response = client.post(
        f"/api/decks/{deck_id}/cards/", {"front": front, "back": back, **extra}, format="json"
    )
    assert response.status_code == 201
    return response.data


def rate(client, card_id, rating):
    response = client.post(
        "/api/reviews/",
        {"card_id": card_id, "rating": rating, "client_review_id": str(uuid.uuid4())},
        format="json",
    )
    assert response.status_code in (200, 201), response.data
    return response.data


# --- FR-FSRS-14 decks ----------------------------------------------------------------------------
def test_FR_FSRS_14_create_list_rename_and_reject_duplicates(client_for):
    client, _ = learner(client_for)
    deck = new_deck(client)
    names = [d["name"] for d in client.get("/api/decks/").data["decks"]]
    assert names[0] == "Course words" and "Food words" in names  # the course deck comes first
    renamed = client.patch(f"/api/decks/{deck['id']}/", {"name": "Restaurant"}, format="json")
    assert renamed.status_code == 200 and renamed.data["name"] == "Restaurant"
    assert client.post("/api/decks/", {"name": "Restaurant"}, format="json").status_code == 400
    assert client.patch("/api/decks/0/", {"name": "x"}, format="json").status_code == 400


def test_FR_FSRS_14_another_learners_deck_is_not_found(client_for):
    owner, _ = learner(client_for)
    deck = new_deck(owner)
    card = add_card(owner, deck["id"])
    other, _ = learner(client_for)
    for url in (
        f"/api/decks/{deck['id']}/",
        f"/api/decks/{deck['id']}/cards/",
        f"/api/decks/{deck['id']}/session/",
        f"/api/decks/{deck['id']}/stats/",
    ):
        assert other.get(url).status_code == 404  # fmt: skip
    assert other.delete(f"/api/decks/{deck['id']}/").status_code == 404
    assert (
        other.patch(f"/api/deck-cards/{card['id']}/", {"tags": ["x"]}, format="json").status_code
        == 404
    )
    assert other.delete(f"/api/deck-cards/{card['id']}/").status_code == 404


def test_FR_FSRS_14_deleting_a_deck_keeps_or_deletes_its_cards(client_for):
    client, user_id = learner(client_for)
    keep = new_deck(client, "Keep")
    kept = add_card(client, keep["id"])
    assert client.delete(f"/api/decks/{keep['id']}/").status_code == 204
    assert Card.objects.get(pk=kept["id"]).deck_id is None  # moved to the course deck
    drop = new_deck(client, "Drop")
    dropped = add_card(client, drop["id"], front="水")
    assert client.delete(f"/api/decks/{drop['id']}/?delete_cards=1").status_code == 204
    assert not Card.objects.filter(pk=dropped["id"]).exists()
    assert not Item.objects.filter(added_by_id=user_id, content__expression="水").exists()


# --- FR-FSRS-15 own flashcards ----------------------------------------------------------------
def test_FR_FSRS_15_cards_are_created_edited_searched_moved_and_deleted(client_for):
    client, _ = learner(client_for)
    food = new_deck(client)
    other = new_deck(client, "Travel")
    card = add_card(
        client, food["id"], reading="すし", notes="Usually raw fish", example="寿司が好きです。",
        tags=["food"],
    )  # fmt: skip
    assert (
        card["own"] is True and card["deck"] == food["id"] and card["notes"] == "Usually raw fish"
    )
    assert card["example"] == "寿司が好きです。" and card["tags"] == ["food"]
    edited = client.patch(
        f"/api/deck-cards/{card['id']}/", {"back": "sushi (rice dish)"}, format="json"
    )
    assert edited.data["meaning"] == "sushi (rice dish)"
    found = client.get(f"/api/decks/{food['id']}/cards/", {"q": "rice"}).data["cards"]
    assert [c["id"] for c in found] == [card["id"]]
    assert client.get(f"/api/decks/{food['id']}/cards/", {"tag": "food"}).data["cards"]
    assert client.get(f"/api/decks/{food['id']}/cards/", {"state": "review"}).data["cards"] == []
    moved = client.patch(f"/api/deck-cards/{card['id']}/", {"deck": other["id"]}, format="json")
    assert moved.data["deck"] == other["id"]
    assert client.delete(f"/api/deck-cards/{card['id']}/").status_code == 204
    assert client.get(f"/api/decks/{other['id']}/cards/").data["cards"] == []


def test_FR_FSRS_15_course_words_cannot_be_rewritten(client_for):
    client, user_id = learner(client_for)
    item = Item.objects.create(
        kind=Item.Kind.VOCAB, level="N5", key="本|ほん", sequence=1, source="t", licence="t",
        content={"expression": "本", "reading": "ほん", "meaning": "book"},
    )  # fmt: skip
    card = Card.objects.create(user_id=user_id, item=item, due=timezone.now())
    response = client.patch(f"/api/deck-cards/{card.pk}/", {"back": "rewritten"}, format="json")
    assert response.status_code == 400
    assert (
        client.patch(f"/api/deck-cards/{card.pk}/", {"tags": ["mine"]}, format="json").status_code
        == 200
    )


def test_FR_FSRS_15_multilingual_text_is_kept_exactly(client_for):
    client, _ = learner(client_for)
    deck = new_deck(client)
    card = add_card(
        client, deck["id"], front="ありがとうございます 🙏", back="thank you — très poli"
    )
    assert (
        card["expression"] == "ありがとうございます 🙏"
        and card["meaning"] == "thank you — très poli"
    )


# --- FR-FSRS-16 sessions ----------------------------------------------------------------------
def test_FR_FSRS_16_session_puts_overdue_reviews_first_and_respects_the_new_card_limit(client_for):
    client, user_id = learner(client_for)
    deck = new_deck(client)
    assert (
        client.put("/api/decks/ja/settings/", {"new_per_day": 3}, format="json").status_code == 200
    )
    ids = [add_card(client, deck["id"], front=f"語{i}", back=f"w{i}")["id"] for i in range(6)]
    now = timezone.now()
    # Two cards already learnt: one very overdue, one slightly overdue.
    for card_id, days in ((ids[0], 1), (ids[1], 9)):
        Card.objects.filter(pk=card_id).update(
            state=Card.State.REVIEW, stability=5, difficulty=5,
            last_review=now - timedelta(days=20), due=now - timedelta(days=days),
        )  # fmt: skip
    session = client.get(f"/api/decks/{deck['id']}/session/").data
    order = [c["id"] for c in session["cards"]]
    assert order[:2] == [ids[1], ids[0]]  # most overdue first
    assert session["parts"] == {"review": 2, "learning": 0, "new": 3}  # 4 new, limit 3
    assert session["total"] == 5 and all(c["preview"] for c in session["cards"])


def test_FR_FSRS_16_ratings_update_the_counts_and_history(client_for):
    client, _ = learner(client_for)
    deck = new_deck(client)
    first = add_card(client, deck["id"])
    second = add_card(client, deck["id"], front="水", back="water")
    rate(client, first["id"], 4)  # Easy
    rate(client, second["id"], 1)  # Again: stays in learning
    counts = client.get(f"/api/decks/{deck['id']}/").data["counts"]
    assert counts["new"] == 0 and counts["studied_today"] == 2
    assert counts["learning"] + counts["review"] == 2
    assert ReviewLog.objects.filter(card_id__in=[first["id"], second["id"]]).count() == 2
    # The Again card comes back in this session (learning step), the Easy one does not.
    again = client.get(f"/api/decks/{deck['id']}/session/").data["cards"]
    assert [c["id"] for c in again] == [second["id"]]


def test_FR_FSRS_17_stats_report_reviews_activity_and_progress(client_for):
    client, _ = learner(client_for)
    deck = new_deck(client)
    card = add_card(client, deck["id"])
    rate(client, card["id"], 1)
    stats = client.get(f"/api/decks/{deck['id']}/stats/").data
    assert stats["reviews_total"] == 1 and stats["again_total"] == 1
    assert len(stats["activity"]) == 14 and stats["activity"][-1]["reviews"] == 1
    assert 0 <= stats["deck"]["counts"]["progress"] <= 1


def test_FR_FSRS_14_course_deck_holds_the_course_cards(client_for):
    client, user_id = learner(client_for)
    Item.objects.create(
        kind=Item.Kind.VOCAB, level="N5", key="猫|ねこ", sequence=1, source="t", licence="t",
        content={"expression": "猫", "reading": "ねこ", "meaning": "cat"},
    )  # fmt: skip
    session = client.get("/api/decks/0/session/").data  # introduces today's new course words
    assert session["deck"]["builtin"] is True
    assert [c["expression"] for c in session["cards"]] == ["猫"]
    assert Deck.objects.filter(user_id=user_id).count() == 0


def test_FR_FSRS_15_own_card_in_the_course_deck_is_studied_first_not_last(client_for):
    """A card written into the course deck must not sit behind the course words (14 Dec)."""
    client, _ = learner(client_for)
    for i in range(3):
        Item.objects.create(
            kind=Item.Kind.VOCAB, level="N5", key=f"c{i}", sequence=i + 1, source="t", licence="t",
            content={"expression": f"コース{i}", "reading": "", "meaning": f"course {i}"},
        )  # fmt: skip
    client.put("/api/decks/ja/settings/", {"new_per_day": 1}, format="json")
    client.get("/api/decks/0/session/")  # introduces today's course word(s)
    own = add_card(client, 0, front="自分", back="mine")
    session = client.get("/api/decks/0/session/").data
    assert session["cards"][0]["id"] == own["id"]
    assert "自分" in [c["expression"] for c in session["cards"]]


def test_FR_FSRS_15_own_cards_do_not_use_up_the_days_course_word_slots(client_for):
    client, _ = learner(client_for)
    for i in range(3):
        Item.objects.create(
            kind=Item.Kind.VOCAB, level="N5", key=f"d{i}", sequence=i + 1, source="t", licence="t",
            content={"expression": f"語{i}", "reading": "", "meaning": f"w {i}"},
        )  # fmt: skip
    client.put("/api/decks/ja/settings/", {"new_per_day": 2}, format="json")
    deck = new_deck(client)
    add_card(client, deck["id"], front="自分1", back="a")
    add_card(client, deck["id"], front="自分2", back="b")
    session = client.get("/api/decks/0/session/").data
    assert sum(1 for c in session["cards"] if c["expression"].startswith("語")) == 2

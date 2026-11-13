"""Card types and sentence mining (FR-FSRS-13, FR-READ-01; Could, DRAFT; ADR-013)."""

import uuid

import pytest

from accounts.models import Profile
from learning.models import Card, DeckSettings, Item
from learning.reading import sample_texts, sentence_around
from learning.scheduling import introduce_new_cards
from learning.templates import templates_for

pytestmark = pytest.mark.django_db


def items(n, level="N5", sentence=None):
    return [
        Item.objects.create(
            kind=Item.Kind.VOCAB, level=level, key=f"w{i}", sequence=i, source="t", licence="t",
            content={"expression": f"語{i}", "reading": "ご", "meaning": f"m{i}",
                     **({"sentence": sentence} if sentence else {})},
        )
        for i in range(n)
    ]  # fmt: skip


def japanese_client(client_for, user_id=None):
    user_id = user_id or uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    return client, Profile.objects.get(user_id=user_id)


# --- FR-FSRS-13 card types --------------------------------------------------------------------
def test_FR_FSRS_13_new_words_get_the_extra_card_types_the_deck_asks_for():
    items(2)
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    DeckSettings.objects.create(user=profile, language="ja", card_types=["reverse", "listening"])
    introduce_new_cards(profile)
    templates = sorted(Card.objects.filter(user=profile).values_list("template", flat=True))
    assert templates == [
        "listening",
        "listening",
        "recognition",
        "recognition",
        "reverse",
        "reverse",
    ]


def test_FR_FSRS_13_by_default_only_recognition_cards():
    items(3)
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    introduce_new_cards(profile)
    assert set(Card.objects.filter(user=profile).values_list("template", flat=True)) == {
        "recognition"
    }


def test_FR_FSRS_13_cloze_needs_a_context_sentence():
    plain, with_sentence = items(1)[0], items(1, level="N4", sentence="語0を見ました")[0]
    assert templates_for(plain, ["cloze", "reverse"]) == ["reverse"]
    assert templates_for(with_sentence, ["cloze"]) == ["cloze"]


def test_FR_FSRS_13_each_template_is_scheduled_on_its_own(client_for):
    client, profile = japanese_client(client_for)
    DeckSettings.objects.create(user=profile, language="ja", card_types=["reverse"], new_per_day=1)
    items(1)
    queue = client.get("/api/reviews/due/").data["cards"]
    assert sorted(c["template"] for c in queue) == ["recognition", "reverse"]
    first = queue[0]["id"]
    client.post("/api/reviews/", {"card_id": first, "rating": 4}, format="json")
    after = {c["id"] for c in client.get("/api/reviews/due/").data["cards"]}
    assert first not in after and len(after) == 1


# --- FR-READ-01 reading and mining -------------------------------------------------------------
def test_FR_READ_01_every_language_has_graded_sample_texts():
    for language in ("ja", "ko", "zh", "en"):
        texts = sample_texts(language)
        assert len(texts) >= 3 and all(t["text"] and t["title"] for t in texts)


def test_FR_READ_01_tokens_mark_words_the_learner_already_knows(client_for):
    client, profile = japanese_client(client_for)
    item = Item.objects.create(
        kind=Item.Kind.VOCAB, level="N5", key="学校|がっこう", sequence=0, source="t", licence="t",
        content={"expression": "学校", "reading": "がっこう", "meaning": "school"},
    )  # fmt: skip
    Card.objects.create(user=profile, item=item, state=1, step=0, due=profile.created_at)
    data = client.post(
        "/api/read/tokens/", {"text": "学校へ行きます。\n本を読みます。"}, format="json"
    ).data
    assert len(data["lines"]) == 2
    flat = {t["surface"]: t for line in data["lines"] for t in line}
    assert flat["学校"]["known"] is True
    assert flat["本"]["known"] is False and data["unknown"] >= 1


def test_FR_READ_01_mining_makes_a_recognition_and_a_cloze_card_with_context(client_for):
    client, profile = japanese_client(client_for)
    text = "日曜日に公園へ行きました。写真をたくさん撮りました。"
    response = client.post(
        "/api/cards/from-sentence/",
        {"expression": "写真", "reading": "しゃしん", "meaning": "photo", "sentence": text},
        format="json",
    )
    assert response.status_code == 201
    cards = {c["template"]: c for c in response.data["cards"]}
    assert set(cards) == {"recognition", "cloze"}
    assert cards["cloze"]["sentence"] == "写真をたくさん撮りました。"  # only its own sentence
    item = Item.objects.get(key="mined:写真|しゃしん")
    assert item.added_by_id == profile.user_id and "mined" in item.content["tags"]
    again = client.post(
        "/api/cards/from-sentence/",
        {"expression": "写真", "reading": "しゃしん", "sentence": text},
        format="json",
    )
    assert again.status_code == 200  # idempotent


def test_FR_READ_01_mined_word_must_be_in_the_sentence_and_the_language(client_for):
    client, _ = japanese_client(client_for)
    missing = client.post(
        "/api/cards/from-sentence/", {"expression": "犬", "sentence": "猫がいます。"}, format="json"
    )
    assert missing.status_code == 400
    english = client.post(
        "/api/cards/from-sentence/", {"expression": "dog", "sentence": "dog"}, format="json"
    )
    assert english.status_code == 400


def test_FR_READ_01_mined_notes_are_private(client_for):
    alice, _ = japanese_client(client_for)
    alice.post(
        "/api/cards/from-sentence/",
        {"expression": "写真", "sentence": "写真を撮りました。"},
        format="json",
    )
    bob_id = uuid.uuid4()
    bob, bob_profile = japanese_client(client_for, bob_id)
    introduce_new_cards(bob_profile)
    assert not Card.objects.filter(user=bob_profile, item__key__startswith="mined:").exists()
    tokens = bob.post("/api/read/tokens/", {"text": "写真を撮りました。"}, format="json").data
    assert all(not t["known"] for line in tokens["lines"] for t in line)


def test_FR_READ_01_sentence_is_the_one_containing_the_word():
    text = "I eat bread. Then I take the bus to school. In the evening I read."
    assert sentence_around(text, "bus") == "Then I take the bus to school."


def test_FR_READ_01_texts_follow_the_current_language(client_for):
    client = client_for(uuid.uuid4())
    client.patch("/api/me/", {"target_language": "ko", "level": "K1"}, format="json")
    titles = [t["title"] for t in client.get("/api/read/texts/").data["texts"]]
    assert "저의 하루" in titles

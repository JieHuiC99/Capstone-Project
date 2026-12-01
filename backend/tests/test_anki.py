"""Anki-style FSRS depth (FR-FSRS-07..12, FR-DASH-04; Could, DRAFT; ADR-013)."""

import io
import sqlite3
import tempfile
import uuid
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from accounts.models import Profile
from learning import anki_import
from learning.decks import deck_for, preview, scheduler_from
from learning.models import Card, DeckSettings, Item, ReviewLog
from learning.scheduling import apply_rating, introduce_new_cards

pytestmark = pytest.mark.django_db
NOW = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)
AGAIN, HARD, GOOD, EASY = 1, 2, 3, 4


def items(n, level="N5"):
    return [
        Item.objects.create(
            kind=Item.Kind.VOCAB, level=level, key=f"w{i}", sequence=i, source="t", licence="t",
            content={"expression": f"語{i}", "reading": "ご", "meaning": f"word {i}"},
        )
        for i in range(n)
    ]  # fmt: skip


def learner(**extra):
    return Profile.objects.create(user_id=uuid.uuid4(), level="N5", **extra)


def reviewed_card(profile, item, days_ago=10):
    """A Review-state card last seen ``days_ago`` days ago."""
    real_now = datetime.now(UTC)  # the server compares due dates with the real clock
    return Card.objects.create(
        user=profile, item=item, state=Card.State.REVIEW, step=None, stability=8.0,
        difficulty=5.0, due=real_now - timedelta(days=1),
        last_review=real_now - timedelta(days=days_ago),
    )  # fmt: skip


# --- FR-FSRS-07 deck options -----------------------------------------------------------------
def test_FR_FSRS_07_new_cards_per_day_follows_the_deck(settings):
    items(30)
    profile = learner()
    DeckSettings.objects.create(user=profile, language="ja", new_per_day=4)
    now = datetime.now(UTC)  # cards are stamped with the real creation time
    assert introduce_new_cards(profile, now) == 4
    assert introduce_new_cards(profile, now) == 0  # same local day


def test_FR_FSRS_07_new_cards_day_is_the_learners_local_day():
    from zoneinfo import ZoneInfo

    items(30)
    profile = learner()
    DeckSettings.objects.create(user=profile, language="ja", new_per_day=3)
    kl = ZoneInfo("Asia/Kuala_Lumpur")  # UTC+8
    late_evening = datetime(2026, 11, 20, 15, 30, tzinfo=UTC)  # 23:30 in KL
    after_midnight = datetime(2026, 11, 20, 16, 30, tzinfo=UTC)  # 00:30 next day in KL
    assert introduce_new_cards(profile, late_evening, kl) == 3
    Card.objects.filter(user=profile).update(created_at=late_evening)
    assert introduce_new_cards(profile, after_midnight, kl) == 3  # a new local day


def test_FR_FSRS_07_steps_and_retention_reach_the_scheduler():
    profile = learner()
    deck = DeckSettings(user=profile, language="ja", learning_steps=[2, 30], desired_retention=0.85)
    scheduler = scheduler_from(profile, deck, fuzzing=False)
    assert scheduler.desired_retention == 0.85
    assert [s.total_seconds() for s in scheduler.learning_steps] == [120, 1800]


def test_FR_FSRS_07_settings_api_validates_and_is_per_learner(client_for):
    alice = client_for(uuid.uuid4())
    alice.patch("/api/me/", {"level": "N5"}, format="json")
    defaults = alice.get("/api/decks/ja/settings/").data
    assert defaults["new_per_day"] == 10 and defaults["leech_threshold"] == 8
    saved = alice.put(
        "/api/decks/ja/settings/", {"new_per_day": 15, "learning_steps": [1, 10, 60]}, format="json"
    )
    assert saved.status_code == 200 and saved.data["new_per_day"] == 15
    bad = alice.put("/api/decks/ja/settings/", {"learning_steps": [0]}, format="json")
    assert bad.status_code == 400
    assert (
        alice.put("/api/decks/ja/settings/", {"desired_retention": 0.99}, format="json").status_code
        == 400
    )
    assert alice.get("/api/decks/xx/settings/").status_code == 404
    bob = client_for(uuid.uuid4())
    assert bob.get("/api/decks/ja/settings/").data["new_per_day"] == 10  # Alice's isn't Bob's


def test_FR_FSRS_07_reviews_per_day_cap_leaves_learning_cards(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    profile = Profile.objects.get(user_id=user_id)
    bank = items(6)
    for item in bank[:4]:
        reviewed_card(profile, item)
    Card.objects.create(
        user=profile,
        item=bank[4],
        state=Card.State.LEARNING,
        step=0,
        due=datetime.now(UTC) - timedelta(hours=1),
    )
    DeckSettings.objects.create(user=profile, language="ja", max_reviews_per_day=2, new_per_day=0)
    queue = client.get("/api/reviews/due/").data
    states = sorted(c["state"] for c in queue["cards"])
    assert states == [1, 2, 2]  # 2 reviews (the cap) + the learning card
    assert queue["due_count"] == 3


# --- FR-FSRS-08 interval preview -------------------------------------------------------------
def test_FR_FSRS_08_queue_cards_carry_an_exact_preview_per_rating(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    profile = Profile.objects.get(user_id=user_id)
    reviewed_card(profile, items(1)[0])
    DeckSettings.objects.create(user=profile, language="ja", new_per_day=0)
    card = client.get("/api/reviews/due/").data["cards"][0]
    due = {int(k): datetime.fromisoformat(v) for k, v in card["preview"].items()}
    assert due[1] < due[2] <= due[3] < due[4]  # Again soonest, Easy latest


def test_FR_FSRS_08_preview_matches_the_real_rating(settings):
    settings.FSRS_ENABLE_FUZZING = False
    profile = learner()
    card = reviewed_card(profile, items(1)[0])
    # Same clock as reviewed_card (the real one): with the fixed NOW, the card's last review
    # (10 days before today) fell after NOW from 1 Dec, and apply_rating rightly moved the
    # rating time forward while the preview did not.
    now = datetime.now(UTC)
    expected = preview(card, scheduler_from(profile, deck_for(profile), fuzzing=False), now)[GOOD]
    rated, _ = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=GOOD, now=now)
    assert rated.due.isoformat() == expected


# --- FR-FSRS-09 browser, card info, actions --------------------------------------------------
def test_FR_FSRS_09_browser_searches_and_filters_own_cards_only(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    profile = Profile.objects.get(user_id=user_id)
    bank = items(3)
    reviewed_card(profile, bank[0])
    Card.objects.create(
        user=profile, item=bank[1], state=1, step=0, due=NOW, tags=["leech"], suspended=True
    )
    other = learner()
    reviewed_card(other, bank[2])
    everything = client.get("/api/cards/").data
    assert everything["count"] == 2 and everything["tags"] == ["leech"]
    assert client.get("/api/cards/", {"q": "word 0"}).data["count"] == 1
    assert client.get("/api/cards/", {"tag": "leech"}).data["count"] == 1
    assert client.get("/api/cards/", {"suspended": "1"}).data["count"] == 1
    assert client.get("/api/cards/", {"state": "review"}).data["count"] == 1


def test_FR_FSRS_09_card_info_has_history_and_a_falling_forgetting_curve(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    profile = Profile.objects.create(user_id=user_id, level="N5")
    card = reviewed_card(profile, items(1)[0])
    apply_rating(user_id=user_id, card_id=card.pk, rating=GOOD, now=datetime.now(UTC))
    info = client.get(f"/api/cards/{card.pk}/").data
    assert info["reviews"] == 1 and info["history"][0]["rating"] == GOOD
    recalls = [p["recall"] for p in info["curve"]]
    assert recalls[0] >= recalls[-1] and all(0 <= r <= 1 for r in recalls)
    assert client_for(uuid.uuid4()).get(f"/api/cards/{card.pk}/").status_code == 404


def test_FR_FSRS_09_suspend_bury_and_reset(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    profile = Profile.objects.get(user_id=user_id)
    DeckSettings.objects.create(user=profile, language="ja", new_per_day=0)
    card = reviewed_card(profile, items(1)[0])
    url = f"/api/cards/{card.pk}/action/"
    assert client.post(url, {"action": "suspend"}, format="json").data["card"]["suspended"] is True
    assert client.get("/api/reviews/due/").data["due_count"] == 0
    client.post(url, {"action": "unsuspend"}, format="json")
    client.post(url, {"action": "bury", "tz": "Asia/Kuala_Lumpur"}, format="json")
    assert client.get("/api/reviews/due/").data["due_count"] == 0  # buried until tomorrow
    client.post(url, {"action": "unbury"}, format="json")
    reset = client.post(url, {"action": "reset"}, format="json").data["card"]
    assert reset["state"] == 1 and reset["last_review"] is None
    assert (
        client_for(uuid.uuid4()).post(url, {"action": "suspend"}, format="json").status_code == 404
    )


# --- FR-FSRS-10 leeches -----------------------------------------------------------------------
def test_FR_FSRS_10_a_card_forgotten_at_the_threshold_is_suspended_as_a_leech():
    profile = learner()
    DeckSettings.objects.create(user=profile, language="ja", leech_threshold=2)
    card = reviewed_card(profile, items(1)[0])
    now = datetime.now(UTC)  # same clock as reviewed_card
    card, _ = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=AGAIN, now=now)
    assert card.lapses == 1 and not card.suspended and not card.became_leech
    Card.objects.filter(pk=card.pk).update(state=Card.State.REVIEW)  # relearned meanwhile
    card, _ = apply_rating(
        user_id=profile.user_id, card_id=card.pk, rating=AGAIN, now=now + timedelta(days=3)
    )
    assert card.lapses == 2 and card.suspended and card.became_leech and "leech" in card.tags


def test_FR_FSRS_10_learning_card_failures_are_not_lapses():
    profile = learner()
    item = items(1)[0]
    card = Card.objects.create(user=profile, item=item, state=1, step=0, due=NOW)
    card, _ = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=AGAIN, now=NOW)
    assert card.lapses == 0


# --- FR-FSRS-11 custom study ------------------------------------------------------------------
def test_FR_FSRS_11_custom_study_modes(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    profile = Profile.objects.get(user_id=user_id)
    DeckSettings.objects.create(user=profile, language="ja", new_per_day=0)
    bank = items(8)
    soon = reviewed_card(profile, bank[0])
    Card.objects.filter(pk=soon.pk).update(due=datetime.now(UTC) + timedelta(days=2))
    forgotten = reviewed_card(profile, bank[1])
    ReviewLog.objects.create(
        user=profile, card=forgotten, rating=1, reviewed_at=datetime.now(UTC) - timedelta(days=1),
        state_before=2, state_after=3, stability_after=1, difficulty_after=5,
        due_after=datetime.now(UTC), scheduler_version="t",
    )  # fmt: skip
    ahead = client.post("/api/study/custom/", {"mode": "ahead", "days": 3}, format="json").data
    assert [c["id"] for c in ahead["cards"]] == [soon.pk] and ahead["cards"][0]["preview"]
    lost = client.post("/api/study/custom/", {"mode": "forgotten", "days": 7}, format="json").data
    assert [c["id"] for c in lost["cards"]] == [forgotten.pk]
    extra = client.post("/api/study/custom/", {"mode": "new", "limit": 3}, format="json").data
    assert extra["count"] == 3


# --- FR-FSRS-12 import and export -------------------------------------------------------------
def make_apkg(notes: list[tuple[str, list[str]]], name="collection.anki2") -> bytes:
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "c.sqlite"
        connection = sqlite3.connect(path)
        connection.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY, guid TEXT, flds TEXT)")
        connection.executemany(
            "INSERT INTO notes (guid, flds) VALUES (?, ?)",
            [(guid, "\x1f".join(fields)) for guid, fields in notes],
        )
        connection.commit()
        connection.close()
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.write(path, name)
            archive.writestr("media", "{}")
        return buffer.getvalue()


def test_FR_FSRS_12_apkg_notes_are_read_with_html_stripped():
    data = make_apkg(
        [("g1", ["<b>犬</b>", "dog<br>animal", "いぬ"]), ("g2", ["猫", "cat [sound:a.mp3]"])]
    )
    notes = anki_import.read_file("deck.apkg", data)
    assert [(n.expression, n.meaning, n.reading) for n in notes] == [
        ("犬", "dog animal", "いぬ"),
        ("猫", "cat", ""),
    ]


def test_FR_FSRS_12_new_compressed_anki_format_gets_a_clear_message():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("collection.anki21b", b"zstd")
    with pytest.raises(anki_import.ImportProblem, match="older Anki versions"):
        anki_import.read_file("deck.apkg", buffer.getvalue())


def test_FR_FSRS_12_csv_with_anki_header_lines():
    data = "#separator:tab\n#html:false\n犬\tdog\tいぬ\n猫\tcat\n".encode()
    notes = anki_import.read_file("deck.txt", data)
    assert [n.expression for n in notes] == ["犬", "猫"]


def test_FR_FSRS_12_import_is_private_paced_and_idempotent(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    profile = Profile.objects.get(user_id=user_id)
    DeckSettings.objects.create(user=profile, language="ja", new_per_day=2)
    upload = SimpleUploadedFile(
        "mine.apkg", make_apkg([(f"g{i}", [f"語{i}", f"m{i}"]) for i in range(5)])
    )
    first = client.post("/api/import/", {"file": upload}, format="multipart")
    assert first.status_code == 201 and first.data["created"] == 5
    again = client.post(
        "/api/import/",
        {
            "file": SimpleUploadedFile(
                "mine.apkg", make_apkg([(f"g{i}", [f"語{i}", f"m{i}"]) for i in range(5)])
            )
        },
        format="multipart",
    )
    assert again.data["created"] == 0 and again.data["already_imported"] == 5
    queue = client.get("/api/reviews/due/").data
    assert len(queue["cards"]) == 2  # introduced at the deck's new-cards-per-day pace
    assert all("import:mine.apkg" in c["tags"] for c in queue["cards"])
    other = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    introduce_new_cards(other)
    assert not Card.objects.filter(user=other).exists()  # another learner never gets them


def test_FR_FSRS_12_export_lists_only_the_callers_cards(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    profile = Profile.objects.create(user_id=user_id, level="N5")
    bank = items(2)
    reviewed_card(profile, bank[0])
    reviewed_card(learner(), bank[1])
    response = client.get("/api/export/cards.csv")
    lines = response.content.decode().strip().splitlines()
    assert response["Content-Type"].startswith("text/csv")
    assert len(lines) == 2 and lines[1].startswith("語0")


def test_FR_FSRS_12_bad_files_are_rejected(client_for):
    client = client_for(uuid.uuid4())
    bad = client.post(
        "/api/import/", {"file": SimpleUploadedFile("x.pdf", b"%PDF")}, format="multipart"
    )
    assert bad.status_code == 400
    assert client.post("/api/import/", {}, format="multipart").status_code == 400


# --- FR-DASH-04 heatmap -----------------------------------------------------------------------
def test_FR_DASH_04_heatmap_counts_local_days_and_streaks(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    profile = Profile.objects.create(user_id=user_id, level="N5")
    card = reviewed_card(profile, items(1)[0])
    today = datetime.now(UTC)
    for days_ago in (0, 1, 2, 5):
        ReviewLog.objects.create(
            user=profile, card=card, rating=3, reviewed_at=today - timedelta(days=days_ago),
            state_before=2, state_after=2, stability_after=5, difficulty_after=5,
            due_after=today, scheduler_version="t",
        )  # fmt: skip
    data = client.get("/api/stats/heatmap/", {"days": 30, "tz": "UTC"}).data
    assert len(data["days"]) == 30 and data["total_reviews"] == 4
    assert data["current_streak"] == 3 and data["longest_streak"] == 3 and data["active_days"] == 4
    assert client_for(uuid.uuid4()).get("/api/stats/heatmap/").data["total_reviews"] == 0

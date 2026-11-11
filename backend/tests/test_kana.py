"""Hiragana and katakana for complete beginners (FR-CONT-02, Could, DRAFT)."""

import json
import uuid
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

import pytest
from django.conf import settings
from django.core.management import call_command

from accounts.models import Profile
from dashboard import stats
from learning.models import Card, Item
from learning.scheduling import introduce_new_cards

DATA = Path(settings.BASE_DIR) / "learning" / "data" / "kana.json"
KANA = json.loads(DATA.read_text(encoding="utf-8"))["kana"]
NOW = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)


def test_FR_CONT_02_counts_per_script_and_group():
    counts = Counter((k["script"], k["group"]) for k in KANA)
    for script in ("hiragana", "katakana"):
        assert counts[(script, "basic")] == 46
        assert counts[(script, "dakuten")] == 25
        assert counts[(script, "yoon")] == 33
    assert len(KANA) == 208


def test_FR_CONT_02_characters_are_unique_per_script():
    assert len({(k["script"], k["char"]) for k in KANA}) == len(KANA)


@pytest.mark.parametrize(
    ("char", "romaji"),
    [("し", "shi"), ("ち", "chi"), ("つ", "tsu"), ("ふ", "fu"), ("を", "o"), ("ん", "n"),
     ("じゃ", "ja"), ("しょ", "sho"), ("ヲ", "o"), ("ツ", "tsu"), ("キャ", "kya"), ("ぱ", "pa")],
)  # fmt: skip
def test_FR_CONT_02_hepburn_romaji(char, romaji):
    assert next(k for k in KANA if k["char"] == char)["romaji"] == romaji


def test_FR_CONT_02_teaching_order_is_hiragana_basic_first():
    ordered = sorted(KANA, key=lambda k: k["order"])
    assert [k["char"] for k in ordered[:5]] == ["あ", "い", "う", "え", "お"]
    first_katakana = next(i for i, k in enumerate(ordered) if k["script"] == "katakana")
    assert all(k["script"] == "hiragana" for k in ordered[:first_katakana])
    assert ordered[first_katakana]["char"] == "ア"


@pytest.mark.django_db
def test_FR_CONT_02_seed_is_idempotent():
    call_command("seed_kana")
    call_command("seed_kana")
    assert Item.objects.filter(kind=Item.Kind.KANA).count() == 208


@pytest.fixture
def seeded(db):
    call_command("seed_kana")
    for i in range(5):  # a few vocabulary items
        Item.objects.create(
            level="N5", key=f"v{i}|v{i}", sequence=i, source="t", licence="t",
            content={"expression": f"v{i}", "reading": f"v{i}", "meaning": "m"},
        )  # fmt: skip


@pytest.mark.django_db
def test_FR_CONT_02_kana_only_for_learners_who_choose_it(seeded, settings):
    settings.FSRS_NEW_CARDS_PER_DAY = 10
    regular = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    introduce_new_cards(regular, NOW)
    assert not Card.objects.filter(user=regular, item__kind=Item.Kind.KANA).exists()
    assert Card.objects.filter(user=regular).count() == 5  # only the vocabulary


@pytest.mark.django_db
def test_FR_CONT_02_beginners_get_kana_first_in_order(seeded, settings):
    settings.FSRS_NEW_CARDS_PER_DAY = 10
    beginner = Profile.objects.create(user_id=uuid.uuid4(), level="N5", study_kana=True)

    introduce_new_cards(beginner, NOW)

    chars = list(
        Card.objects.filter(user=beginner)
        .order_by("item__sequence")
        .values_list("item__content__char", flat=True)
    )
    assert chars == ["あ", "い", "う", "え", "お", "か", "き", "く", "け", "こ"]


@pytest.mark.django_db
def test_FR_CONT_02_kana_do_not_count_as_jlpt_coverage(seeded):
    beginner = Profile.objects.create(user_id=uuid.uuid4(), level="N5", study_kana=True)
    assert stats.coverage(beginner.pk, "N5")["items"] == 5


@pytest.mark.django_db
def test_FR_CONT_02_profile_choice_can_be_changed(client_for):
    client = client_for(uuid.uuid4())
    assert client.get("/api/me/").data["study_kana"] is False
    assert client.patch("/api/me/", {"study_kana": True}, format="json").data["study_kana"] is True


@pytest.mark.django_db
def test_FR_CONT_02_chart_shows_the_callers_progress_only(client_for, seeded, settings):
    settings.FSRS_NEW_CARDS_PER_DAY = 3
    alice = Profile.objects.create(user_id=uuid.uuid4(), level="N5", study_kana=True)
    introduce_new_cards(alice, NOW)

    mine = client_for(alice.pk).get("/api/kana/").data["kana"]
    theirs = client_for(uuid.uuid4()).get("/api/kana/").data["kana"]

    assert len(mine) == 208 and mine[0]["char"] == "あ"
    assert [k["state"] is not None for k in mine[:4]] == [True, True, True, False]
    assert all(k["state"] is None for k in theirs)


@pytest.mark.django_db
def test_FR_CONT_02_review_card_carries_kana_details(client_for, seeded, settings):
    settings.FSRS_NEW_CARDS_PER_DAY = 1
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5", "study_kana": True}, format="json")

    card = client.get("/api/reviews/due/").data["cards"][0]

    assert card["kind"] == "kana" and card["expression"] == "あ"
    assert card["kana"]["romaji"] == "a" and card["kana"]["example"]["word"] == "あめ"


@pytest.mark.django_db
def test_NFR_SEC_01_kana_chart_requires_token(api_client):
    assert api_client.get("/api/kana/").status_code == 401

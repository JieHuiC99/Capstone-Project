"""Hiragana and katakana for complete beginners (FR-CONT-02, FR-CONT-03; Could, DRAFT)."""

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
from learning import kana_lessons
from learning.models import Card, Item
from learning.scheduling import introduce_new_cards

DATA = Path(settings.BASE_DIR) / "learning" / "data"
KANA = json.loads((DATA / "kana.json").read_text(encoding="utf-8"))["kana"]
LESSONS = json.loads((DATA / "kana_lessons.json").read_text(encoding="utf-8"))["lessons"]
NOW = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)


def test_FR_CONT_02_counts_per_script_and_group():
    counts = Counter((k["script"], k["group"]) for k in KANA)
    for script in ("hiragana", "katakana"):
        assert counts[(script, "basic")] == 46
        assert counts[(script, "dakuten")] == 25
        assert counts[(script, "yoon")] == 33
    assert counts[("hiragana", "extra")] == 1  # small っ
    assert counts[("katakana", "extra")] == 2  # small ッ and long ー
    assert len(KANA) == 211


def test_FR_CONT_02_characters_are_unique_per_script():
    assert len({(k["script"], k["char"]) for k in KANA}) == len(KANA)


def test_FR_CONT_02_every_basic_kana_has_a_memory_hint():
    assert all(k["hint"] for k in KANA if k["group"] in ("basic", "extra"))


@pytest.mark.parametrize(
    ("char", "romaji"),
    [("し", "shi"), ("ち", "chi"), ("つ", "tsu"), ("ふ", "fu"), ("を", "o"), ("ん", "n"),
     ("じゃ", "ja"), ("しょ", "sho"), ("ヲ", "o"), ("ツ", "tsu"), ("キャ", "kya"), ("ぱ", "pa")],
)  # fmt: skip
def test_FR_CONT_02_hepburn_romaji(char, romaji):
    assert next(k for k in KANA if k["char"] == char)["romaji"] == romaji


def test_FR_CONT_02_teaching_order_is_hiragana_first():
    ordered = sorted(KANA, key=lambda k: k["order"])
    assert [k["char"] for k in ordered[:5]] == ["あ", "い", "う", "え", "お"]
    first_katakana = next(i for i, k in enumerate(ordered) if k["script"] == "katakana")
    assert all(k["script"] == "hiragana" for k in ordered[:first_katakana])
    assert ordered[first_katakana]["char"] == "ア"


# ---------------------------------------------------------------------------
# Lessons (FR-CONT-03)
# ---------------------------------------------------------------------------


def test_FR_CONT_03_every_kana_is_in_exactly_one_lesson():
    taught = Counter((lesson["script"], c) for lesson in LESSONS for c in lesson["kana"])
    assert set(taught) == {(k["script"], k["char"]) for k in KANA}
    assert max(taught.values()) == 1


def test_FR_CONT_03_lessons_start_with_the_vowels_and_alternate_scripts_in_blocks():
    assert len(LESSONS) == 36
    assert LESSONS[0]["kana"] == ["あ", "い", "う", "え", "お"]
    scripts = [lesson["script"] for lesson in LESSONS]
    assert scripts == ["hiragana"] * 18 + ["katakana"] * 18


@pytest.fixture
def seeded(db):
    call_command("seed_kana")
    for i in range(5):  # a few vocabulary items
        Item.objects.create(
            level="N5", key=f"v{i}|v{i}", sequence=i, source="t", licence="t",
            content={"expression": f"v{i}", "reading": f"v{i}", "meaning": "m"},
        )  # fmt: skip


@pytest.mark.django_db
def test_FR_CONT_02_seed_is_idempotent():
    call_command("seed_kana")
    call_command("seed_kana")
    assert Item.objects.filter(kind=Item.Kind.KANA).count() == 211


@pytest.mark.django_db
def test_FR_CONT_03_kana_never_appear_in_review_without_a_lesson(seeded, settings):
    settings.FSRS_NEW_CARDS_PER_DAY = 10
    beginner = Profile.objects.create(user_id=uuid.uuid4(), level="N5", study_kana=True)
    introduce_new_cards(beginner, NOW)
    assert not Card.objects.filter(user=beginner, item__kind=Item.Kind.KANA).exists()
    assert Card.objects.filter(user=beginner).count() == 5  # only the vocabulary


@pytest.mark.django_db
def test_FR_CONT_03_first_lesson_available_rest_locked(client_for, seeded):
    lessons = client_for(uuid.uuid4()).get("/api/kana/lessons/").data["lessons"]
    hira = [x for x in lessons if x["script"] == "hiragana"]
    kata = [x for x in lessons if x["script"] == "katakana"]
    assert hira[0]["status"] == "available" and hira[1]["status"] == "locked"
    assert kata[0]["status"] == "available"  # katakana can be started any time
    assert hira[0]["total"] == 5 and hira[0]["learnt"] == 0


@pytest.mark.django_db
def test_FR_CONT_03_completing_a_lesson_adds_its_cards_once_and_unlocks_the_next(
    client_for, seeded
):
    client = client_for(uuid.uuid4())
    first = LESSONS[0]["id"]

    response = client.post(f"/api/kana/lessons/{first}/complete/")
    again = client.post(f"/api/kana/lessons/{first}/complete/")

    assert response.status_code == 200 and response.data["added"] == ["あ", "い", "う", "え", "お"]
    assert again.status_code == 200 and again.data["added"] == []
    lessons = client.get("/api/kana/lessons/").data["lessons"]
    assert lessons[0]["status"] == "completed" and lessons[1]["status"] == "available"


@pytest.mark.django_db
def test_FR_CONT_03_locked_lesson_cannot_be_completed(client_for, seeded):
    response = client_for(uuid.uuid4()).post(f"/api/kana/lessons/{LESSONS[1]['id']}/complete/")
    assert response.status_code == 409


@pytest.mark.django_db
def test_FR_CONT_03_unknown_lesson_is_not_found(client_for, seeded):
    assert client_for(uuid.uuid4()).post("/api/kana/lessons/nope/complete/").status_code == 404


@pytest.mark.django_db
def test_FR_CONT_03_lesson_cards_show_up_in_review_with_kana_details(client_for, seeded):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    client.post(f"/api/kana/lessons/{LESSONS[0]['id']}/complete/")

    cards = client.get("/api/reviews/due/").data["cards"]
    kana = [c for c in cards if c["kind"] == "kana"]

    assert [c["expression"] for c in kana] == ["あ", "い", "う", "え", "お"]
    assert kana[0]["kana"]["romaji"] == "a" and kana[0]["kana"]["example"]["word"] == "あめ"


@pytest.mark.django_db
def test_FR_CONT_02_kana_do_not_count_as_jlpt_coverage(seeded):
    learner = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    assert stats.coverage(learner.pk, "N5")["items"] == 5


@pytest.mark.django_db
def test_FR_CONT_02_profile_choice_can_be_changed(client_for):
    client = client_for(uuid.uuid4())
    assert client.get("/api/me/").data["study_kana"] is False
    assert client.patch("/api/me/", {"study_kana": True}, format="json").data["study_kana"] is True


@pytest.mark.django_db
def test_FR_CONT_02_chart_shows_the_callers_progress_only(client_for, seeded):
    alice = uuid.uuid4()
    kana_lessons.complete_lesson(alice, LESSONS[0]["id"])

    mine = client_for(alice).get("/api/kana/").data["kana"]
    theirs = client_for(uuid.uuid4()).get("/api/kana/").data["kana"]

    assert len(mine) == 211 and mine[0]["char"] == "あ" and mine[0]["hint"]
    assert [k["state"] is not None for k in mine[:6]] == [True] * 5 + [False]
    assert all(k["state"] is None for k in theirs)


@pytest.mark.django_db
def test_NFR_SEC_01_lesson_progress_is_per_learner(client_for, seeded):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    alice.post(f"/api/kana/lessons/{LESSONS[0]['id']}/complete/")
    assert bob.get("/api/kana/lessons/").data["lessons"][0]["status"] == "available"


@pytest.mark.django_db
def test_NFR_SEC_01_kana_endpoints_require_token(api_client):
    assert api_client.get("/api/kana/").status_code == 401
    assert api_client.get("/api/kana/lessons/").status_code == 401
    assert api_client.post(f"/api/kana/lessons/{LESSONS[0]['id']}/complete/").status_code == 401

"""Bring-your-own past papers and the exam-date planner (FR-CERT-03/04; Could, DRAFT; ADR-014)."""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest

from accounts.models import Profile
from cert import papers
from cert.models import PaperAttempt
from learning.models import Card, DeckSettings, Item
from learning.planner import plan

pytestmark = pytest.mark.django_db


def japanese(client_for, user_id=None):
    user_id = user_id or uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5"}, format="json")
    return client, Profile.objects.get(user_id=user_id)


# --- exam definitions -----------------------------------------------------------------------------
@pytest.mark.parametrize("language", ["ja", "ko", "zh", "en"])
def test_FR_CERT_03_every_language_has_official_exam_layouts_with_links(language):
    exams = papers.exams(language)
    assert exams
    for exam in exams:
        assert exam["url"].startswith("https://") and exam["sources"]
        ids = {s["id"] for s in exam["sections"]}
        assert all(s["minutes"] > 0 and s["questions"] > 0 for s in exam["sections"])
        for group in exam["scoring"]["groups"]:
            assert set(group["sections"]) <= ids
        assert sum(g["max"] for g in exam["scoring"]["groups"]) == exam["scoring"]["total_max"]


def test_FR_CERT_03_jlpt_figures_match_the_official_guideline():
    n5 = papers.exam("ja", "jlpt-n5")
    assert [s["minutes"] for s in n5["sections"]] == [20, 40, 30]
    assert n5["scoring"]["total_pass"] == 80
    assert [(g["max"], g["min"]) for g in n5["scoring"]["groups"]] == [(120, 38), (60, 19)]
    assert papers.exam("ja", "jlpt-n4")["scoring"]["total_pass"] == 90


def test_FR_CERT_03_keys_are_parsed_in_any_common_form():
    assert papers.parse_key("1 3 2 4") == papers.parse_key("1,3,2,4") == papers.parse_key("1324")
    with pytest.raises(ValueError):
        papers.parse_key("1 5 2")


def test_FR_CERT_03_marking_applies_section_minimums():
    layout = papers.exam("ja", "jlpt-n5")
    sections = [{**s, "questions": 4} for s in layout["sections"]]
    key = {s["id"]: [1, 2, 3, 4] for s in sections}
    all_right = {s["id"]: [1, 2, 3, 4] for s in sections}
    result = papers.mark(layout, sections, all_right, key)
    assert result["total"] == 180 and result["passed"] is True and not result["wrong"]
    # Perfect language knowledge but no listening: total 120 >= 80, yet listening < 19 -> fail.
    no_listening = {**all_right, "listening": [None, None, None, None]}
    failed = papers.mark(layout, sections, no_listening, key)
    assert failed["total"] == 120 and failed["passed"] is False
    assert len(failed["wrong"]) == 4 and failed["wrong"][0]["section"] == "listening"


def test_FR_CERT_03_topik_reports_the_level_reached():
    layout = papers.exam("ko", "topik-1")
    sections = [{**s, "questions": 10} for s in layout["sections"]]
    key = {s["id"]: [1] * 10 for s in sections}
    half = {s["id"]: [1] * 5 + [2] * 5 for s in sections}  # 50 + 50 = 100
    result = papers.mark(layout, sections, half, key)
    assert result["total"] == 100 and result["grade"] == "Level 1"


def test_FR_CERT_03_key_with_the_wrong_length_is_rejected():
    layout = papers.exam("zh", "hsk-1")
    with pytest.raises(ValueError, match="needs 20 answers"):
        papers.mark(layout, layout["sections"], {}, {"listening": [1] * 19, "reading": [1] * 20})


# --- the API flow --------------------------------------------------------------------------------
def test_FR_CERT_03_full_flow_stores_no_question_text(client_for):
    client, profile = japanese(client_for)
    exams = client.get("/api/papers/exams/").data["exams"]
    assert {e["id"] for e in exams} == {"jlpt-n5", "jlpt-n4"}
    started = client.post(
        "/api/papers/",
        {
            "exam": "jlpt-n5",
            "label": "Official workbook N5",
            "questions": {"vocab": 3, "grammar_reading": 3, "listening": 2},
        },
        format="json",
    )
    assert started.status_code == 201
    pid = started.data["id"]
    assert started.data["answers"] == {
        "vocab": [None] * 3,
        "grammar_reading": [None] * 3,
        "listening": [None] * 2,
    }
    saved = client.patch(
        f"/api/papers/{pid}/",
        {
            "answers": {"vocab": [1, 2, 3], "grammar_reading": [4, 4, 4], "listening": [1, 1]},
            "seconds": {"vocab": 600},
        },
        format="json",
    )
    assert saved.status_code == 200 and saved.data["seconds"]["vocab"] == 600
    marked = client.post(
        f"/api/papers/{pid}/mark/",
        {"key": {"vocab": "1 2 3", "grammar_reading": "4 4 1", "listening": "1 2"}},
        format="json",
    )
    assert marked.status_code == 200
    result = marked.data["result"]
    assert result["sections"]["grammar_reading"]["correct"] == 2 and result["estimate"] is True
    assert {(w["section"], w["question"]) for w in result["wrong"]} == {
        ("grammar_reading", 3),
        ("listening", 2),
    }
    assert client.patch(f"/api/papers/{pid}/", {"answers": {}}, format="json").status_code == 409

    note = client.post(
        f"/api/papers/{pid}/notes/",
        {"section": "listening", "question": 2, "note": "で marks the place of an action"},
        format="json",
    )
    assert note.status_code == 201
    card = Card.objects.get(pk=note.data["card_id"])
    assert card.user_id == profile.user_id and "Q2 (answer 2)" in card.item.content["meaning"]

    stored = PaperAttempt.objects.get(pk=pid)
    assert set(stored.answers) == {"vocab", "grammar_reading", "listening"}
    assert "prompt" not in str(stored.sections)  # layout only, no question text


def test_FR_CERT_03_attempts_are_private_and_exam_must_match_the_language(client_for):
    alice, _ = japanese(client_for)
    pid = alice.post("/api/papers/", {"exam": "jlpt-n5", "label": "A"}, format="json").data["id"]
    bob, _ = japanese(client_for)
    assert bob.get(f"/api/papers/{pid}/").status_code == 404
    assert bob.post(f"/api/papers/{pid}/mark/", {"key": {}}, format="json").status_code == 404
    assert bob.get("/api/papers/").data["attempts"] == []
    assert (
        alice.post("/api/papers/", {"exam": "topik-1", "label": "X"}, format="json").status_code
        == 400
    )


# --- FR-CERT-04 planner -------------------------------------------------------------------------
def bank(n):
    return [
        Item.objects.create(
            kind=Item.Kind.VOCAB, level="N5", key=f"w{i}", sequence=i, source="t", licence="t",
            content={"expression": f"語{i}", "reading": "ご", "meaning": "m"},
        )
        for i in range(n)
    ]  # fmt: skip


def test_FR_CERT_04_plan_without_an_exam_date_shows_workload_only():
    bank(10)
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    result = plan(profile, date(2026, 11, 20), UTC)
    assert result["exam_date"] is None and result["words_in_level"] == 10
    assert len(result["workload"]) == 14 and "coverage_on_exam_day" not in result


def test_FR_CERT_04_plan_predicts_coverage_and_needed_pace():
    items = bank(100)
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N5")
    today = date(2026, 11, 20)
    DeckSettings.objects.create(
        user=profile, language="ja", new_per_day=2, desired_retention=0.9,
        exam_date=today + timedelta(days=10),
    )  # fmt: skip
    now = datetime(2026, 11, 20, 9, tzinfo=UTC)
    for item in items[:20]:
        Card.objects.create(
            user=profile, item=item, state=2, stability=5.0, difficulty=5.0,
            due=now + timedelta(days=3), last_review=now - timedelta(days=2),
        )  # fmt: skip
    result = plan(profile, today, UTC)
    assert result["days_left"] == 10 and result["words_started"] == 20
    assert result["coverage_on_exam_day"] == pytest.approx((20 + 2 * 10) / 100)
    assert result["new_per_day_needed"] == 8  # 80 words left / 10 days
    assert result["predicted_known_on_exam_day"] == pytest.approx(0.4 * 0.9)
    assert 0 < result["recall_if_you_stop_today"] < 0.9  # forgetting without reviews
    assert "raise new cards to 8" in result["message"]


def test_FR_CERT_04_plan_api_uses_the_deck_exam_date(client_for):
    client, _ = japanese(client_for)
    exam_day = (datetime.now(UTC).date() + timedelta(days=30)).isoformat()
    assert (
        client.put("/api/decks/ja/settings/", {"exam_date": exam_day}, format="json").status_code
        == 200
    )
    data = client.get("/api/plan/", {"tz": "UTC"}).data
    assert data["exam_date"] == exam_day and data["days_left"] == 30

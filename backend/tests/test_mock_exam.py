"""The mock test as an exam (Phase 6, FR-CERT-01): sections, reading questions, time limit,
pass mark, history and "review the ones you missed"."""

import math
import random
import uuid

import pytest
from django.core.management import call_command

from cert import mock_exam, mock_tests
from cert.models import CertAttempt
from core import languages
from learning.models import Card, Item
from learning.reading import sample_texts

URL = "/api/cert/attempts/"
COURSES = {"ja": ("N5", "N4"), "ko": ("K1", "K2"), "zh": ("H1", "H2"), "en": ("A1", "A2")}


@pytest.fixture
def n5_bank(db):
    call_command("seed_n5")


def start(client, level="N5"):
    return client.post(URL, {"level": level}, format="json").data


def answers_for(attempt_id, right=True, only=None):
    stored = CertAttempt.objects.get(pk=attempt_id).questions
    out = {}
    for q in stored:
        if only and mock_tests.section_of(q) not in only:
            continue
        if q["type"] == "free_text":
            out[q["id"]] = q["references"][0] if right else ""
        else:
            out[q["id"]] = q["answer"] if right else (q["answer"] + 1) % len(q["options"])
    return out


# --- the reading question bank --------------------------------------------------------


@pytest.mark.parametrize("code", sorted(COURSES))
def test_FR_CERT_01_every_story_has_a_reading_question_that_its_text_answers(code):
    stories = sample_texts(code)
    for story in stories:
        entry = mock_tests.READING_BANK[story["id"]]
        assert len(entry["options"]) == 4 and len(set(entry["options"])) == 4
        # The explanation quotes the line that gives the answer: it must really be in the story.
        # Line breaks and spaces differ between languages, so compare without any.
        assert "".join(entry["explain"].split()) in "".join(story["text"].split()), story["id"]


def test_FR_CERT_01_no_reading_question_is_left_without_a_story():
    story_ids = {t["id"] for code in COURSES for t in sample_texts(code)}
    assert set(mock_tests.READING_BANK) == story_ids


@pytest.mark.parametrize("code,level", [(c, lv) for c, levels in COURSES.items() for lv in levels])
def test_FR_CERT_01_every_course_level_can_build_reading_questions(code, level):
    questions = mock_tests._reading_questions(level, random.Random(3))
    assert len(questions) == mock_tests.READING
    for q in questions:
        assert q["type"] == "reading" and q["passage"] and 0 <= q["answer"] < 4
        assert len(set(q["options"])) == 4
        # Never a harder passage than the level being tested.
        order = languages.levels_of(code)
        assert order.index(q["level"]) <= order.index(level)


def test_FR_CERT_01_reading_answer_follows_the_shuffled_options():
    q = mock_tests._reading_questions("N5", random.Random(9))[0]
    story_id = q["id"][2:]
    assert q["options"][q["answer"]] == mock_tests.READING_BANK[story_id]["options"][0]


# --- sections --------------------------------------------------------------------------


def test_FR_CERT_01_a_test_has_four_sections_in_order(n5_bank):
    questions = mock_tests.build_test("N5", seed=2)
    counts = {}
    for q in questions:
        counts[q["section"]] = counts.get(q["section"], 0) + 1
    assert counts == {"vocabulary": 10, "grammar": 10, "reading": 3, "writing": 2}
    order = [q["section"] for q in questions]
    assert order == sorted(order, key=[s for s, _ in mock_tests.SECTIONS].index)


def test_FR_CERT_01_older_attempts_without_a_section_field_still_group(n5_bank):
    old = {"id": "g1", "type": "grammar", "prompt": "x", "options": ["a", "b"], "answer": 0}
    assert mock_tests.section_of(old) == "grammar"
    assert mock_tests.public([old])[0]["section"] == "grammar"


def test_FR_CERT_01_reading_question_shows_its_passage_but_not_the_answer(client_for, n5_bank):
    data = start(client_for(uuid.uuid4()))
    reading = [q for q in data["questions"] if q["type"] == "reading"]
    assert len(reading) == 3
    for q in reading:
        assert q["passage"] and "answer" not in q and "explain" not in q


# --- time limit and pass mark from exams.json ---------------------------------------


def test_FR_CERT_01_time_limit_follows_the_exams_pace(n5_bank):
    exam = mock_exam.exam_for("N5")
    assert exam["id"] == "jlpt-n5"
    # Written sections: (20 + 40) minutes for (33 + 32) questions; a translation counts twice.
    expected = math.ceil((23 + 2 * 2) * 60 / 65)
    assert mock_exam.minutes_for(exam, mock_tests.blueprint("N5")) == expected == 25


@pytest.mark.parametrize(
    "level,percent",
    [
        ("N5", 44),
        ("N4", 50),
        ("H1", 60),
        ("H2", 60),
        ("K1", 40),
        ("K2", 70),
        ("A1", None),
        ("A2", None),
    ],
)
def test_FR_CERT_01_pass_mark_comes_from_the_exam(level, percent):
    info = mock_exam.describe(level, mock_tests.blueprint(level))
    assert info["pass_percent"] == percent
    assert info["minutes"] >= mock_exam.MIN_MINUTES


def test_FR_CERT_01_cover_page_endpoint_names_the_exam(client_for, n5_bank):
    response = client_for(uuid.uuid4()).get("/api/cert/exam/")
    assert response.status_code == 200
    assert response.data["name"] == "JLPT N5" and response.data["pass_percent"] == 44
    assert [s["id"] for s in response.data["sections"]] == [
        "vocabulary",
        "grammar",
        "reading",
        "writing",
    ]
    assert sum(s["questions"] for s in response.data["sections"]) == 25


def test_FR_CERT_01_the_attempt_carries_the_cover_page(client_for, n5_bank):
    data = start(client_for(uuid.uuid4()))
    assert data["exam"]["name"] == "JLPT N5" and data["exam"]["minutes"] == 25
    assert "result" not in data  # nothing to show before submitting


# --- result: sections and pass or fail ------------------------------------------------


def test_FR_CERT_01_perfect_test_passes_with_every_section_full(client_for, n5_bank):
    client = client_for(uuid.uuid4())
    attempt = start(client)
    done = client.post(
        f"{URL}{attempt['id']}/submit/", {"answers": answers_for(attempt["id"])}, format="json"
    ).data
    assert done["result"]["passed"] is True and done["result"]["percent"] == 100
    assert {s["id"]: s["percent"] for s in done["result"]["sections"]} == {
        "vocabulary": 100,
        "grammar": 100,
        "reading": 100,
        "writing": 100,
    }


def test_FR_CERT_01_blank_test_fails(client_for, n5_bank):
    client = client_for(uuid.uuid4())
    attempt = start(client)
    done = client.post(f"{URL}{attempt['id']}/submit/", {"answers": {}}, format="json").data
    assert done["result"]["passed"] is False and done["result"]["percent"] == 0


def test_FR_CERT_01_pass_needs_the_exams_share_and_its_section_minimum():
    questions = [{"id": f"q{i}", "type": "grammar"} for i in range(10)]

    def outcome(right):
        breakdown = [
            {"id": q["id"], "points": 1.0 if i < right else 0.0} for i, q in enumerate(questions)
        ]
        return mock_exam.result("N5", questions, breakdown)

    assert outcome(4)["passed"] is False  # 40% < 80/180 = 44%
    assert outcome(5)["passed"] is True  # 50% >= 44%, and >= the group minimum 38/120 = 32%


def test_FR_CERT_01_an_exam_without_a_pass_rule_gives_no_verdict():
    questions = [{"id": "q1", "type": "grammar"}]
    out = mock_exam.result("A1", questions, [{"id": "q1", "points": 1.0}])
    assert out["passed"] is None and out["percent"] == 100


def test_FR_CERT_01_history_lists_percent_and_pass(client_for, n5_bank):
    client = client_for(uuid.uuid4())
    first, second = start(client), start(client)
    client.post(f"{URL}{first['id']}/submit/", {"answers": answers_for(first["id"])}, format="json")
    client.post(f"{URL}{second['id']}/submit/", {"answers": {}}, format="json")
    rows = {row["id"]: row for row in client.get(URL).data}
    assert (rows[first["id"]]["percent"], rows[first["id"]]["passed"]) == (100, True)
    assert (rows[second["id"]]["percent"], rows[second["id"]]["passed"]) == (0, False)


# --- review the ones you missed -------------------------------------------------------


def test_FR_CERT_01_missed_questions_become_cards_once(client_for, n5_bank):
    user = uuid.uuid4()
    client = client_for(user)
    attempt = start(client)
    # Everything right except the grammar section.
    answers = answers_for(attempt["id"], right=True)
    wrong = answers_for(attempt["id"], right=False, only={"grammar"})
    client.post(f"{URL}{attempt['id']}/submit/", {"answers": {**answers, **wrong}}, format="json")

    first = client.post(f"{URL}{attempt['id']}/missed/")
    assert first.status_code == 200
    assert first.data["missed"] == 10 and first.data["added"] == 10 and first.data["already"] == 0
    cards = Card.objects.filter(user_id=user, item__key__startswith="mock:")
    assert cards.count() >= 10
    sample = cards.first().item.content
    assert "（" not in sample["expression"] and "(" not in sample["expression"]  # the gap is filled
    assert sample["meaning"]  # the explanation

    again = client.post(f"{URL}{attempt['id']}/missed/")
    assert again.data["added"] == 0 and again.data["already"] == 10


def test_FR_CERT_01_a_missed_word_question_gives_the_course_card(client_for, n5_bank):
    user = uuid.uuid4()
    client = client_for(user)
    attempt = start(client)
    answers = answers_for(attempt["id"], right=False, only={"vocabulary"})
    client.post(f"{URL}{attempt['id']}/submit/", {"answers": answers}, format="json")
    result = client.post(f"{URL}{attempt['id']}/missed/").data
    assert result["missed"] >= 10
    # The word cards belong to the course's own items, not to copies made for the learner.
    vocab = [
        q
        for q in CertAttempt.objects.get(pk=attempt["id"]).questions
        if q["type"].startswith("vocab_")
    ]
    item_ids = {int(q["id"][2:]) for q in vocab}
    own = Card.objects.filter(user_id=user, item_id__in=item_ids)
    assert (
        own.exists()
        and not Item.objects.filter(
            added_by_id=user, key__in=[f"mock:{attempt['id']}:{q['id']}" for q in vocab]
        ).exists()
    )


def test_FR_CERT_01_missed_needs_a_submitted_test(client_for, n5_bank):
    client = client_for(uuid.uuid4())
    attempt = start(client)
    response = client.post(f"{URL}{attempt['id']}/missed/")
    assert response.status_code == 409 and response.data["code"] == "not_submitted"


def test_NFR_SEC_01_other_learners_cannot_make_cards_from_my_test(client_for, n5_bank):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    attempt = start(alice)
    alice.post(f"{URL}{attempt['id']}/submit/", {"answers": {}}, format="json")
    assert bob.post(f"{URL}{attempt['id']}/missed/").status_code == 404


def test_FR_CERT_01_a_perfect_test_has_nothing_to_review(client_for, n5_bank):
    client = client_for(uuid.uuid4())
    attempt = start(client)
    client.post(
        f"{URL}{attempt['id']}/submit/", {"answers": answers_for(attempt["id"])}, format="json"
    )
    assert client.post(f"{URL}{attempt['id']}/missed/").data == {
        "missed": 0,
        "added": 0,
        "already": 0,
    }

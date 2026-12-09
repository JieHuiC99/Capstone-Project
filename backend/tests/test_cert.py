"""Mock certification tests (FR-CERT-01, FR-CERT-02)."""

import uuid

import pytest
from django.core.management import call_command

from cert import mock_tests, similarity
from cert.models import CertAttempt

pytestmark = pytest.mark.django_db

URL = "/api/cert/attempts/"


@pytest.fixture
def n5_bank():
    call_command("seed_n5")


def objective(questions):
    return [q for q in questions if q["type"] != "free_text"]


def test_FR_CERT_01_test_has_23_objective_n5_questions(n5_bank):
    # 9 Dec (Phase 6): three reading-comprehension questions joined the 20 vocabulary
    # and grammar ones.
    questions = mock_tests.build_test("N5", seed=1)
    objective_qs = objective(questions)
    assert len(objective_qs) == 23
    assert {q["type"] for q in objective_qs} == {
        "vocab_reading",
        "vocab_meaning",
        "grammar",
        "reading",
    }
    assert len({q["id"] for q in questions}) == len(questions)  # no repeats
    for q in objective_qs:
        assert len(q["options"]) == 4 and len(set(q["options"])) == 4
        assert 0 <= q["answer"] < 4
    assert sum(q["type"] == "free_text" for q in questions) == mock_tests.FREE_TEXT


def test_FR_CERT_01_authored_bank_has_at_least_20_n5_grammar_questions():
    n5 = [q for q in mock_tests.BANK["grammar"] if q["level"] == "N5"]
    assert len(n5) >= 20
    for q in mock_tests.BANK["grammar"]:
        assert 0 <= q["answer"] < len(q["options"]) and q["explain"]


def test_FR_CERT_01_answer_key_is_not_sent_before_submission(client_for, n5_bank):
    response = client_for(uuid.uuid4()).post(URL, {"level": "N5"}, format="json")
    assert response.status_code == 201
    for q in response.data["questions"]:
        assert "answer" not in q and "references" not in q and "explain" not in q
    assert "breakdown" not in response.data


def test_FR_CERT_01_scoring_counts_correct_answers():
    questions = [
        {"id": "a", "type": "grammar", "options": ["x", "y", "z", "w"], "answer": 2},
        {"id": "b", "type": "grammar", "options": ["x", "y", "z", "w"], "answer": 0},
        {"id": "c", "type": "vocab_reading", "options": ["x", "y", "z", "w"], "answer": 1},
    ]
    result = mock_tests.score(questions, {"a": 2, "b": 3, "c": "not an index"})
    assert result["score"] == 1 and result["max_score"] == 3
    assert [item["points"] for item in result["breakdown"]] == [1.0, 0.0, 0.0]
    assert result["breakdown"][2]["given"] is None


def test_FR_CERT_01_submit_stores_score_and_breakdown(client_for, n5_bank):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    attempt_id = client.post(URL, {"level": "N5"}, format="json").data["id"]
    stored = CertAttempt.objects.get(pk=attempt_id).questions
    answers = {q["id"]: q["answer"] for q in objective(stored)}  # all objective correct
    answers.update({q["id"]: q["references"][0] for q in stored if q["type"] == "free_text"})

    response = client.post(f"{URL}{attempt_id}/submit/", {"answers": answers}, format="json")

    assert response.status_code == 200
    assert float(response.data["score"]) == float(response.data["max_score"]) == 25
    assert len(response.data["breakdown"]) == 25
    attempt = CertAttempt.objects.get(pk=attempt_id)
    assert attempt.submitted_at is not None and attempt.scorer.startswith("cert-scorer-1")
    history = client.get(URL).data
    assert [h["id"] for h in history] == [attempt_id]


def test_FR_CERT_01_a_test_can_be_submitted_only_once(client_for, n5_bank):
    client = client_for(uuid.uuid4())
    attempt_id = client.post(URL, {}, format="json").data["id"]
    first = client.post(f"{URL}{attempt_id}/submit/", {"answers": {}}, format="json")
    second = client.post(f"{URL}{attempt_id}/submit/", {"answers": {}}, format="json")
    assert first.status_code == 200 and float(first.data["score"]) == 0
    assert second.status_code == 400


def test_FR_CERT_01_empty_bank_is_reported(client_for):
    response = client_for(uuid.uuid4()).post(URL, {"level": "N5"}, format="json")
    assert response.status_code == 409 and response.data["code"] == "not_enough_content"


def test_NFR_SEC_01_other_learners_test_is_not_found(client_for, n5_bank):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    attempt_id = alice.post(URL, {}, format="json").data["id"]
    assert bob.get(f"{URL}{attempt_id}/").status_code == 404
    assert bob.post(f"{URL}{attempt_id}/submit/", {"answers": {}}, format="json").status_code == 404
    assert bob.get(URL).data == []


# --- FR-CERT-02: free-text similarity ------------------------------------------------


REFERENCES = ["私は毎日学校に行きます。", "毎日学校へ行きます。"]


@pytest.mark.parametrize(
    "answer",
    ["私は毎日学校に行きます。", "わたしはまいにちがっこうにいきます", "毎日学校へ行きます"],
)
def test_FR_CERT_02_equivalent_answers_get_full_credit(answer):
    sim, _ = similarity.best_similarity(answer, REFERENCES)
    assert similarity.points_for(sim) == 1.0


def test_FR_CERT_02_similarity_orders_answers_by_closeness():
    exact, _ = similarity.best_similarity("私は毎日学校に行きます。", REFERENCES)
    one_error, _ = similarity.best_similarity("私は毎日学校で行きます", REFERENCES)
    unrelated, _ = similarity.best_similarity("猫が好きです", REFERENCES)
    assert exact > one_error > unrelated
    assert similarity.points_for(unrelated) == 0.0
    # A one-particle error still scores highly: similarity is not a grammar check (L-20).


@pytest.mark.parametrize(
    "sim, points", [(0.95, 1.0), (0.85, 1.0), (0.84, 0.5), (0.70, 0.5), (0.69, 0.0)]
)
def test_FR_CERT_02_points_thresholds(sim, points):
    assert similarity.points_for(sim) == points


def test_FR_CERT_02_blank_free_text_scores_zero():
    q = {"id": "t", "type": "free_text", "references": ["駅はどこですか。"]}
    result = mock_tests.score([q], {"t": "   "})
    assert result["breakdown"][0]["points"] == 0.0


class BrokenSimilarity:
    """Stands in for a similarity model whose dependencies are missing."""

    def __init__(self):
        from voice.engines import VoiceUnavailable

        raise VoiceUnavailable("no torch")


def test_FR_CERT_02_falls_back_when_bert_cannot_load(settings):
    settings.CERT_SIMILARITY = "tests.test_cert.BrokenSimilarity"
    similarity.engine.cache_clear()
    try:
        assert similarity.engine().name == "kana-cer"
    finally:
        similarity.engine.cache_clear()


@pytest.mark.parametrize(
    "answers",
    [
        {"t01": "あ" * 201},  # over-long free text
        {f"q{i}": 0 for i in range(51)},  # too many answers
        {"g01": True},  # wrong type
        {"g01": [1, 2]},
    ],
)
def test_FR_CERT_01_oversized_or_malformed_answers_rejected(client_for, n5_bank, answers):
    """Review fix F2: free text goes through an O(n*m) alignment, so its size is bounded."""
    client = client_for(uuid.uuid4())
    attempt_id = client.post(URL, {}, format="json").data["id"]
    response = client.post(f"{URL}{attempt_id}/submit/", {"answers": answers}, format="json")
    assert response.status_code == 400
    assert CertAttempt.objects.get(pk=attempt_id).submitted_at is None


def test_FR_CERT_01_unanswered_questions_may_be_null(client_for, n5_bank):
    client = client_for(uuid.uuid4())
    attempt_id = client.post(URL, {}, format="json").data["id"]
    response = client.post(f"{URL}{attempt_id}/submit/", {"answers": {"g01": None}}, format="json")
    assert response.status_code == 200

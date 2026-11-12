"""Controlled FSRS vs Leitner retention study (NFR-EVAL-02, Could, DRAFT; ADR-010).

Off by default; only consenting learners' vocabulary is split; the arm is stable; Leitner
sets the date while FSRS keeps the memory estimate; logs record the arm; the analysis
statistics are correct on hand-checked data.
"""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from accounts.models import Profile
from learning import study
from learning.models import Card, Item, ReviewLog
from learning.scheduling import (
    LEITNER_DAYS,
    apply_rating,
    introduce_new_cards,
    leitner_next,
    study_arm,
)

NOW = datetime(2026, 11, 20, 9, 0, tzinfo=UTC)
AGAIN, HARD, GOOD, EASY = 1, 2, 3, 4


def items(n, kind=Item.Kind.VOCAB):
    return [
        Item.objects.create(
            kind=kind, level="N5", key=f"{kind}-{i}", sequence=i, source="t", licence="t",
            content={"expression": f"w{i}", "reading": "r", "meaning": "m"},
        )
        for i in range(n)
    ]  # fmt: skip


def learner(consent=True):
    return Profile.objects.create(user_id=uuid.uuid4(), level="N5", retention_study=consent)


# --- assignment ----------------------------------------------------------------------
@pytest.mark.django_db
def test_NFR_EVAL_02_off_by_default_every_card_uses_fsrs():
    items(10)
    profile = learner()
    introduce_new_cards(profile, NOW)
    assert set(Card.objects.filter(user=profile).values_list("scheduler", flat=True)) == {"fsrs"}


@pytest.mark.django_db
def test_NFR_EVAL_02_split_assigns_about_half_and_is_stable(settings):
    settings.EVAL_SCHEDULER_SPLIT = 0.5
    settings.FSRS_NEW_CARDS_PER_DAY = 200
    bank = items(200)
    profile = learner()
    introduce_new_cards(profile, NOW)
    arms = dict(Card.objects.filter(user=profile).values_list("item_id", "scheduler"))
    leitner = sum(a == "leitner" for a in arms.values())
    assert 70 <= leitner <= 130  # 50% of 200, binomial spread
    # the same (learner, item) always gets the same arm, whatever the order
    assert all(study_arm(profile, item) == arms[item.pk] for item in reversed(bank))


@pytest.mark.django_db
def test_NFR_EVAL_02_only_consenting_learners_and_only_vocabulary(settings):
    settings.EVAL_SCHEDULER_SPLIT = 1.0  # everything eligible goes to Leitner
    vocab = items(3)
    kana = items(3, Item.Kind.KANA)
    assert all(study_arm(learner(consent=False), i) == "fsrs" for i in vocab)
    consenting = learner()
    assert all(study_arm(consenting, i) == "leitner" for i in vocab)
    assert all(study_arm(consenting, i) == "fsrs" for i in kana)


# --- Leitner policy ------------------------------------------------------------------
def test_NFR_EVAL_02_leitner_boxes():
    assert LEITNER_DAYS == {1: 1, 2: 2, 3: 4, 4: 8, 5: 16}
    assert leitner_next(None, GOOD, NOW) == (1, NOW + timedelta(days=1))
    assert leitner_next(3, GOOD, NOW) == (4, NOW + timedelta(days=8))
    assert leitner_next(5, GOOD, NOW) == (5, NOW + timedelta(days=16))  # top box
    assert leitner_next(2, EASY, NOW) == (4, NOW + timedelta(days=8))
    assert leitner_next(3, HARD, NOW) == (3, NOW + timedelta(days=4))
    assert leitner_next(4, AGAIN, NOW) == (1, NOW + timedelta(minutes=10))


@pytest.mark.django_db
def test_NFR_EVAL_02_leitner_card_keeps_an_fsrs_estimate_and_logs_its_arm(settings):
    settings.EVAL_SCHEDULER_SPLIT = 1.0
    items(1)
    profile = learner()
    introduce_new_cards(profile, NOW)
    card = Card.objects.get(user=profile)
    assert card.scheduler == "leitner"

    card, log = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=GOOD, now=NOW)
    assert card.leitner_box == 1 and card.due == NOW + timedelta(days=1)
    assert card.stability is not None  # FSRS memory state kept in shadow
    assert log.scheduler == "leitner" and log.scheduler_version.startswith("leitner-v1+py-fsrs")
    assert len(log.scheduler_version) <= 40

    later = NOW + timedelta(days=1)
    card, log = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=GOOD, now=later)
    assert card.leitner_box == 2 and card.due == later + timedelta(days=2)
    assert log.retrievability_before is not None  # predictions exist for the Leitner arm too


@pytest.mark.django_db
def test_NFR_EVAL_02_fsrs_cards_are_unchanged_by_the_study_code():
    items(1)
    profile = learner()
    introduce_new_cards(profile, NOW)
    card = Card.objects.get(user=profile)
    card, log = apply_rating(user_id=profile.user_id, card_id=card.pk, rating=GOOD, now=NOW)
    assert card.leitner_box is None and log.scheduler == "fsrs"
    assert log.scheduler_version.startswith("py-fsrs")


# --- analysis -----------------------------------------------------------------------
def rows(user, arm, recalled, forgotten, predicted=0.9, state=Card.State.REVIEW):
    out = []
    for i in range(recalled + forgotten):
        out.append(
            {
                "user_id": user,
                "card_id": f"{user}-{arm}-{i}",
                "scheduler": arm,
                "state_before": state,
                "rating": GOOD if i < recalled else AGAIN,
                "retrievability_before": predicted,
            }
        )
    return out


def test_NFR_EVAL_02_arm_summary_retention_workload_and_calibration():
    data = rows("a", "fsrs", 18, 2) + rows("a", "fsrs", 5, 5, state=Card.State.LEARNING)
    summary = study.arm_summary(data, "fsrs")
    assert summary["n_reviews_review_state"] == 20 and summary["retention"] == 0.9
    assert summary["ci95_low"] < 0.9 < summary["ci95_high"]
    assert summary["n_reviews_all"] == 30
    assert summary["calibration_gap"] == 0.0  # predicted 0.9, observed 0.9


def test_NFR_EVAL_02_newcombe_interval_matches_published_example():
    # Newcombe (1998), Table II example (a): 56/70 vs 48/80 -> 0.2000, 95% CI 0.0524 to 0.3339
    diff, low, high = study.newcombe_difference(56, 70, 48, 80)
    assert diff == pytest.approx(0.2)
    assert low == pytest.approx(0.0524, abs=5e-4)
    assert high == pytest.approx(0.3339, abs=5e-4)


def test_NFR_EVAL_02_sign_test():
    assert study.sign_test(10, 0) == pytest.approx(2 / 1024)
    assert study.sign_test(3, 3) == 1.0
    assert study.sign_test(0, 0) is None


def test_NFR_EVAL_02_paired_comparison_needs_data_in_both_arms():
    data = (
        rows("a", "fsrs", 9, 1) + rows("a", "leitner", 7, 3)  # FSRS +0.2
        + rows("b", "fsrs", 8, 2) + rows("b", "leitner", 8, 2)  # tie
        + rows("c", "fsrs", 10, 0)  # no Leitner data: left out
    )  # fmt: skip
    result = study.paired(data, min_reviews=10)
    assert result["n_learners"] == 2
    assert result["mean_difference"] == pytest.approx(0.1)
    assert (result["fsrs_better"], result["leitner_better"], result["ties"]) == (1, 0, 1)


def test_NFR_EVAL_02_analyse_reports_both_arms_and_the_difference():
    data = rows("a", "fsrs", 45, 5) + rows("a", "leitner", 40, 10)
    result = study.analyse(data)
    assert result["arms"]["fsrs"]["retention"] == 0.9
    assert result["arms"]["leitner"]["retention"] == 0.8
    assert result["difference"]["fsrs_minus_leitner"] == pytest.approx(0.1)
    assert ReviewLog.Rating.AGAIN == AGAIN

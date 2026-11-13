"""Tutors without payments (FR-TUTOR-01..03; Could, DRAFT; ADR-015)."""

import uuid

import pytest
from django.core.management import call_command

from accounts.models import Profile
from learning.models import Card
from tutoring.models import BookingRequest, TutorProfile

pytestmark = pytest.mark.django_db


def learner(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch("/api/me/", {"level": "N5", "display_name": "Mei"}, format="json")
    return client, user_id


def tutor(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.patch(
        "/api/me/", {"level": "N5", "role": "tutor", "display_name": "Ms Tan"}, format="json"
    )
    return client, user_id


def linked(client_for, **scopes):
    student, student_id = learner(client_for)
    teacher, teacher_id = tutor(client_for)
    link = student.post("/api/tutor-links/", scopes, format="json").data
    joined = teacher.post("/api/tutor/join/", {"code": link["code"]}, format="json")
    assert joined.status_code == 201
    return student, teacher, link["id"], student_id, teacher_id


# --- FR-TUTOR-01 linking and consent -----------------------------------------------------------
def test_FR_TUTOR_01_learner_invites_with_a_single_use_code(client_for):
    student, teacher, link_id, _, _ = linked(client_for)
    links = student.get("/api/tutor-links/").data["links"]
    assert links[0]["status"] == "active" and links[0]["tutor"] == "Ms Tan"
    code = links[0]["code"]
    other_tutor, _ = tutor(client_for)
    reused = other_tutor.post("/api/tutor/join/", {"code": code}, format="json")
    assert reused.status_code == 400  # codes are single-use


def test_FR_TUTOR_01_only_tutor_accounts_can_join_or_see_learners(client_for):
    student, _ = learner(client_for)
    code = student.post("/api/tutor-links/", {}, format="json").data["code"]
    not_a_tutor, _ = learner(client_for)
    assert not_a_tutor.post("/api/tutor/join/", {"code": code}, format="json").status_code == 404
    assert not_a_tutor.get("/api/tutor/learners/").status_code == 404


def test_FR_TUTOR_01_revoking_ends_access_immediately(client_for):
    student, teacher, link_id, _, _ = linked(client_for)
    assert teacher.get(f"/api/tutor/learners/{link_id}/").status_code == 200
    assert student.delete(f"/api/tutor-links/{link_id}/").data["status"] == "revoked"
    assert teacher.get(f"/api/tutor/learners/{link_id}/").status_code == 404
    assert teacher.get("/api/tutor/learners/").data["learners"] == []


# --- FR-TUTOR-02 what the tutor sees -----------------------------------------------------------
def test_FR_TUTOR_02_tutor_sees_only_the_scopes_the_learner_allows(client_for):
    student, teacher, link_id, _, _ = linked(client_for, weak_points=False)
    summary = teacher.get(f"/api/tutor/learners/{link_id}/").data
    assert "progress" in summary and "exam_results" in summary
    assert "weak_points" not in summary
    student.patch(
        f"/api/tutor-links/{link_id}/", {"progress": False, "weak_points": True}, format="json"
    )
    summary = teacher.get(f"/api/tutor/learners/{link_id}/").data
    assert "progress" not in summary and "weak_points" in summary


def test_FR_TUTOR_02_an_unlinked_tutor_sees_nothing(client_for):
    _, _, link_id, _, _ = linked(client_for)
    stranger, _ = tutor(client_for)
    assert stranger.get(f"/api/tutor/learners/{link_id}/").status_code == 404
    assert (
        stranger.post(
            f"/api/tutor/learners/{link_id}/assign/",
            {"title": "x", "words": [{"expression": "犬"}]},
            format="json",
        ).status_code
        == 404
    )


def test_FR_TUTOR_02_assigned_words_become_cards_only_when_the_learner_accepts(client_for):
    student, teacher, link_id, student_id, _ = linked(client_for)
    sent = teacher.post(
        f"/api/tutor/learners/{link_id}/assign/",
        {
            "title": "Lesson 3",
            "words": [
                {"expression": "犬", "reading": "いぬ", "meaning": "dog"},
                {"expression": "猫", "meaning": "cat"},
            ],
        },
        format="json",
    )
    assert sent.status_code == 201
    assert not Card.objects.filter(user_id=student_id, item__key__startswith="tutor:").exists()
    inbox = student.get("/api/assignments/").data["assignments"]
    assert inbox[0]["title"] == "Lesson 3" and inbox[0]["tutor"] == "Ms Tan"
    accepted = student.post(f"/api/assignments/{inbox[0]['id']}/accept/").data
    assert accepted["added"] == 2
    cards = Card.objects.filter(user_id=student_id, item__key__startswith="tutor:")
    assert cards.count() == 2 and cards.first().item.source.startswith("Assigned by tutor")
    assert student.post(f"/api/assignments/{inbox[0]['id']}/accept/").data["already"] is True


def test_FR_TUTOR_02_someone_else_cannot_accept_an_assignment(client_for):
    student, teacher, link_id, _, _ = linked(client_for)
    teacher.post(
        f"/api/tutor/learners/{link_id}/assign/",
        {"title": "L", "words": [{"expression": "犬"}]},
        format="json",
    )
    assignment_id = student.get("/api/assignments/").data["assignments"][0]["id"]
    other, _ = learner(client_for)
    assert other.post(f"/api/assignments/{assignment_id}/accept/").status_code == 404


# --- FR-TUTOR-03 directory and bookings, no payments ------------------------------------------
def test_FR_TUTOR_03_demo_tutors_are_seeded_and_marked(client_for):
    call_command("seed_tutors")
    call_command("seed_tutors")  # idempotent
    assert TutorProfile.objects.filter(is_demo=True).count() == 6
    client, _ = learner(client_for)
    korean = client.get("/api/tutors/", {"language": "ko"}).data["tutors"]
    assert [t["name"] for t in korean] == ["Demo tutor Min-ji"] and korean[0]["is_demo"] is True


def test_FR_TUTOR_03_booking_shows_a_fee_but_takes_no_payment(client_for):
    call_command("seed_tutors")
    client, _ = learner(client_for)
    aiko = next(
        t
        for t in client.get("/api/tutors/", {"language": "ja"}).data["tutors"]
        if "Aiko" in t["name"]
    )
    booked = client.post(
        "/api/bookings/",
        {"tutor": aiko["id"], "slot": "Sat 10:00", "minutes": 90, "share_report": True},
        format="json",
    )
    assert booked.status_code == 201
    assert booked.data["fee_myr"] == "90.00"  # 60 MYR/h × 1.5 h, display only
    assert booked.data["status"] == "accepted"  # demo tutors accept at once
    assert "card" not in str(booked.data).lower()  # no payment details anywhere


def test_FR_TUTOR_03_real_tutor_profile_and_responding_to_requests(client_for):
    teacher, teacher_id = tutor(client_for)
    profile = teacher.put(
        "/api/tutor/profile/",
        {
            "display_name": "Ms Tan",
            "languages": ["ja"],
            "levels": ["N5"],
            "rate_myr": "50.00",
            "bio": "Hi",
        },
        format="json",
    )
    assert profile.status_code == 200 and profile.data["is_demo"] is False
    student, _ = learner(client_for)
    booking = student.post(
        "/api/bookings/",
        {"tutor": profile.data["id"], "slot": "Mon 19:00", "minutes": 60},
        format="json",
    ).data
    assert booking["status"] == "requested"
    incoming = teacher.get("/api/bookings/").data["incoming"]
    assert [b["id"] for b in incoming] == [booking["id"]]
    assert (
        student.post(
            f"/api/bookings/{booking['id']}/respond/", {"accept": True}, format="json"
        ).status_code
        == 404
    )
    answered = teacher.post(
        f"/api/bookings/{booking['id']}/respond/", {"accept": False}, format="json"
    )
    assert answered.data["status"] == "declined"
    bad = teacher.put("/api/tutor/profile/", {"languages": ["xx"]}, format="json")
    assert bad.status_code == 400


def test_FR_TUTOR_03_deleting_the_learner_removes_links_and_bookings(client_for):
    call_command("seed_tutors")
    student, _, link_id, student_id, _ = linked(client_for)
    aiko = TutorProfile.objects.get(display_name="Demo tutor Aiko")
    student.post("/api/bookings/", {"tutor": aiko.pk, "slot": "Sun", "minutes": 30}, format="json")
    Profile.objects.filter(user_id=student_id).delete()
    assert not BookingRequest.objects.filter(learner_id=student_id).exists()
    from tutoring.models import TutorLink

    assert not TutorLink.objects.filter(pk=link_id).exists()

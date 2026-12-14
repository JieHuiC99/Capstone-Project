"""Live rooms (FR-LIVE-01..04, NFR-PRIV-03; Should, DRAFT, requested by the supervisor; ADR-020)."""

import re
import threading
import uuid
from datetime import timedelta

import pytest
from django.core.management import call_command
from django.db import connection
from django.utils import timezone

from accounts.models import Profile
from learning.models import Card, Item, ReviewLog
from live import services
from live.models import CODE_ALPHABET, LiveMember, LiveMessage, LiveRoom, LiveSummary
from voice.models import VoiceAttempt

pytestmark = pytest.mark.django_db

AUDIO = b"RIFF-fake-recording"


def person(client_for, level="N5", language="ja", name="", role="learner"):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    body = {"target_language": language, "level": level, "display_name": name}
    if role != "learner":
        body["role"] = role
    assert client.patch("/api/me/", body, format="json").status_code == 200
    return client, user_id


def bank(level, expression, reading):
    return Item.objects.create(
        kind=Item.Kind.VOCAB, level=level, key=f"{expression}|{reading}", sequence=0,
        source="test", licence="test",
        content={"expression": expression, "reading": reading, "meaning": f"of {expression}"},
    )  # fmt: skip


def open_room(client_for, level="N5", language="ja", **create):
    host, host_id = person(client_for, level, language, "Aki")
    guest, guest_id = person(client_for, level, language, "Ben")
    created = host.post("/api/live/rooms/", create, format="json")
    assert created.status_code == 201, created.data
    room_id = created.data["id"]
    joined = guest.post("/api/live/rooms/join/", {"code": created.data["code"]}, format="json")
    assert joined.status_code == 200, joined.data
    return host, guest, room_id, created.data, host_id, guest_id


def started_room(client_for, **kwargs):
    host, guest, room_id, created, host_id, guest_id = open_room(client_for, **kwargs)
    host.post(f"/api/live/rooms/{room_id}/consent/")
    state = guest.post(f"/api/live/rooms/{room_id}/consent/").data
    assert state["status"] == "active"
    return host, guest, room_id, host_id, guest_id


def send(client, room_id, text, cid=None):
    return client.post(
        f"/api/live/rooms/{room_id}/messages/",
        {"text": text, "client_msg_id": cid or uuid.uuid4().hex},
        format="json",
    )


def hear(client, room_id):
    """Push-to-talk step 1: recognise only."""
    from django.core.files.uploadedfile import SimpleUploadedFile

    return client.post(
        f"/api/live/rooms/{room_id}/voice/",
        {"audio": SimpleUploadedFile("turn.m4a", AUDIO, content_type="audio/mp4")},
        format="multipart",
    )


def speak(client, room_id, cid=None):
    """Push-to-talk: recognise, then send what was heard (step 2)."""
    heard = hear(client, room_id)
    if heard.status_code != 201:
        return heard
    return client.post(
        f"/api/live/rooms/{room_id}/voice/send/",
        {"attempt_id": heard.data["attempt"]["id"], "client_msg_id": cid or uuid.uuid4().hex},
        format="json",
    )


# --- FR-LIVE-01 rooms: code, QR, two members, expiry, members only, flag ----------------------
def test_FR_LIVE_01_room_has_a_six_character_code_and_qr_text(client_for):
    host, _ = person(client_for)
    data = host.post("/api/live/rooms/", {}, format="json").data
    assert re.fullmatch(f"[{CODE_ALPHABET}]{{6}}", data["code"])
    assert data["qr_text"] == f"LOTL-LIVE:{data['code']}"
    assert data["status"] == "waiting" and data["me"] == "host"
    assert data["language"] == "ja" and data["level"] == "N5"
    left = LiveRoom.objects.get(pk=data["id"]).expires_at - timezone.now()
    assert timedelta(minutes=14) < left <= timedelta(minutes=15)


def test_FR_LIVE_01_partner_joins_by_code_in_any_case(client_for):
    host, guest, room_id, created, _, _ = open_room(client_for)
    state = guest.get(f"/api/live/rooms/{room_id}/").data
    assert [m["role"] for m in state["members"]] == ["host", "guest"]
    assert [m["name"] for m in state["members"]] == ["Aki", "Ben"]
    again = guest.post("/api/live/rooms/join/", {"code": created["code"].lower()}, format="json")
    assert again.status_code == 200  # rejoining is harmless, still two members
    assert LiveMember.objects.filter(room_id=room_id).count() == 2


def test_FR_LIVE_01_a_third_person_is_refused(client_for):
    _, _, _, created, _, _ = open_room(client_for)
    third, _ = person(client_for)
    response = third.post("/api/live/rooms/join/", {"code": created["code"]}, format="json")
    assert response.status_code == 409 and response.data["code"] == "room_full"


def test_FR_LIVE_01_wrong_or_expired_code_is_not_found(client_for):
    host, _ = person(client_for)
    guest, _ = person(client_for)
    created = host.post("/api/live/rooms/", {}, format="json").data
    assert guest.post("/api/live/rooms/join/", {"code": "ZZZZZZ"}, format="json").status_code == 404
    LiveRoom.objects.filter(pk=created["id"]).update(expires_at=timezone.now())
    expired = guest.post("/api/live/rooms/join/", {"code": created["code"]}, format="json")
    assert expired.status_code == 404


def test_FR_LIVE_01_non_member_gets_404_everywhere(client_for):
    _, _, room_id, _, _ = started_room(client_for)
    stranger, _ = person(client_for)
    for path in ["", "messages/", "hint/", "summary/", "tutor-panel/"]:
        assert stranger.get(f"/api/live/rooms/{room_id}/{path}").status_code == 404
    for path in ["consent/", "end/"]:
        assert stranger.post(f"/api/live/rooms/{room_id}/{path}").status_code == 404
    assert send(stranger, room_id, "こんにちは").status_code == 404


def test_FR_LIVE_01_switched_off_by_default_flag(client_for, settings, api_client):
    host, _ = person(client_for)
    assert host.get("/api/features/").data["live_rooms"] is True  # test settings
    assert api_client.post("/api/live/rooms/", {}, format="json").status_code == 401
    settings.LIVE_ROOMS_ENABLED = False
    assert host.get("/api/features/").data["live_rooms"] is False
    assert host.post("/api/live/rooms/", {}, format="json").status_code == 404
    assert host.get("/api/live/topics/").status_code == 404


def test_FR_LIVE_01_flag_is_off_in_the_real_settings():
    from config import settings as real

    source = (real.BASE_DIR / "config" / "settings.py").read_text(encoding="utf-8")
    assert 'env.bool("LIVE_ROOMS_ENABLED", default=False)' in source


def test_FR_LIVE_01_expired_waiting_rooms_free_their_code(client_for):
    host, _ = person(client_for)
    created = host.post("/api/live/rooms/", {}, format="json").data
    LiveRoom.objects.filter(pk=created["id"]).update(expires_at=timezone.now())
    assert services.expire_stale() == 1
    assert LiveRoom.objects.get(pk=created["id"]).status == "ended"
    LiveRoom.objects.create(  # the same code can now be used by a new room
        code=created["code"], language="ja", level="N5", expires_at=timezone.now()
    )


# --- FR-LIVE-02 messages: consent first, sequence numbers, replay, voice ----------------------
def test_FR_LIVE_02_no_messages_until_both_consent(client_for):
    host, guest, room_id, _, _, _ = open_room(client_for)
    assert send(host, room_id, "こんにちは").status_code == 409
    host.post(f"/api/live/rooms/{room_id}/consent/")
    assert send(host, room_id, "こんにちは").data["code"] == "not_active"
    guest.post(f"/api/live/rooms/{room_id}/consent/")
    assert send(host, room_id, "こんにちは").status_code == 201


def test_FR_LIVE_02_sequence_is_contiguous_and_after_replays_the_gap(client_for):
    host, guest, room_id, _, _ = started_room(client_for)
    for i in range(3):
        assert send(host, room_id, f"はい{i}").data["seq"] == 2 * i + 1
        assert send(guest, room_id, f"いいえ{i}").data["seq"] == 2 * i + 2
    page = guest.get(f"/api/live/rooms/{room_id}/messages/?after=4").data
    assert page["last_seq"] == 6
    assert [m["seq"] for m in page["messages"]] == [5, 6]
    assert [m["author"] for m in page["messages"]] == ["partner", "me"]  # as the guest sees it


def test_FR_LIVE_02_resend_with_the_same_id_is_not_duplicated(client_for):
    host, guest, room_id, _, _ = started_room(client_for)
    first = send(host, room_id, "おはよう", cid="abc123")
    again = send(host, room_id, "おはよう", cid="abc123")
    assert first.status_code == 201 and again.status_code == 200
    assert first.data["seq"] == again.data["seq"] == 1
    assert LiveMessage.objects.filter(room_id=room_id).count() == 1
    # The same client id from the other member is a different message.
    assert send(guest, room_id, "おはよう", cid="abc123").data["seq"] == 2


@pytest.mark.django_db(transaction=True)
def test_FR_LIVE_02_concurrent_sends_get_unique_sequence_numbers(client_for):
    if connection.vendor != "postgresql":
        pytest.skip("row locks need PostgreSQL (CI runs this)")
    _, _, room_id, host_id, guest_id = started_room(client_for)
    users = [host_id, guest_id]
    errors = []

    def worker(n):
        try:
            for i in range(10):
                services.post_message(room_id, users[n % 2], f"m{n}-{i}", f"c{n}-{i}")
        except Exception as exc:  # noqa: BLE001 - reported below
            errors.append(exc)
        finally:
            connection.close()

    threads = [threading.Thread(target=worker, args=(n,)) for n in range(4)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert not errors
    seqs = sorted(LiveMessage.objects.filter(room_id=room_id).values_list("seq", flat=True))
    assert seqs == list(range(1, 41))


def test_FR_LIVE_02_push_to_talk_uses_the_rooms_language(client_for, fake_asr):
    call_command("seed_language", "zh")
    fake_asr.text = "我喜欢喝茶。"
    host, guest, room_id, host_id, _ = started_room(client_for, level="H1", language="zh")
    heard = hear(host, room_id)
    assert heard.status_code == 201, heard.data
    assert fake_asr.languages[-1] == "zh"
    assert heard.data["transcript"] == "我喜欢喝茶。"
    assert guest.get(f"/api/live/rooms/{room_id}/messages/").data["messages"] == []  # not sent yet
    response = host.post(
        f"/api/live/rooms/{room_id}/voice/send/",
        {"attempt_id": heard.data["attempt"]["id"], "client_msg_id": "v1"},
        format="json",
    )
    assert response.status_code == 201, response.data
    message = response.data
    assert response.data["partner"]["feedback"] == []
    assert message["via"] == "voice" and message["text"] == "我喜欢喝茶。" and message["seq"] == 1
    attempt = VoiceAttempt.objects.get(user_id=host_id)
    assert attempt.kind == VoiceAttempt.Kind.LIVE == "live"
    assert attempt.asr_ms is not None and attempt.server_ms is not None
    assert attempt.audio_retained is False
    seen = guest.get(f"/api/live/rooms/{room_id}/messages/").data["messages"]
    assert seen[0]["text"] == "我喜欢喝茶。" and seen[0]["author"] == "partner"


def test_FR_LIVE_02_an_attempt_is_sent_once_and_only_by_its_speaker(client_for, fake_asr):
    host, guest, room_id, _, _ = started_room(client_for)
    heard = hear(host, room_id).data["attempt"]["id"]
    url = f"/api/live/rooms/{room_id}/voice/send/"
    first = host.post(url, {"attempt_id": heard, "client_msg_id": "a"}, format="json")
    again = host.post(url, {"attempt_id": heard, "client_msg_id": "b"}, format="json")
    assert first.status_code == 201 and again.status_code == 200
    assert first.data["seq"] == again.data["seq"]
    stolen = guest.post(url, {"attempt_id": heard, "client_msg_id": "c"}, format="json")
    assert stolen.status_code == 404
    assert LiveMessage.objects.filter(room_id=room_id).count() == 1


def test_FR_LIVE_02_no_push_to_talk_for_languages_without_speech(client_for, fake_asr):
    host, _, room_id, _, _ = started_room(client_for, level="K1", language="ko")
    assert host.get(f"/api/live/rooms/{room_id}/").data["voice_available"] is False
    refused = hear(host, room_id)
    assert refused.status_code == 400 and refused.data["code"] == "language_unsupported"
    assert fake_asr.languages == []  # never recognised as another language


def test_FR_LIVE_02_push_to_talk_off_when_speech_is_off(client_for, settings):
    host, _, room_id, _, _ = started_room(client_for)
    settings.VOICE_ASR_ENABLED = False
    assert speak(host, room_id).status_code == 503


def test_FR_LIVE_02_review_log_and_voice_kinds_include_live():
    assert {"live", "world"} <= set(ReviewLog.Source.values)
    assert "live" in VoiceAttempt.Kind.values


# --- FR-LIVE-03 facilitator: topic, hints, private feedback, summary, cards on accept ---------
def test_FR_LIVE_03_topic_card_and_private_hints(client_for):
    host, guest, room_id, _, _ = started_room(client_for, topic="ja-n5-food")
    state = guest.get(f"/api/live/rooms/{room_id}/").data
    assert state["topic"]["title"] == "たべもの" and state["topic"]["opener"]
    assert "hints" not in state["topic"] and state["hint_after_seconds"] == 20
    hints = [host.get(f"/api/live/rooms/{room_id}/hint/?index={i}").data for i in range(4)]
    assert hints[0]["count"] == 3 and hints[3]["text"] == hints[0]["text"]  # cycles
    assert all(h["text"] and h["en"] for h in hints)
    assert guest.get(f"/api/live/rooms/{room_id}/messages/").data["messages"] == []


def test_FR_LIVE_03_every_level_has_authored_topics():
    for level in ["N5", "N4", "H1", "H2"]:
        authored = [t for t in services.topics_for(level) if t["slug"] != "free"]
        assert len(authored) >= 6, level
        assert all(len(t["hints"]) == 3 and t["opener"] for t in authored)
    assert [t["slug"] for t in services.topics_for("K1")] == ["free"]  # language-agnostic


def test_FR_LIVE_03_unknown_topic_is_rejected(client_for):
    host, _ = person(client_for)
    assert host.post("/api/live/rooms/", {"topic": "zh-h1-food"}, format="json").status_code == 400


def test_FR_LIVE_03_roleplay_card_uses_a_scenario_of_the_level(client_for):
    call_command("seed_scenarios")
    from dialogue.models import Scenario

    scenario = Scenario.objects.filter(level="N5", published=True).first()
    host, guest, room_id, _, _ = started_room(client_for, scenario=scenario.slug)
    card = guest.get(f"/api/live/rooms/{room_id}/").data["topic"]
    assert card["kind"] == "roleplay" and card["title"] == scenario.title
    assert host.get(f"/api/live/rooms/{room_id}/hint/").data["en"]


def test_FR_LIVE_03_unpublished_roleplay_is_not_offered(client_for):
    call_command("seed_scenarios")
    host, _ = person(client_for)
    offered = {r["slug"] for r in host.get("/api/live/topics/").data["roleplays"]}
    assert "asking-directions" not in offered and "cafe-order" in offered
    response = host.post("/api/live/rooms/", {"scenario": "asking-directions"}, format="json")
    assert response.status_code == 400


def test_FR_LIVE_03_grammar_feedback_is_for_the_author_only(client_for):
    host, guest, room_id, _, _ = started_room(client_for)
    mine = send(host, room_id, "わたしは がくせいだです。").data
    assert mine["feedback"] and mine["feedback"][0]["rule"] == "COPULA_DOUBLE"
    theirs = guest.get(f"/api/live/rooms/{room_id}/messages/").data["messages"][0]
    assert theirs["feedback"] == [] and theirs["client_msg_id"] is None
    assert mine["partner"] == {**theirs}  # what the realtime service forwards to the partner


def test_FR_LIVE_03_grammar_model_is_off_by_default(client_for, fake_llm, settings):
    host, _, room_id, _, _ = started_room(client_for)
    calls = len(fake_llm.calls)
    send(host, room_id, "わたしは がくせいです。")
    assert len(fake_llm.calls) == calls
    assert settings.LIVE_GRAMMAR_LLM is False


def test_FR_LIVE_03_summary_is_private_and_cards_come_only_on_accept(client_for):
    sushi, like = bank("N5", "すし", "すし"), bank("N5", "すき", "すき")
    host, guest, room_id, host_id, guest_id = started_room(client_for)
    send(host, room_id, "わたしは すしが すきです。")
    send(guest, room_id, "そうですか。")
    ended = guest.post(f"/api/live/rooms/{room_id}/end/")
    assert ended.status_code == 200 and ended.data["messages"] == 1
    assert LiveRoom.objects.get(pk=room_id).status == "ended"
    assert send(host, room_id, "まだ").status_code == 409  # ended rooms take no messages

    mine = host.get(f"/api/live/rooms/{room_id}/summary/").data
    assert mine["messages"] == 1 and mine["partner_messages"] == 1
    words = {w["expression"]: w for w in mine["words"]}
    assert {"わたし", "すし", "すき", "そう"} <= set(words)  # every word, both sides
    assert words["すし"]["meaning"] == "of すし" and words["すし"]["mine"] is True
    assert words["そう"]["mine"] is False and words["わたし"]["meaning"] == ""  # not in the list
    assert not any(w["in_deck"] for w in mine["words"])
    assert not Card.objects.filter(user_id__in=[host_id, guest_id]).exists()
    theirs = guest.get(f"/api/live/rooms/{room_id}/summary/").data
    assert theirs["messages"] == 1 and {w["expression"] for w in theirs["words"]} == set(words)

    refused = host.post(
        f"/api/live/rooms/{room_id}/summary/accept/", {"words": ["ねこ"]}, format="json"
    )
    assert refused.status_code == 400
    accepted = host.post(
        f"/api/live/rooms/{room_id}/summary/accept/", {"words": ["すし"]}, format="json"
    )
    assert accepted.status_code == 200 and accepted.data["created"] == 1
    assert list(Card.objects.filter(user_id=host_id).values_list("item_id", flat=True)) == [
        sushi.pk
    ]
    assert not Card.objects.filter(item=like).exists()
    assert not Card.objects.filter(user_id=guest_id).exists()
    assert not ReviewLog.objects.exists()  # live rooms rate no cards (decision 3)


# --- FR-LIVE-04 tutor mode ---------------------------------------------------------------------
def tutor_pair(client_for, **scopes):
    student, student_id = person(client_for, name="Mei")
    teacher, teacher_id = person(client_for, name="Ms Tan", role="tutor")
    link = student.post("/api/tutor-links/", scopes, format="json").data
    assert (
        teacher.post("/api/tutor/join/", {"code": link["code"]}, format="json").status_code == 201
    )
    return student, teacher, link["id"]


def tutor_room(client_for, **scopes):
    student, teacher, link_id = tutor_pair(client_for, **scopes)
    created = teacher.post(
        "/api/live/rooms/", {"mode": "tutor", "tutor_link": link_id}, format="json"
    )
    assert created.status_code == 201, created.data
    joined = student.post("/api/live/rooms/join/", {"code": created.data["code"]}, format="json")
    assert joined.status_code == 200
    return student, teacher, link_id, created.data


def test_FR_LIVE_04_tutor_panel_shows_only_shared_scopes(client_for):
    student, teacher, _, created = tutor_room(client_for, weak_points=False)
    room_id = created["id"]
    assert teacher.get(f"/api/live/rooms/{room_id}/").data["tutor_panel"] is True
    panel = teacher.get(f"/api/live/rooms/{room_id}/tutor-panel/").data
    assert "progress" in panel and "exam_results" in panel and "weak_points" not in panel
    assert student.get(f"/api/live/rooms/{room_id}/tutor-panel/").status_code == 404


def test_FR_LIVE_04_revoked_link_closes_the_panel(client_for):
    student, teacher, link_id, created = tutor_room(client_for)
    student.delete(f"/api/tutor-links/{link_id}/")
    assert teacher.get(f"/api/live/rooms/{created['id']}/tutor-panel/").status_code == 404


def test_FR_LIVE_04_only_the_linked_people_use_a_tutor_room(client_for):
    student, teacher, link_id = tutor_pair(client_for)
    created = teacher.post(
        "/api/live/rooms/", {"mode": "tutor", "tutor_link": link_id}, format="json"
    ).data
    stranger, _ = person(client_for)
    assert (
        stranger.post("/api/live/rooms/join/", {"code": created["code"]}, format="json").status_code
        == 404
    )
    other = stranger.post(
        "/api/live/rooms/", {"mode": "tutor", "tutor_link": link_id}, format="json"
    )
    assert other.status_code == 404


def test_FR_LIVE_04_peer_room_has_no_tutor_panel(client_for):
    host, _, room_id, _, _ = started_room(client_for)
    assert host.get(f"/api/live/rooms/{room_id}/tutor-panel/").status_code == 404


# --- NFR-PRIV-03 consent, members only, deletion, retention -----------------------------------
def test_NFR_PRIV_03_delete_voice_data_blanks_live_voice_messages(client_for, fake_asr):
    host, guest, room_id, host_id, _ = started_room(client_for)
    send(host, room_id, "タイプしました")
    speak(host, room_id)
    response = host.delete("/api/me/voice-data/")
    assert response.status_code == 200 and response.data["transcripts"] == 1
    seen = guest.get(f"/api/live/rooms/{room_id}/messages/").data["messages"]
    assert [m["seq"] for m in seen] == [1, 2]  # sequence kept, no gap for reconnects
    assert seen[0]["text"] == "タイプしました"
    assert seen[1]["text"] == "" and seen[1]["deleted"] is True
    assert not VoiceAttempt.objects.filter(user_id=host_id, kind="live").exists()


def test_NFR_PRIV_03_deleting_an_account_removes_only_its_messages(client_for):
    host, guest, room_id, host_id, guest_id = started_room(client_for)
    send(host, room_id, "ホストです")
    send(guest, room_id, "ゲストです")
    guest.post(f"/api/live/rooms/{room_id}/end/")
    Profile.objects.filter(pk=host_id).delete()  # what delete_account does last
    assert not LiveMessage.objects.filter(author_id=host_id).exists()
    assert not LiveMember.objects.filter(user_id=host_id).exists()
    assert not LiveSummary.objects.filter(user_id=host_id).exists()
    left = guest.get(f"/api/live/rooms/{room_id}/messages/").data["messages"]
    assert [m["text"] for m in left] == ["ゲストです"]


def test_NFR_PRIV_03_purge_removes_rooms_past_retention(client_for, settings):
    host, guest, room_id, _, _ = started_room(client_for)
    send(host, room_id, "こんにちは")
    LiveRoom.objects.filter(pk=room_id).update(
        created_at=timezone.now() - timedelta(days=settings.LIVE_RETENTION_DAYS + 1)
    )
    call_command("purge_live")
    assert not LiveRoom.objects.filter(pk=room_id).exists()
    assert not LiveMessage.objects.filter(room_id=room_id).exists()


# --- NFR-PERF-05 measure-mode runs --------------------------------------------------------------
def test_NFR_PERF_05_latency_run_is_stored_for_members_only(client_for):
    from live.models import LiveLatencyRun

    host, _, room_id, host_id, _ = started_room(client_for)
    body = {"samples_ms": [40.2, 55.0, 61.75], "sent": 5, "lost": 1, "path": "laptop web <-> phone"}
    created = host.post(f"/api/live/rooms/{room_id}/latency/", body, format="json")
    assert created.status_code == 201 and created.data["n"] == 3
    run = LiveLatencyRun.objects.get(pk=created.data["id"])
    assert run.user_id == host_id and run.samples_ms == [40.2, 55.0, 61.8] and run.lost == 1
    stranger, _ = person(client_for)
    assert (
        stranger.post(f"/api/live/rooms/{room_id}/latency/", body, format="json").status_code == 404
    )


def test_NFR_PERF_05_latency_run_is_validated(client_for):
    host, _, room_id, _, _ = started_room(client_for)
    url = f"/api/live/rooms/{room_id}/latency/"
    assert host.post(url, {"samples_ms": [1, 2, 3], "sent": 2}, format="json").status_code == 400
    assert host.post(url, {"samples_ms": [-5], "sent": 1}, format="json").status_code == 400
    assert host.post(url, {"samples_ms": [], "sent": 1}, format="json").status_code == 400


def test_FR_LIVE_03_summary_marks_words_already_in_the_deck(client_for):
    bank("N5", "すし", "すし")
    host, guest, room_id, _, _ = started_room(client_for)
    host.post("/api/cards/from-word/", {"expression": "すし", "reading": "すし"}, format="json")
    send(host, room_id, "すしが すきです。")
    host.post(f"/api/live/rooms/{room_id}/end/")
    words = {
        w["expression"]: w for w in host.get(f"/api/live/rooms/{room_id}/summary/").data["words"]
    }
    assert words["すし"]["in_deck"] is True and words["すき"]["in_deck"] is False
    added = host.post(
        f"/api/live/rooms/{room_id}/summary/accept/", {"words": ["すき"]}, format="json"
    )
    assert added.status_code == 200 and added.data["created"] == 1  # a word outside the list too


# --- ADR-031: Supabase Realtime channel, members only -----------------------------------------
def test_FR_LIVE_02_both_members_get_the_same_private_channel(client_for, settings):
    host, guest, room_id, _, _, _ = open_room(client_for)
    a = host.get(f"/api/live/rooms/{room_id}/").data["channel"]
    b = guest.get(f"/api/live/rooms/{room_id}/").data["channel"]
    assert a == b and re.fullmatch(r"live-[0-9a-f]{32}", a)
    from live import services as live_services
    from live.models import LiveRoom as Room

    assert live_services.channel_name(Room(pk=room_id + 1)) != a  # not derivable from the id
    settings.SECRET_KEY = "another-secret"
    assert host.get(f"/api/live/rooms/{room_id}/").data["channel"] != a


def test_FR_LIVE_01_host_joining_own_code_is_told_why(client_for):
    host, _ = person(client_for)
    created = host.post("/api/live/rooms/", {}, format="json").data
    response = host.post("/api/live/rooms/join/", {"code": created["code"]}, format="json")
    assert response.status_code == 409 and response.data["code"] == "own_room"
    assert LiveMember.objects.filter(room_id=created["id"]).count() == 1


def test_FR_LIVE_05_a_chinese_course_cannot_land_in_a_japanese_room(client_for):
    host, _ = person(client_for, "N5", "ja", "Aki")
    guest, _ = person(client_for, "H1", "zh", "Ben")
    code = host.post("/api/live/rooms/", {}, format="json").data["code"]

    refused = guest.post("/api/live/rooms/join/", {"code": code}, format="json")

    assert refused.status_code == 409
    assert refused.data["code"] == "language_mismatch"
    assert "Japanese" in refused.data["detail"] and "Chinese" in refused.data["detail"]
    assert LiveMember.objects.count() == 1  # nobody was added

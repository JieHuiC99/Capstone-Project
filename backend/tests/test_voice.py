"""Voice practice and spoken turns (FR-VOICE-01..04, NFR-PERF-01/02, NFR-ACC-01).

Real ASR/TTS/FFmpeg are replaced by fakes (config/test_settings.py), so these
tests check the pipeline, scoring and data handling, not model accuracy.
"""

import uuid
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command

from voice import kana
from voice.models import PracticeSentence, VoiceAttempt

pytestmark = pytest.mark.django_db


def recording(name="take.m4a", data=b"fake-aac-bytes"):
    return SimpleUploadedFile(name, data, content_type="audio/mp4")


@pytest.fixture
def sentences():
    call_command("seed_practice_sentences")
    return list(PracticeSentence.objects.all())


# --- Kana-normalised CER and feedback ---------------------------------------------


@pytest.mark.parametrize(
    "ref, hyp, expected",
    [
        ("abc", "abc", 0.0),
        ("abc", "abd", 1 / 3),
        ("abc", "ab", 1 / 3),
        ("abc", "abcd", 1 / 3),
        ("", "", 0.0),
        ("", "a", 1.0),
    ],
)
def test_NFR_ACC_01_error_rate_is_levenshtein_over_reference_length(ref, hyp, expected):
    assert kana.error_rate(ref, hyp) == pytest.approx(expected)


def test_NFR_ACC_01_spelling_variants_score_zero_kana_cer():
    assert kana.kana_cer("私は学生です。", "わたしはがくせいです") == 0.0
    assert kana.raw_cer("私は学生です。", "わたしはがくせいです") > 0


def test_FR_VOICE_03_feedback_marks_the_wrong_word_and_mora():
    result = kana.feedback("駅はどこですか。", "席はどこですか")
    assert 0 < result.score < 100
    by_word = {w["surface"]: w for w in result.words}
    assert not by_word["駅"]["ok"]
    assert by_word["駅"]["reading"] == "えき"
    assert by_word["駅"]["wrong"] == [0]  # the first mora (え) was heard wrongly (FR-VOICE-04)
    assert by_word["どこ"]["ok"]


def test_FR_VOICE_04_inserted_speech_is_reported_as_extra():
    result = kana.feedback("昨日友達と映画を見ました。", "昨日友達と永遠がお見ました。")
    assert result.extra  # kana heard that the reference does not contain
    assert 0 < result.score < 100


def test_FR_VOICE_03_perfect_reading_scores_100():
    result = kana.feedback("駅はどこですか。", "駅はどこですか")
    assert result.score == 100 and all(w["ok"] for w in result.words) and result.extra == ""


def test_FR_VOICE_03_score_is_clamped_at_zero():
    assert kana.score(1.7) == 0 and kana.score(0.0) == 100


# --- Practice endpoint --------------------------------------------------------------


def test_FR_VOICE_01_practice_returns_transcript_score_and_latency(client_for, sentences, fake_asr):
    user_id = uuid.uuid4()
    sentence = PracticeSentence.objects.get(text="私は毎日学校に行きます。")
    fake_asr.text = "私は毎日学校に行きます"
    response = client_for(user_id).post(
        "/api/voice/practice/",
        {"audio": recording(), "sentence_id": sentence.pk, "device": '{"model": "Pixel 6a"}'},
        format="multipart",
    )
    assert response.status_code == 201, response.data
    assert response.data["score"] == 100
    assert response.data["transcript"] == "私は毎日学校に行きます"
    attempt = VoiceAttempt.objects.get(user_id=user_id)
    assert attempt.kind == "practice" and attempt.reference_text == sentence.text
    assert attempt.asr_ms is not None and attempt.decode_ms is not None
    assert attempt.server_ms is not None
    assert attempt.model_versions["asr"] == "fake-asr"
    assert attempt.device == {"model": "Pixel 6a"}
    assert attempt.audio_retained is False


def test_FR_VOICE_03_score_uses_the_evaluation_normalisation(client_for, sentences, fake_asr):
    sentence = PracticeSentence.objects.get(text="昨日友達と映画を見ました。")
    fake_asr.text = "昨日友達と永遠がお見ました。"
    response = client_for(uuid.uuid4()).post(
        "/api/voice/practice/",
        {"audio": recording(), "sentence_id": sentence.pk},
        format="multipart",
    )
    expected = kana.score(kana.kana_cer(sentence.text, fake_asr.text))
    assert response.data["score"] == expected
    assert any(not w["ok"] for w in response.data["words"])


def test_FR_VOICE_01_silence_is_rejected(client_for, sentences, fake_asr):
    fake_asr.text = "  。"
    response = client_for(uuid.uuid4()).post(
        "/api/voice/practice/",
        {"audio": recording(), "sentence_id": sentences[0].pk},
        format="multipart",
    )
    assert response.status_code == 400 and response.data["code"] == "audio_invalid"
    assert not VoiceAttempt.objects.exists()


@pytest.mark.parametrize("seconds, ok", [(0.1, False), (5, True), (16, False)])
def test_FR_VOICE_01_recording_length_limits(client_for, sentences, seconds, ok):
    from voice import engines

    engines.decoder().seconds = seconds
    response = client_for(uuid.uuid4()).post(
        "/api/voice/practice/",
        {"audio": recording(), "sentence_id": sentences[0].pk},
        format="multipart",
    )
    assert (response.status_code == 201) is ok


def test_FR_VOICE_01_oversized_upload_rejected(client_for, sentences, settings):
    settings.VOICE_MAX_UPLOAD_BYTES = 10
    response = client_for(uuid.uuid4()).post(
        "/api/voice/practice/",
        {"audio": recording(data=b"x" * 11), "sentence_id": sentences[0].pk},
        format="multipart",
    )
    assert response.status_code == 400


def test_FR_VOICE_01_missing_engines_return_503(client_for, sentences, settings):
    from voice import engines

    settings.VOICE_ASR = "voice.engines.WhisperASR"
    engines.reset_engines()

    def unavailable():
        raise engines.VoiceUnavailable("not installed")

    engines.asr.cache_clear()
    original = engines.asr
    try:
        engines.asr = unavailable
        response = client_for(uuid.uuid4()).post(
            "/api/voice/practice/",
            {"audio": recording(), "sentence_id": sentences[0].pk},
            format="multipart",
        )
    finally:
        engines.asr = original
    assert response.status_code == 503 and response.data["code"] == "voice_unavailable"


def test_FR_VOICE_03_sentences_for_learner_level(client_for, sentences):
    from accounts.models import Profile

    user_id = uuid.uuid4()
    Profile.objects.create(user_id=user_id, level="N5")
    listed = client_for(user_id).get("/api/voice/sentences/").data
    assert len(listed) == 19 and {s["level"] for s in listed} == {"N5"}


def test_FR_VOICE_02_reference_audio_is_wav(client_for, sentences):
    response = client_for(uuid.uuid4()).get(f"/api/voice/sentences/{sentences[0].pk}/audio/")
    assert response.status_code == 200
    assert response["Content-Type"] == "audio/wav"
    assert b"".join(response.streaming_content)[:4] == b"RIFF"


# --- Spoken conversation turns ------------------------------------------------------


def start_chat(client):
    return client.post("/api/conversations/", {}, format="json").data["id"]


def test_FR_VOICE_02_spoken_turn_replies_with_audio_and_stage_timings(client_for, fake_asr):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    cid = start_chat(client)
    fake_asr.text = "週末に映画を見ました。"

    response = client.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    )

    assert response.status_code == 201, response.data
    learner, partner = response.data["messages"]
    assert learner["text"] == "週末に映画を見ました。" and learner["via"] == "voice"
    assert partner["role"] == "assistant"
    attempt = VoiceAttempt.objects.get(user_id=user_id)
    for stage in ("decode_ms", "asr_ms", "dialogue_ms", "tts_ms", "server_ms"):
        assert getattr(attempt, stage) is not None, stage
    assert attempt.model_versions["tts"] == "fake-tts"

    audio = client.get(f"/api/voice/attempts/{attempt.pk}/audio/")
    assert audio.status_code == 200 and audio["Content-Type"] == "audio/wav"


def test_FR_VOICE_02_server_speech_off_leaves_the_reply_to_the_phone(
    client_for, fake_asr, settings
):
    """ADR-006/008: speech input on, server TTS off -> no synthesis, phone speaks."""
    settings.VOICE_SERVER_TTS_ENABLED = False
    user_id = uuid.uuid4()
    client = client_for(user_id)
    cid = start_chat(client)

    response = client.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    )

    assert response.status_code == 201, response.data
    attempt = VoiceAttempt.objects.get(user_id=user_id)
    assert attempt.model_versions["tts"] == "device" and attempt.tts_ms is None
    assert response.data["attempt"]["has_audio"] is False


def test_FR_VOICE_01_spoken_roleplay_turn_advances_the_scenario(client_for, fake_asr):
    call_command("seed_scenarios")
    from dialogue.models import Scenario

    client = client_for(uuid.uuid4())
    scenario = Scenario.objects.get(slug="asking-directions")
    Scenario.objects.filter(pk=scenario.pk).update(published=True)  # hidden since Phase 4
    cid = client.post(f"/api/scenarios/{scenario.pk}/start/").data["id"]
    fake_asr.text = "駅はどこですか。"
    response = client.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    )
    assert response.data["messages"][1]["state"] == "station"


def test_NFR_PERF_01_phone_reports_end_to_end_time(client_for, fake_asr):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    attempt_id = client.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    ).data["attempt"]["id"]
    response = client.patch(
        f"/api/voice/attempts/{attempt_id}/",
        {"client_total_ms": 3200, "device": {"model": "Pixel 6a", "os": "Android 15"}},
        format="json",
    )
    assert response.status_code == 200 and response.data["client_total_ms"] == 3200
    assert VoiceAttempt.objects.get(pk=attempt_id).device["os"] == "Android 15"


def test_NFR_SEC_01_other_learners_voice_data_is_not_found(client_for, fake_asr):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    cid = start_chat(alice)
    attempt_id = alice.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    ).data["attempt"]["id"]
    assert bob.get(f"/api/voice/attempts/{attempt_id}/").status_code == 404
    assert bob.get(f"/api/voice/attempts/{attempt_id}/audio/").status_code == 404
    patch = bob.patch(f"/api/voice/attempts/{attempt_id}/", {"client_total_ms": 1}, format="json")
    assert patch.status_code == 404
    spoken = bob.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    )
    assert spoken.status_code == 404


def test_NFR_SEC_01_voice_requires_token(api_client):
    assert api_client.post("/api/voice/practice/", {}, format="multipart").status_code == 401
    assert api_client.get("/api/voice/sentences/").status_code == 401


def test_NFR_PRIV_01_reply_audio_is_purged_after_retention(client_for, fake_asr, settings):
    from datetime import timedelta

    from django.utils import timezone

    from voice.services import media_root, purge_expired_reply_audio

    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    client.post(f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart")
    attempt = VoiceAttempt.objects.get()
    path = Path(media_root()) / attempt.reply_audio
    assert path.exists()

    assert purge_expired_reply_audio(now=timezone.now()) == 0  # still within 24 h
    later = timezone.now() + timedelta(hours=settings.VOICE_REPLY_RETENTION_HOURS + 1)
    assert purge_expired_reply_audio(now=later) == 1
    attempt.refresh_from_db()
    assert not path.exists() and attempt.reply_audio == ""
    assert client.get(f"/api/voice/attempts/{attempt.pk}/audio/").status_code == 404


@pytest.mark.parametrize(
    "argv, environ, expected",
    [
        (["manage.py", "runserver", "0.0.0.0:8000"], {"RUN_MAIN": "true"}, True),
        (["manage.py", "runserver", "0.0.0.0:8000"], {}, False),  # autoreload watcher
        (["manage.py", "runserver", "--noreload"], {}, True),
        (["manage.py", "migrate"], {"RUN_MAIN": "true"}, False),
        (["pytest"], {}, False),
    ],
)
def test_NFR_PERF_01_models_warm_up_only_in_the_serving_process(argv, environ, expected):
    from voice.apps import should_warm_up

    assert should_warm_up(argv, environ) is expected


def test_NFR_ACC_01_long_vowel_mark_and_spelling_are_normalised():
    """As in the spike's normaliser, ー is ignored and kanji/kana spellings compare equal (L-18)."""
    assert kana.kana_cer("コーヒーを一杯ください。", "コヒーをいっぱいください") == 0.0
    assert kana.kana_cer("コーヒーを一杯ください。", "紅茶をいっぱいください") > 0


def test_FR_VOICE_02_tts_failure_after_saved_turn_returns_text_not_error(client_for, fake_asr):
    """Review fix F1: the turn is already saved; a TTS failure must not look like a failed turn."""
    from voice import engines

    client = client_for(uuid.uuid4())
    cid = start_chat(client)

    def broken(text):
        raise RuntimeError("piper crashed")

    engines.tts().synthesize = broken
    response = client.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    )
    assert response.status_code == 201
    assert response.data["attempt"]["has_audio"] is False
    assert len(response.data["conversation"]["transcript"]) == 2  # saved exactly once
    attempt = VoiceAttempt.objects.get()
    assert attempt.tts_ms is None and attempt.model_versions["tts"] == "unavailable"


def test_NFR_PRIV_01_oversized_upload_rejected_before_parsing(client_for, sentences, settings):
    """Review fix F3: rejected from Content-Length, so Django never spools it to a temp file."""
    settings.VOICE_MAX_UPLOAD_BYTES = 1000
    response = client_for(uuid.uuid4()).post(
        "/api/voice/practice/",
        {"audio": recording(data=b"x" * 200_000), "sentence_id": sentences[0].pk},
        format="multipart",
    )
    assert response.status_code == 413 and response.data["code"] == "audio_too_large"
    assert not VoiceAttempt.objects.exists()


# --- FR-VOICE-06 shadowing -----------------------------------------------------------------
def test_FR_VOICE_06_shadowing_repeats_are_scored_and_recorded_as_shadowing(
    client_for, sentences, fake_asr
):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    sentence = PracticeSentence.objects.get(text="私は毎日学校に行きます。")
    scores = []
    for heard in ("私は毎日学校に", "私は毎日学校に行きます"):  # a partial, then a full repeat
        fake_asr.text = heard
        response = client.post(
            "/api/voice/practice/",
            {"audio": recording(), "sentence_id": sentence.pk, "mode": "shadowing"},
            format="multipart",
        )
        assert response.status_code == 201, response.data
        scores.append(response.data["score"])
    assert scores[0] < scores[1] == 100
    kinds = set(VoiceAttempt.objects.filter(user_id=user_id).values_list("kind", flat=True))
    assert kinds == {VoiceAttempt.Kind.SHADOWING}


def test_FR_VOICE_06_unknown_mode_is_rejected(client_for, sentences, fake_asr):
    sentence = PracticeSentence.objects.first()
    response = client_for(uuid.uuid4()).post(
        "/api/voice/practice/",
        {"audio": recording(), "sentence_id": sentence.pk, "mode": "karaoke"},
        format="multipart",
    )
    assert response.status_code == 400


@pytest.mark.parametrize(
    ("language", "level", "allowed", "heard_as"),
    [
        ("zh", "H1", ["ja", "zh"], "zh"),
        ("ko", "K1", ["ja", "zh", "ko", "en"], "ko"),  # hosted demo (Groq Whisper)
        ("en", "A1", ["ja", "zh", "ko", "en"], "en"),
        ("ko", "K1", ["ja", "zh"], "ja"),  # laptop service: Korean not offered (L-27)
    ],
)
def test_FR_VOICE_01_spoken_turn_is_heard_in_the_conversations_language(
    client_for, fake_asr, settings, language, level, allowed, heard_as
):
    settings.VOICE_ASR_LANGUAGES = allowed
    client = client_for(uuid.uuid4())
    client.patch("/api/me/", {"target_language": language, "level": level}, format="json")
    cid = start_chat(client)

    response = client.post(
        f"/api/conversations/{cid}/voice/", {"audio": recording()}, format="multipart"
    )

    assert response.status_code == 201, response.data
    assert fake_asr.languages[-1] == heard_as

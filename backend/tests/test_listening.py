"""Listening practice: hear a sentence on the phone, type it, get a score (FR-VOICE-05)."""

import uuid

import pytest
from django.core.management import call_command

from voice.models import PracticeSentence, VoiceAttempt

pytestmark = pytest.mark.django_db

URL = "/api/voice/listening/"


@pytest.fixture
def sentence():
    call_command("seed_practice_sentences")
    return PracticeSentence.objects.order_by("id").first()  # 私は毎日学校に行きます。


def test_FR_VOICE_05_exact_answer_scores_100_and_is_stored(client_for, sentence):
    user_id = uuid.uuid4()
    response = client_for(user_id).post(
        URL, {"sentence_id": sentence.pk, "answer": sentence.text}, format="json"
    )

    assert response.status_code == 201
    assert response.data["score"] == 100 and all(w["ok"] for w in response.data["words"])
    attempt = VoiceAttempt.objects.get(user_id=user_id)
    assert attempt.kind == "listening" and attempt.transcript == sentence.text
    assert attempt.reply_audio == ""  # no audio is involved


def test_FR_VOICE_05_kana_only_answer_counts_in_full(client_for, sentence):
    response = client_for(uuid.uuid4()).post(
        URL,
        {"sentence_id": sentence.pk, "answer": "わたしはまいにちがっこうにいきます"},
        format="json",
    )
    assert response.data["score"] == 100


def test_FR_VOICE_05_wrong_word_is_marked(client_for, sentence):
    response = client_for(uuid.uuid4()).post(
        URL,
        {"sentence_id": sentence.pk, "answer": "わたしはまいにちびょういんにいきます"},
        format="json",
    )
    assert response.data["score"] < 100
    assert any(not w["ok"] for w in response.data["words"])


@pytest.mark.parametrize(
    "body", [{"answer": "x"}, {"sentence_id": 1}, {"sentence_id": 1, "answer": ""}]
)
def test_FR_VOICE_05_invalid_input_rejected(client_for, sentence, body):
    assert client_for(uuid.uuid4()).post(URL, body, format="json").status_code == 400


def test_FR_VOICE_05_works_with_speech_input_off(client_for, sentence, settings):
    settings.VOICE_ASR_ENABLED = False
    response = client_for(uuid.uuid4()).post(
        URL, {"sentence_id": sentence.pk, "answer": sentence.text}, format="json"
    )
    assert response.status_code == 201


def test_FR_PRIV_01_listening_answers_are_deleted_with_voice_data(client_for, sentence):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    client.post(URL, {"sentence_id": sentence.pk, "answer": sentence.text}, format="json")

    client.delete("/api/me/voice-data/")

    assert not VoiceAttempt.objects.filter(user_id=user_id).exists()


def test_NFR_SEC_01_listening_attempts_belong_to_the_caller(client_for, sentence):
    alice, bob = uuid.uuid4(), uuid.uuid4()
    client_for(alice).post(URL, {"sentence_id": sentence.pk, "answer": "あ"}, format="json")
    assert VoiceAttempt.objects.filter(user_id=bob).count() == 0
    assert VoiceAttempt.objects.filter(user_id=alice).count() == 1


def test_NFR_SEC_01_listening_requires_token(api_client, sentence):
    assert (
        api_client.post(
            URL, {"sentence_id": sentence.pk, "answer": "あ"}, format="json"
        ).status_code
        == 401
    )

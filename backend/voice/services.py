"""Voice practice and spoken conversation turns (FR-VOICE-01..04, FR-PRIV-01)."""

import hashlib
import logging
import time
import uuid
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from accounts.models import Profile
from core import languages
from dialogue.conversation import take_turn
from dialogue.models import Conversation
from learning.mistakes import record_missed_words

from . import engines, kana
from .models import PracticeSentence, VoiceAttempt

logger = logging.getLogger(__name__)


def media_root() -> Path:
    root = Path(settings.VOICE_MEDIA_ROOT)
    root.mkdir(parents=True, exist_ok=True)
    return root


def _models_used() -> dict:
    return {"decoder": getattr(engines.decoder(), "name", "unknown"), "asr": engines.asr().name}


def _recognise(data: bytes, language: str = "ja") -> tuple[str, dict]:
    """Decode and transcribe an upload; returns the transcript and stage timings."""
    decoded = engines.decode_upload(data)
    heard = engines.transcribe(decoded.value, language)
    transcript = (heard.value or "").strip()
    timings = {
        "decode_ms": decoded.ms,
        "asr_ms": heard.ms,
        "audio_seconds": round(len(decoded.value) / engines.SAMPLE_RATE, 2),
    }
    if not kana.clean(transcript):
        raise engines.AudioError("No speech was recognised. Please try again, a little louder.")
    return transcript, timings


def practise(
    profile: Profile,
    sentence: PracticeSentence,
    data: bytes,
    device: dict,
    kind: str = VoiceAttempt.Kind.PRACTICE,
):
    """Score a reading (or a shadowing repeat) of a reference sentence (FR-VOICE-01/03/06)."""
    started = time.perf_counter()
    transcript, timings = _recognise(data, engines.asr_language(sentence.level))
    result = languages.for_level(sentence.level).feedback(sentence.text, transcript)
    record_missed_words(profile, result.words, "speaking")  # FR-FSRS-06
    attempt = VoiceAttempt.objects.create(
        user=profile,
        kind=kind,
        sentence=sentence,
        reference_text=sentence.text,
        transcript=transcript,
        cer=round(result.cer, 4),
        score=result.score,
        server_ms=round((time.perf_counter() - started) * 1000),
        model_versions=_models_used(),
        device=device,
        **timings,
    )
    return attempt, result


def listen(profile: Profile, sentence: PracticeSentence, answer: str):
    """Score a typed answer to a sentence the phone spoke (FR-VOICE-05).

    Same kana-normalised comparison as speaking practice, so kana-only answers count in
    full. No audio is involved; the typed answer is stored as the transcript, so voice-data
    deletion (FR-PRIV-01) removes it with the other attempts.
    """
    result = languages.for_level(sentence.level).feedback(sentence.text, answer)
    record_missed_words(profile, result.words, "listening")  # FR-FSRS-06
    attempt = VoiceAttempt.objects.create(
        user=profile,
        kind=VoiceAttempt.Kind.LISTENING,
        sentence=sentence,
        reference_text=sentence.text,
        transcript=answer,
        cer=round(result.cer, 4),
        score=result.score,
        model_versions={"tts": "device"},
    )
    return attempt, result


def repeat_targets(conversation: Conversation) -> set[str]:
    """Sentences a learner may say again in a conversation (FR-VOICE-08): their own messages,
    each one with its grammar fixes applied, and the more natural wordings."""
    from learning.mistakes import corrected

    targets = set()
    for entry in conversation.transcript:
        if entry.get("role") != "user" or entry.get("deleted"):
            continue
        text = entry.get("text", "")
        targets.add(text)
        if entry.get("natural"):
            targets.add(entry["natural"])
        fixed = text
        errors = [f for f in entry.get("feedback", []) if f.get("severity") == "error"]
        for finding in sorted(errors, key=lambda f: f["start"], reverse=True):
            if fixed[finding["start"] : finding["end"]] == finding["span"]:
                fixed = corrected(fixed, finding)
        targets.add(fixed)
    return {t for t in targets if t.strip()}


def repeat(conversation: Conversation, text: str, data: bytes, device: dict):
    """Score the learner saying a sentence from their conversation again (FR-VOICE-08).

    The same kana/jamo/pinyin comparison as speaking practice (L-18: it scores what was heard,
    not the sound itself). Missed words become cards, as in practice (FR-FSRS-06).
    """
    started = time.perf_counter()
    pack = languages.get(conversation.language or languages.DEFAULT)
    transcript, timings = _recognise(data, engines.asr_language_of(conversation.language))
    result = pack.feedback(text, transcript)
    record_missed_words(conversation.user, result.words, "speaking")
    attempt = VoiceAttempt.objects.create(
        user=conversation.user,
        kind=VoiceAttempt.Kind.REPEAT,
        conversation=conversation,
        reference_text=text,
        transcript=transcript,
        cer=round(result.cer, 4),
        score=result.score,
        server_ms=round((time.perf_counter() - started) * 1000),
        model_versions=_models_used(),
        device=device,
        **timings,
    )
    return attempt, result


def save_reply_audio(wav: bytes) -> str:
    name = f"{uuid.uuid4().hex}.wav"
    (media_root() / name).write_bytes(wav)
    return name


def converse(conversation: Conversation, data: bytes, device: dict, turn_id: str = ""):
    """A spoken conversation turn: ASR -> chat or roleplay turn -> TTS (FR-VOICE-01/02).

    Raises AudioError, VoiceUnavailable or DialogueUnavailable before the turn is
    saved, so nothing changes. If speech synthesis fails *after* the turn was
    saved, the turn is still returned (as text, without audio) rather than an
    error, so a retry cannot duplicate it.
    """
    started = time.perf_counter()
    # Heard in the conversation's own language (it was always Japanese before 4 Dec).
    transcript, timings = _recognise(data, engines.asr_language_of(conversation.language))

    turn_started = time.perf_counter()
    updated, entries = take_turn(conversation, transcript, via="voice", turn_id=turn_id)
    dialogue_ms = round((time.perf_counter() - turn_started) * 1000)

    reply_text = entries[-1]["text"]
    if not settings.VOICE_SERVER_TTS_ENABLED:
        spoken, tts_name = None, "device"  # the phone speaks the reply itself (ADR-006)
    else:
        try:
            spoken = engines.synthesize(reply_text)
            tts_name = engines.tts().name
        except Exception:  # any TTS failure: keep the saved turn, just without audio
            logger.exception("Speech synthesis failed after a saved turn; returning text only")
            spoken, tts_name = None, "unavailable"
    attempt = VoiceAttempt.objects.create(
        user=conversation.user,
        kind=VoiceAttempt.Kind.CONVERSATION,
        conversation=conversation,
        transcript=transcript,
        dialogue_ms=dialogue_ms,
        tts_ms=spoken.ms if spoken else None,
        server_ms=round((time.perf_counter() - started) * 1000),
        model_versions={
            **_models_used(),
            "dialogue": entries[-1].get("model", ""),
            "tts": tts_name,
        },
        device=device,
        reply_audio=save_reply_audio(spoken.value) if spoken else "",
        **timings,
    )
    return updated, entries, attempt


def reference_audio(sentence: PracticeSentence) -> Path:
    """Synthesised model reading of a practice sentence, cached on disk (not user data)."""
    digest = hashlib.sha256(f"{engines.tts().name}|{sentence.text}".encode()).hexdigest()[:16]
    path = media_root() / "reference" / f"{sentence.pk}-{digest}.wav"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(engines.synthesize(sentence.text).value)
    return path


def _delete_files(attempts) -> int:
    removed = 0
    for name in attempts.exclude(reply_audio="").values_list("reply_audio", flat=True):
        path = media_root() / Path(name).name  # never follow a stored path outside the root
        if path.exists():
            path.unlink()
            removed += 1
    return removed


def purge_expired_reply_audio(now=None) -> int:
    """Delete reply audio older than the retention period (NFR-PRIV-01)."""
    now = now or timezone.now()
    cutoff = now - timedelta(hours=settings.VOICE_REPLY_RETENTION_HOURS)
    expired = VoiceAttempt.objects.filter(created_at__lt=cutoff).exclude(reply_audio="")
    removed = _delete_files(expired)
    expired.update(reply_audio="")
    return removed


def delete_voice_data(user_id) -> dict:
    """Erase a learner's voice data: attempts, reply audio and voice transcripts (FR-PRIV-01).

    Learner messages that came from speech are blanked in conversation
    transcripts; typed messages and partner replies are kept.
    """
    attempts = VoiceAttempt.objects.filter(user_id=user_id)
    files = _delete_files(attempts)
    with transaction.atomic():
        count, _ = attempts.delete()
        erased = 0
        for conversation in Conversation.objects.select_for_update().filter(user_id=user_id):
            changed = False
            for message in conversation.transcript:
                if message.get("role") == "user" and message.get("via") == "voice":
                    if message.get("text") or message.get("feedback"):
                        message.update(text="", feedback=[], deleted=True)
                        erased += 1
                        changed = True
            if changed:
                conversation.save(update_fields=["transcript", "updated_at"])
        # Push-to-talk messages in live rooms (NFR-PRIV-03); typed ones are kept.
        from live.services import erase_voice_messages

        erased += erase_voice_messages(user_id)
    return {"attempts": count, "audio_files": files, "transcripts": erased}

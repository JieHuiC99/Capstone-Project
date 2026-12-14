"""Live-room logic (FR-LIVE-01..04, NFR-PRIV-03, ADR-020).

Every function takes the caller's Profile and only ever reads rooms the caller is a member of.
Lotl is a facilitator, not a third speaker: hints, grammar feedback and summaries are private
to one member and never become messages in the room's transcript.
"""

import hashlib
import hmac
import json
import time
from datetime import timedelta
from functools import cache

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from accounts.models import Profile
from core import languages
from core.languages import content
from dialogue import grammar
from dialogue.models import Scenario
from learning.models import Card
from learning.vocab import add_word, find_bank_item
from tutoring.models import TutorLink
from voice import engines as voice_engines
from voice.models import VoiceAttempt
from voice.services import _models_used, _recognise

from .models import MAX_MEMBERS, LiveMember, LiveMessage, LiveRoom, LiveSummary

MAX_TEXT = 500
MAX_PAGE = 200
MAX_WORDS = 40  # words offered at the end of a room
MAX_ACCEPT = 20
MAX_FINDINGS = 10

# Any language without authored topics still gets a room: free talk with English prompts.
FREE_TOPIC = {
    "slug": "free",
    "title": "Free talk",
    "title_en": "Free talk",
    "opener": "",
    "opener_en": "Talk about anything you like, in the language you are learning.",
    "hints": [
        {"text": "", "en": "Ask your partner what they did today."},
        {"text": "", "en": "Tell your partner about something you like."},
        {"text": "", "en": "Ask your partner a question about their week."},
    ],
}


class RoomNotFound(Exception):
    """Wrong, expired or foreign code / room: the view answers 404."""


class RoomFull(Exception):
    pass


class OwnRoom(Exception):
    """The host typed their own code while nobody else has joined (one account, two tabs)."""


class LanguageMismatch(Exception):
    """A peer room is in another language than the joiner's course (carries the room's name)."""

    def __init__(self, room_language: str, own_language: str):
        self.room_language = languages.get(room_language).name
        self.own_language = languages.get(own_language).name
        super().__init__(self.room_language)


class NotActive(Exception):
    """The room has not started (both members must consent first) or has ended."""


class BadRequest(Exception):
    pass


# ---------------------------------------------------------------------------
# Topics (backend/content/<code>/live_topics.json)
# ---------------------------------------------------------------------------


@cache
def _topic_file(code: str) -> dict:
    path = content.folder(code) / "live_topics.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"levels": {}}


def topics_for(level: str) -> list[dict]:
    language = languages.language_of_level(level)
    return [*_topic_file(language)["levels"].get(level, []), FREE_TOPIC]


def topic_card(room: LiveRoom) -> dict:
    """The card both members see at the start: an authored topic or a roleplay scenario."""
    if room.scenario_id:
        script = room.scenario.script or {}
        return {
            "kind": "roleplay",
            "slug": room.scenario.slug,
            "title": room.scenario.title,
            "opener_en": script.get("description", ""),
            "roles": script.get("partner_role", ""),
            "vocabulary": script.get("vocabulary", [])[:8],
        }
    topic = next((t for t in topics_for(room.level) if t["slug"] == room.topic), FREE_TOPIC)
    return {"kind": "topic", **{k: v for k, v in topic.items() if k != "hints"}}


def _hints(room: LiveRoom) -> list[dict]:
    if room.scenario_id:
        vocab = (room.scenario.script or {}).get("vocabulary", [])
        return [
            {"text": w.get("expression", ""), "en": f"Try using “{w.get('meaning', '')}”."}
            for w in vocab
        ] or FREE_TOPIC["hints"]
    topic = next((t for t in topics_for(room.level) if t["slug"] == room.topic), FREE_TOPIC)
    return topic["hints"]


def hint(room: LiveRoom, index: int) -> dict:
    hints = _hints(room)
    return {
        **hints[index % len(hints)],
        "index": index % len(hints),
        "count": len(hints),
        "after_seconds": settings.LIVE_HINT_SECONDS,
    }


# ---------------------------------------------------------------------------
# Rooms and membership (FR-LIVE-01, FR-LIVE-04, NFR-PRIV-03)
# ---------------------------------------------------------------------------


def _level_of(profile: Profile) -> str:
    return profile.level or languages.levels_of(profile.target_language)[0]


def member_room(user_id, room_id: int) -> LiveRoom:
    """The room, only if the caller is a member; anything else is RoomNotFound (404).

    Takes the verified token's user id, so the hot paths need no profile lookup.
    """
    room = (
        LiveRoom.objects.select_related("scenario", "tutor_link")
        .filter(pk=room_id, members__user_id=user_id)
        .first()
    )
    if room is None:
        raise RoomNotFound
    return room


def _tutor_link_for(profile: Profile, link_id: int | None) -> TutorLink:
    link = (
        TutorLink.objects.select_related("learner", "tutor")
        .filter(pk=link_id, revoked_at__isnull=True, tutor__isnull=False)
        .first()
    )
    if link is None or profile.pk not in (link.learner_id, link.tutor_id):
        raise RoomNotFound
    return link


def create_room(
    profile: Profile,
    *,
    mode: str = LiveRoom.Mode.PEER,
    topic: str = "",
    scenario: str = "",
    tutor_link: int | None = None,
) -> LiveRoom:
    link = None
    level = _level_of(profile)
    if mode == LiveRoom.Mode.TUTOR:
        link = _tutor_link_for(profile, tutor_link)
        level = _level_of(link.learner)  # the learner's language and level, whoever hosts
    language = languages.language_of_level(level)
    scenario_row = None
    if scenario:
        scenario_row = Scenario.objects.filter(slug=scenario, level=level, published=True).first()
        if scenario_row is None:
            raise BadRequest("That roleplay is not available for this level.")
        topic = ""
    elif topic and topic not in {t["slug"] for t in topics_for(level)}:
        raise BadRequest("That topic is not available for this level.")
    expires = timezone.now() + timedelta(minutes=settings.LIVE_CODE_MINUTES)
    for _ in range(5):  # a clash with another open room's code is very unlikely; retry
        try:
            with transaction.atomic():
                room = LiveRoom.objects.create(
                    host=profile,
                    language=language,
                    level=level,
                    mode=mode,
                    tutor_link=link,
                    topic=topic or ("" if scenario_row else FREE_TOPIC["slug"]),
                    scenario=scenario_row,
                    expires_at=expires,
                )
                LiveMember.objects.create(room=room, user=profile, role=LiveMember.Role.HOST)
            return room
        except IntegrityError:
            continue
    raise IntegrityError("Could not allocate a room code.")


def expire_stale(now=None) -> int:
    """Waiting rooms whose code expired are ended, which frees their code."""
    now = now or timezone.now()
    return LiveRoom.objects.filter(status=LiveRoom.Status.WAITING, expires_at__lte=now).update(
        status=LiveRoom.Status.ENDED, ended_at=now
    )


def join(profile: Profile, code: str) -> LiveRoom:
    code = (code or "").strip().upper()
    now = timezone.now()
    with transaction.atomic():
        room = (
            LiveRoom.objects.select_for_update()
            .filter(code=code, status=LiveRoom.Status.WAITING, expires_at__gt=now)
            .first()
        )
        if room is None:
            raise RoomNotFound
        member = room.members.filter(user=profile).first()
        if member is not None:
            if member.role == LiveMember.Role.HOST and room.members.count() < MAX_MEMBERS:
                raise OwnRoom  # a second tab of the same account is not a partner
            return room  # a guest rejoining is harmless
        if room.members.count() >= MAX_MEMBERS:
            raise RoomFull
        if room.mode == LiveRoom.Mode.PEER and room.language != profile.target_language:
            # Two learners practise the same language; a Chinese course must not drop into a
            # Japanese room and find Japanese everywhere.
            raise LanguageMismatch(room.language, profile.target_language)
        if room.mode == LiveRoom.Mode.TUTOR:
            link = room.tutor_link
            if (
                link is None
                or not link.active
                or profile.pk
                not in (
                    link.learner_id,
                    link.tutor_id,
                )
            ):
                raise RoomNotFound  # a tutor room is only for the two linked people
        LiveMember.objects.create(room=room, user=profile, role=LiveMember.Role.GUEST)
    return room


def consent(room: LiveRoom, user_id) -> LiveRoom:
    """Record the caller's consent; the room starts when both members have consented."""
    now = timezone.now()
    with transaction.atomic():
        room = LiveRoom.objects.select_for_update().get(pk=room.pk)
        if room.status == LiveRoom.Status.ENDED:
            raise NotActive
        LiveMember.objects.filter(room=room, user_id=user_id, consented_at__isnull=True).update(
            consented_at=now
        )
        members = list(room.members.all())
        if (
            room.status == LiveRoom.Status.WAITING
            and len(members) == MAX_MEMBERS
            and all(m.consented_at for m in members)
        ):
            room.status = LiveRoom.Status.ACTIVE
            room.started_at = now
            room.save(update_fields=["status", "started_at"])
    return room


def channel_name(room: LiveRoom) -> str:
    """The room's Supabase Realtime broadcast channel (ADR-031).

    Derived from the room and the server's secret, so only members (who get it from this
    endpoint) can find it. The channel only carries "something changed" signals and typing,
    never message text: every member still pulls messages from Django with their own token.
    """
    digest = hmac.new(
        settings.SECRET_KEY.encode(), f"live-room:{room.pk}".encode(), hashlib.sha256
    ).hexdigest()
    return f"live-{digest[:32]}"


def state(room: LiveRoom, user_id) -> dict:
    members = list(room.members.select_related("user").order_by("joined_at"))
    is_member = any(m.user_id == user_id for m in members)
    return {
        "id": room.pk,
        "code": room.code if room.status == LiveRoom.Status.WAITING else None,
        "qr_text": f"LOTL-LIVE:{room.code}" if room.status == LiveRoom.Status.WAITING else None,
        "status": room.status,
        "mode": room.mode,
        "language": room.language,
        "level": room.level,
        "expires_at": room.expires_at,
        "started_at": room.started_at,
        "ended_at": room.ended_at,
        "last_seq": room.last_seq,
        "channel": channel_name(room) if is_member else None,
        "topic": topic_card(room),
        "hint_after_seconds": settings.LIVE_HINT_SECONDS,
        "voice_available": voice_available(room),
        "me": next((m.role for m in members if m.user_id == user_id), None),
        "members": [
            {
                "role": m.role,
                "name": m.user.display_name or ("Host" if m.role == "host" else "Partner"),
                "you": m.user_id == user_id,
                "consented": m.consented_at is not None,
            }
            for m in members
        ],
        "tutor_panel": room.mode == LiveRoom.Mode.TUTOR
        and room.tutor_link is not None
        and room.tutor_link.tutor_id == user_id,
    }


# ---------------------------------------------------------------------------
# Messages (FR-LIVE-02), feedback for the author only (FR-LIVE-03)
# ---------------------------------------------------------------------------


def message_json(message: LiveMessage, viewer_id) -> dict:
    """The message as one member sees it: feedback and the client id only for its author."""
    mine = message.author_id == viewer_id
    return {
        "seq": message.seq,
        "author": "me" if mine else "partner",
        "text": message.text,
        "via": message.via,
        "deleted": message.deleted,
        "client_msg_id": message.client_msg_id if mine else None,
        "feedback": message.feedback if mine else [],
        "created_at": message.created_at,
    }


def partner_json(message: LiveMessage) -> dict:
    """What the other member may see; the realtime service forwards exactly this (ADR-020)."""
    return message_json(message, viewer_id=None)


def post_message(
    room_id: int, user_id, text: str, client_msg_id: str, via: str = "text"
) -> tuple[LiveMessage, bool]:
    """Store a message with the next sequence number; a resend returns the stored one.

    Few database round trips, because every one of them is paid to the Supabase region on the
    delivery path (NFR-PERF-05): one query checks membership and locks the room, then the
    duplicate check, the counter and the insert. Grammar rules (fast, ADR-004) run inside;
    the model's suggestions, if switched on, are added after the commit so delivery never
    waits for the model.
    """
    text = (text or "").strip()
    if not text:
        raise BadRequest("The message is empty.")
    if len(text) > MAX_TEXT:
        raise BadRequest(f"Messages are limited to {MAX_TEXT} characters.")
    with transaction.atomic():
        room = (
            LiveRoom.objects.select_for_update(of=("self",))
            .filter(pk=room_id, members__user_id=user_id)
            .first()
        )
        if room is None:
            raise RoomNotFound
        existing = LiveMessage.objects.filter(
            room=room, author_id=user_id, client_msg_id=client_msg_id
        ).first()
        if existing:
            return existing, False
        if room.status != LiveRoom.Status.ACTIVE:
            raise NotActive
        pack = languages.for_level(room.level)
        room.last_seq += 1
        room.save(update_fields=["last_seq"])
        message = LiveMessage.objects.create(
            room=room,
            seq=room.last_seq,
            author_id=user_id,
            text=text,
            via=via,
            client_msg_id=client_msg_id,
            feedback=grammar.check(text, use_llm=False, pack=pack).findings,
        )
    if settings.LIVE_GRAMMAR_LLM:
        message.feedback = grammar.check(text, use_llm=True, pack=pack).findings
        message.save(update_fields=["feedback"])
    return message, True


def messages_after(room: LiveRoom, after: int) -> list[LiveMessage]:
    return list(room.messages.filter(seq__gt=max(after, 0)).order_by("seq")[:MAX_PAGE])


class LanguageUnsupported(Exception):
    """The speech service cannot recognise this room's language (ja and zh only, L-27)."""


def voice_available(room: LiveRoom) -> bool:
    return settings.VOICE_ASR_ENABLED and room.language in settings.VOICE_ASR_LANGUAGES


def recognise_turn(room: LiveRoom, user_id, audio: bytes, device: dict) -> VoiceAttempt:
    """Push-to-talk, step 1: recognise the recording; nothing is sent yet.

    The speaker sees what was heard and decides: send it, or say it again (speaking practice:
    if the recogniser heard something else, the pronunciation may need work). The recording is
    decoded in memory and dropped; only the transcript and the stage timings are kept, as a
    voice attempt of kind "live" (NFR-PRIV-01, NFR-PERF-05).
    """
    if not voice_available(room):
        raise LanguageUnsupported
    if room.status != LiveRoom.Status.ACTIVE:
        raise NotActive
    started = time.perf_counter()
    transcript, timings = _recognise(audio, voice_engines.asr_language(room.level))
    return VoiceAttempt.objects.create(
        user_id=user_id,
        kind=VoiceAttempt.Kind.LIVE,
        transcript=transcript,
        server_ms=round((time.perf_counter() - started) * 1000),
        model_versions=_models_used(),
        device=device,
        **timings,
    )


def send_voice_turn(room_id: int, user_id, attempt_id: int, client_msg_id: str):
    """Push-to-talk, step 2: send the recognised text as it was heard (not editable)."""
    attempt = VoiceAttempt.objects.filter(
        pk=attempt_id, user_id=user_id, kind=VoiceAttempt.Kind.LIVE
    ).first()
    if attempt is None:
        raise RoomNotFound
    used = LiveMessage.objects.filter(voice_attempt=attempt).first()
    if used:
        return used, False
    message, created = post_message(
        room_id, user_id, attempt.transcript, client_msg_id, via=LiveMessage.Via.VOICE
    )
    if created:
        message.voice_attempt = attempt
        message.save(update_fields=["voice_attempt"])
    return message, created


# ---------------------------------------------------------------------------
# End and summary (FR-LIVE-03): cards are made only when the member accepts
# ---------------------------------------------------------------------------


def _words(room: LiveRoom, texts: list[str]) -> list[dict]:
    pack = languages.for_level(room.level)
    seen, out = set(), []
    for text in texts:
        for token in pack.tokens(text):
            if not token.get("addable", True):
                continue
            expression = token.get("base") or token.get("surface")
            if not expression or expression in seen:
                continue
            seen.add(expression)
            out.append({"expression": expression, "reading": token.get("reading", "")})
    return out


def _summary_payload(room: LiveRoom, member: LiveMember, messages: list[LiveMessage]) -> dict:
    """Every word from the chat, both sides, so the member can save any of them as a card.

    The app cannot know what someone learnt; it offers the words. Meanings come from the word
    list when the word is in it; words already in the member's deck are marked.
    """
    mine = [m for m in messages if m.author_id == member.user_id and not m.deleted]
    theirs = [m for m in messages if m.author_id != member.user_id and not m.deleted]
    used = {w["expression"] for w in _words(room, [m.text for m in mine])}
    levels = languages.levels_of(room.language)
    words = []
    for word in _words(room, [m.text for m in messages if not m.deleted])[:MAX_WORDS]:
        item = find_bank_item(word["expression"], word["reading"], levels)
        expression = (
            item.content.get("expression", word["expression"]) if item else word["expression"]
        )
        in_deck = Card.objects.filter(
            user_id=member.user_id, item__content__expression=expression
        ).exists()
        words.append(
            {
                "expression": expression,
                "reading": (item.content.get("reading") if item else "") or word["reading"],
                "meaning": item.content.get("meaning", "") if item else "",
                "mine": word["expression"] in used,
                "in_deck": in_deck,
            }
        )
    findings = [f for m in mine for f in (m.feedback or [])][:MAX_FINDINGS]
    started = room.started_at or room.created_at
    return {
        "messages": len(mine),
        "voice_messages": sum(1 for m in mine if m.via == LiveMessage.Via.VOICE),
        "partner_messages": len(theirs),
        "minutes": round(((room.ended_at or timezone.now()) - started).total_seconds() / 60, 1),
        "words": words,
        "findings": findings,
    }


def end(room: LiveRoom) -> LiveRoom:
    """End the room for both members and write each member's private summary."""
    now = timezone.now()
    with transaction.atomic():
        room = LiveRoom.objects.select_for_update().get(pk=room.pk)
        if room.status != LiveRoom.Status.ENDED:
            room.status = LiveRoom.Status.ENDED
            room.ended_at = now
            room.save(update_fields=["status", "ended_at"])
        messages = list(room.messages.order_by("seq"))
        for member in room.members.all():
            if not LiveSummary.objects.filter(room=room, user_id=member.user_id).exists():
                LiveSummary.objects.create(
                    room=room,
                    user_id=member.user_id,
                    payload=_summary_payload(room, member, messages),
                )
    return room


def own_summary(room: LiveRoom, user_id) -> LiveSummary:
    summary = LiveSummary.objects.filter(room=room, user_id=user_id).first()
    if summary is None:
        raise RoomNotFound
    return summary


def accept(summary: LiveSummary, profile: Profile, expressions: list[str]) -> list:
    """Add the chosen words from this chat as the member's cards (no card before this)."""
    offered = {w["expression"]: w for w in summary.payload.get("words", [])}
    unknown = [e for e in expressions if e not in offered]
    if unknown:
        raise BadRequest("Only words from this summary can be added.")
    added = [
        add_word(
            profile,
            offered[e]["expression"],
            offered[e].get("reading", ""),
            offered[e].get("meaning", ""),
        )
        for e in dict.fromkeys(expressions)
    ]
    summary.accepted_at = timezone.now()
    summary.save(update_fields=["accepted_at"])
    return added


# ---------------------------------------------------------------------------
# Privacy (NFR-PRIV-03)
# ---------------------------------------------------------------------------


def erase_voice_messages(user_id) -> int:
    """Blank the caller's push-to-talk messages; the sequence numbers stay (no gaps)."""
    return (
        LiveMessage.objects.filter(author_id=user_id, via=LiveMessage.Via.VOICE)
        .exclude(deleted=True, text="")
        .update(text="", feedback=[], deleted=True)
    )


def purge(now=None) -> dict:
    """Delete rooms older than LIVE_RETENTION_DAYS (messages and summaries go with them)."""
    now = now or timezone.now()
    expired = expire_stale(now)
    cutoff = now - timedelta(days=settings.LIVE_RETENTION_DAYS)
    deleted, _ = LiveRoom.objects.filter(created_at__lt=cutoff).delete()
    return {"expired": expired, "deleted_rows": deleted}

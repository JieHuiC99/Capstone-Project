"""Handling one learner message in a conversation (FR-CHAT-01, FR-CHAT-02)."""

import time

from django.db import transaction
from django.utils import timezone

from core import languages
from core.languages import curriculum
from learning.mistakes import record_grammar_mistakes
from learning.targets import readings_for, target_words, used_targets
from learning.vocab import add_word

from . import grammar, level, roleplay, translate
from .models import Conversation
from .replies import generate_reply

# Messages of context sent to the model; small models degrade on long prompts.
# 14 Dec: 10 lost answers from six turns back ("no brother", then asked about the brother).
HISTORY_MESSAGES = 30
# Older learner messages are kept as short notes in the system prompt instead.
MAX_FACTS = 12
MAX_FACT_CHARS = 80

# Said every turn, so the partner builds on what it has been told (14 Dec).
MEMORY_RULE = (
    "Remember what the learner has told you. Never ask again about something they have "
    "already answered (if they said they have no brother, do not ask about a brother). "
    "React to what they just said, then ask about something new."
)


def _now_iso() -> str:
    return timezone.now().isoformat()


def learner_facts(transcript: list[dict]) -> str:
    """What the learner said before the history window, as short notes for the prompt."""
    older = transcript[:-HISTORY_MESSAGES] if len(transcript) > HISTORY_MESSAGES else []
    said = [m["text"].strip() for m in older if m.get("role") == "user" and m.get("text")]
    notes = [text[:MAX_FACT_CHARS] for text in said[-MAX_FACTS:] if text]
    if not notes:
        return ""
    return "Earlier, the learner told you:\n" + "\n".join(f"- {n}" for n in notes)


def memory_note(transcript: list[dict]) -> str:
    facts = learner_facts(transcript)
    return f"{MEMORY_RULE}\n{facts}" if facts else MEMORY_RULE


def model_history(transcript: list[dict]) -> list[dict]:
    recent = transcript[-HISTORY_MESSAGES:]
    return [{"role": m["role"], "content": m["text"]} for m in recent]


def _mistakes_to_cards(conversation: Conversation, entry: dict) -> None:
    """FR-FSRS-06: rule-based errors in this message become "Fix the sentence" cards."""
    made = record_grammar_mistakes(conversation.user, entry["text"], entry["feedback"])
    if made:
        entry["mistake_cards"] = len(made)


def pack_of(conversation: Conversation):
    """The language pack of a conversation (ADR-011)."""
    return languages.get(conversation.language or languages.DEFAULT)


def learner_entry(
    text: str,
    via: str = "text",
    pack=None,
    level_code: str | None = None,
    turn_id: str = "",
    original: str = "",
) -> dict:
    """The learner's message with grammar feedback (rules + LLM, ADR-004).

    ``via`` is "text" or "voice"; voice transcripts can be erased on request (FR-PRIV-01).
    ``checked_by`` says whether the AI check ran (FR-CHAT-02); ``natural`` is the AI's more
    natural wording, kept only if it is at the learner's level (FR-CHAT-09). ``turn_id`` is
    the app's id for this send, so a retry after a timeout is not saved twice. ``original`` is
    what the learner typed in their own language when ``text`` is Lotl's version of it.
    """
    feedback = grammar.check(text, pack=pack)
    natural = feedback.natural
    if natural and pack is not None and level.enabled(pack):
        # The learner's own words are allowed, as in the partner's replies.
        allow = level.allow_keys(pack, [text])
        checked = level.check(natural, level.course_level(pack, level_code), pack, allow)
        if not checked.ok and checked.mode == "enforce":
            natural = ""
    entry = {
        "role": "user",
        "text": text,
        "via": via,
        "feedback": feedback.findings,
        "feedback_ms": feedback.llm_ms,
        "checked_by": feedback.checked_by,
        "created_at": _now_iso(),
    }
    if natural:
        entry["natural"] = natural
        if feedback.natural_meaning:
            entry["natural_meaning"] = feedback.natural_meaning
    if pack is not None:
        if words := level.learner_words(text, level_code, pack):
            entry["words"] = words
    if turn_id:
        entry["turn_id"] = turn_id
    if original:
        entry["original"] = original
    return entry


def find_turn(transcript: list[dict], turn_id: str) -> list[dict] | None:
    """The saved learner message with ``turn_id`` and the replies after it, if any."""
    if not turn_id:
        return None
    for i, entry in enumerate(transcript):
        if entry.get("role") == "user" and entry.get("turn_id") == turn_id:
            end = i + 1
            while end < len(transcript) and transcript[end].get("role") != "user":
                end += 1
            return transcript[i:end]
    return None


def partner_entry(reply, pack=None, **extra) -> dict:
    pack = pack or languages.get(languages.DEFAULT)
    tokens = pack.tokens(reply.text)
    # FR-CHAT-07: mark the out-of-level words that are still in the text (a glossed reply, or
    # a report-only language) so the app can underline them with their level and meaning.
    if reply.level_check in (level.LEVEL_GLOSSED, level.LEVEL_REPORTED):
        tokens = level.annotate_tokens(
            tokens, level.LevelResult(reply.level, "enforce", reply.out_of_level)
        )
    return {
        "role": "assistant",
        "text": reply.text,
        "model": reply.model,
        "latency_ms": reply.latency_ms,
        "filter": reply.filter,
        "rejected": list(reply.rejected),
        "tokens": tokens,
        **reply.level_fields(),
        "created_at": _now_iso(),
        **extra,
    }


def learner_level(user, pack) -> str:
    """The learner's level in this pack's language (FR-LANG-05 keeps one per language)."""
    levels = user.levels or {}
    return levels.get(pack.code) or user.level


def level_allow(conversation: Conversation, text: str, pack, targets=()) -> frozenset[str]:
    """Words the partner may use whatever their level (FR-CHAT-07): the learner's own words
    in this conversation, their target words, and the scenario's vocabulary."""
    learner = [m["text"] for m in conversation.transcript if m.get("role") == "user"]
    words = list(targets)
    if conversation.scenario_id:
        script = conversation.scenario.script
        words += [w["expression"] for w in script.get("vocabulary", [])]
        words += curriculum.scenario_words(pack.code).get(script.get("slug", ""), [])
    return level.allow_keys(pack, [*learner, text], words)


def turn_index(transcript: list[dict], entries: list[dict]) -> int:
    """Where ``entries`` start in ``transcript`` (the end, unless a saved turn was returned)."""
    turn_id = entries[0].get("turn_id") if entries else None
    if turn_id:
        for i, entry in enumerate(transcript):
            if entry.get("role") == "user" and entry.get("turn_id") == turn_id:
                return i
    return len(transcript) - len(entries)


class ConversationFinished(Exception):
    """The conversation was completed (e.g. by a concurrent message) before this append."""


class DuplicateTurn(Exception):  # noqa: N818 (a signal, not an error)
    """This send was already saved (a retry after a timeout); carries the saved turn."""

    def __init__(self, conversation: Conversation, entries: list[dict]):
        super().__init__("duplicate turn")
        self.conversation = conversation
        self.entries = entries


def append(conversation_id: int, entries: list[dict], **fields) -> Conversation:
    """Append entries atomically under a row lock; returns the updated conversation.

    Raises ConversationFinished if the conversation has been completed meanwhile:
    two simultaneous messages at a roleplay's last step must not both be added.
    """
    # No select_related here: PostgreSQL refuses FOR UPDATE on the nullable side
    # of an outer join (scenario is nullable); the scenario loads lazily if needed.
    with transaction.atomic():
        locked = Conversation.objects.select_for_update().get(pk=conversation_id)
        turn_id = entries[0].get("turn_id", "") if entries else ""
        if (saved := find_turn(locked.transcript, turn_id)) is not None:
            raise DuplicateTurn(locked, saved)
        if locked.completed_at:
            raise ConversationFinished()
        locked.transcript = [*locked.transcript, *entries]
        for name, value in fields.items():
            setattr(locked, name, value)
        locked.save()
    return locked


def roleplay_turn(
    conversation: Conversation, text: str, via: str = "text", turn_id: str = "", original: str = ""
) -> tuple[Conversation, list[dict]]:
    """Roleplay: the scenario's state machine decides the partner's authored line.

    On reaching a final state, the scenario's vocabulary becomes flashcards
    (FR-RP-02; adding is idempotent, so no duplicates).
    """
    started = time.perf_counter()
    script = conversation.scenario.script
    pack = pack_of(conversation)
    user = learner_entry(text, via, pack, learner_level(conversation.user, pack), turn_id, original)
    _mistakes_to_cards(conversation, user)
    step = roleplay.advance(script, conversation.state, text)
    fields = {"state": step.state_after}
    added = []
    if step.completed:
        fields["completed_at"] = timezone.now()
        for word in script.get("vocabulary", []):
            result = add_word(conversation.user, **word)
            if result.card_created:
                added.append(word["expression"])
    partner = {
        "role": "assistant",
        "text": step.line,
        "model": "script",
        "latency_ms": step.classify_ms,
        "filter": "authored",
        "rejected": [],
        "tokens": pack.tokens(step.line),
        "state": step.state_after,
        "intent": step.intent,
        "matched_by": step.matched_by,
        "hint": step.hint,
        "completed": step.completed,
        "vocabulary_added": added,
        "total_ms": round((time.perf_counter() - started) * 1000),
        "created_at": _now_iso(),
    }
    # Guided café (FR-RP-01): every barista line carries its step, goal and example phrases.
    if script["states"].get(step.state_after, {}).get("goal"):
        partner.update(roleplay.guide(script, step.state_after))
    updated = append(conversation.pk, [user, partner], **fields)
    return updated, [user, partner]


def chat_turn(
    conversation: Conversation, text: str, via: str = "text", turn_id: str = "", original: str = ""
) -> tuple[Conversation, list[dict]]:
    """Free chat: grammar feedback on the learner's text, then the partner's reply.

    The model is called outside any database transaction so no row stays locked
    while it runs. Raises ``DialogueUnavailable`` if the model is unreachable.
    """
    started = time.perf_counter()
    pack = pack_of(conversation)
    learner = learner_level(conversation.user, pack)
    user = learner_entry(text, via, pack, learner, turn_id, original)
    _mistakes_to_cards(conversation, user)
    history = [*model_history(conversation.transcript), {"role": "user", "content": text}]
    # FR-CHAT-05: ask the partner to reuse the learner's weakest words (from FSRS).
    targets = target_words(conversation.user)
    # The per-language level (FR-LANG-05), the same one the reply is checked against.
    prompt = pack.chat_prompt(learner) + "\n" + memory_note(conversation.transcript)
    if targets:
        prompt += "\n" + pack.targets_note(targets)
    allow = level_allow(conversation, text, pack, targets)
    reply = generate_reply(prompt, history, pack, level=learner, allow=allow)
    total_ms = round((time.perf_counter() - started) * 1000)
    used = used_targets(reply.text, targets, readings_for(conversation.user, targets))
    partner = partner_entry(reply, pack, total_ms=total_ms, targets=targets, targets_used=used)
    updated = append(conversation.pk, [user, partner])
    return updated, [user, partner]


def take_turn(conversation: Conversation, text: str, via: str = "text", turn_id: str = ""):
    """Dispatch to free chat or roleplay according to the conversation's mode.

    A send whose ``turn_id`` is already saved returns the saved turn, without calling any
    model again (a retry after the app timed out).
    """
    if (saved := find_turn(conversation.transcript, turn_id)) is not None:
        return conversation, saved
    # 15 Dec: typed in the learner's own language? Put it into the course language first; the
    # grammar feedback and the reply then work on Lotl's sentence, and the app shows both.
    original = ""
    if via == "text" and translate.needs_target(text, conversation.language or languages.DEFAULT):
        original, text = text, translate.to_target(text, pack_of(conversation))
    try:
        if conversation.mode == Conversation.Mode.ROLEPLAY:
            return roleplay_turn(conversation, text, via, turn_id, original)
        return chat_turn(conversation, text, via, turn_id, original)
    except DuplicateTurn as dup:  # saved by a concurrent request meanwhile
        return dup.conversation, dup.entries

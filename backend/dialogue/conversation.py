"""Handling one learner message in a conversation (FR-CHAT-01, FR-CHAT-02)."""

import time

from django.db import transaction
from django.utils import timezone

from core import languages
from core.languages import curriculum
from learning.mistakes import record_grammar_mistakes
from learning.targets import readings_for, target_words, used_targets
from learning.vocab import add_word

from . import grammar, level, roleplay
from .models import Conversation
from .replies import generate_reply

# Messages of context sent to the model; small models degrade on long prompts.
HISTORY_MESSAGES = 10


def _now_iso() -> str:
    return timezone.now().isoformat()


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


def learner_entry(text: str, via: str = "text", pack=None) -> dict:
    """The learner's message with grammar feedback (rules + LLM, ADR-004).

    ``via`` is "text" or "voice"; voice transcripts can be erased on request (FR-PRIV-01).
    """
    feedback = grammar.check(text, pack=pack)
    return {
        "role": "user",
        "text": text,
        "via": via,
        "feedback": feedback.findings,
        "feedback_ms": feedback.llm_ms,
        "created_at": _now_iso(),
    }


def partner_entry(reply, pack=None, **extra) -> dict:
    pack = pack or languages.get(languages.DEFAULT)
    tokens = pack.tokens(reply.text)
    if reply.level_check == level.LEVEL_GLOSSED:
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


class ConversationFinished(Exception):
    """The conversation was completed (e.g. by a concurrent message) before this append."""


def append(conversation_id: int, entries: list[dict], **fields) -> Conversation:
    """Append entries atomically under a row lock; returns the updated conversation.

    Raises ConversationFinished if the conversation has been completed meanwhile:
    two simultaneous messages at a roleplay's last step must not both be added.
    """
    # No select_related here: PostgreSQL refuses FOR UPDATE on the nullable side
    # of an outer join (scenario is nullable); the scenario loads lazily if needed.
    with transaction.atomic():
        locked = Conversation.objects.select_for_update().get(pk=conversation_id)
        if locked.completed_at:
            raise ConversationFinished()
        locked.transcript = [*locked.transcript, *entries]
        for name, value in fields.items():
            setattr(locked, name, value)
        locked.save()
    return locked


def roleplay_turn(
    conversation: Conversation, text: str, via: str = "text"
) -> tuple[Conversation, list[dict]]:
    """Roleplay: the scenario's state machine decides the partner's authored line.

    On reaching a final state, the scenario's vocabulary becomes flashcards
    (FR-RP-02; adding is idempotent, so no duplicates).
    """
    started = time.perf_counter()
    script = conversation.scenario.script
    pack = pack_of(conversation)
    user = learner_entry(text, via, pack)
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
    updated = append(conversation.pk, [user, partner], **fields)
    return updated, [user, partner]


def chat_turn(
    conversation: Conversation, text: str, via: str = "text"
) -> tuple[Conversation, list[dict]]:
    """Free chat: grammar feedback on the learner's text, then the partner's reply.

    The model is called outside any database transaction so no row stays locked
    while it runs. Raises ``DialogueUnavailable`` if the model is unreachable.
    """
    started = time.perf_counter()
    pack = pack_of(conversation)
    user = learner_entry(text, via, pack)
    _mistakes_to_cards(conversation, user)
    history = [*model_history(conversation.transcript), {"role": "user", "content": text}]
    # FR-CHAT-05: ask the partner to reuse the learner's weakest words (from FSRS).
    targets = target_words(conversation.user)
    prompt = pack.chat_prompt(conversation.user.level)
    if targets:
        prompt += "\n" + pack.targets_note(targets)
    allow = level_allow(conversation, text, pack, targets)
    reply = generate_reply(
        prompt, history, pack, level=learner_level(conversation.user, pack), allow=allow
    )
    total_ms = round((time.perf_counter() - started) * 1000)
    used = used_targets(reply.text, targets, readings_for(conversation.user, targets))
    partner = partner_entry(reply, pack, total_ms=total_ms, targets=targets, targets_used=used)
    updated = append(conversation.pk, [user, partner])
    return updated, [user, partner]


def take_turn(conversation: Conversation, text: str, via: str = "text"):
    """Dispatch to free chat or roleplay according to the conversation's mode."""
    if conversation.mode == Conversation.Mode.ROLEPLAY:
        return roleplay_turn(conversation, text, via)
    return chat_turn(conversation, text, via)

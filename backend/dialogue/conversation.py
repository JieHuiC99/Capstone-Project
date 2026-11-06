"""Handling one learner message in a conversation (FR-CHAT-01, FR-CHAT-02)."""

import time

from django.db import transaction
from django.utils import timezone

from . import grammar
from .models import Conversation
from .prompts import chat_system_prompt
from .replies import generate_reply
from .words import tokens

# Messages of context sent to the model; small models degrade on long prompts.
HISTORY_MESSAGES = 10


def _now_iso() -> str:
    return timezone.now().isoformat()


def model_history(transcript: list[dict]) -> list[dict]:
    recent = transcript[-HISTORY_MESSAGES:]
    return [{"role": m["role"], "content": m["text"]} for m in recent]


def learner_entry(text: str) -> dict:
    """The learner's message with grammar feedback (rules + LLM, ADR-004)."""
    feedback = grammar.check(text)
    return {
        "role": "user",
        "text": text,
        "feedback": feedback.findings,
        "feedback_ms": feedback.llm_ms,
        "created_at": _now_iso(),
    }


def partner_entry(reply, **extra) -> dict:
    return {
        "role": "assistant",
        "text": reply.text,
        "model": reply.model,
        "latency_ms": reply.latency_ms,
        "filter": reply.filter,
        "rejected": list(reply.rejected),
        "tokens": tokens(reply.text),
        "created_at": _now_iso(),
        **extra,
    }


def append(conversation_id: int, entries: list[dict], **fields) -> Conversation:
    """Append entries atomically under a row lock; returns the updated conversation."""
    with transaction.atomic():
        locked = (
            Conversation.objects.select_for_update()
            .select_related("scenario")
            .get(pk=conversation_id)
        )
        locked.transcript = [*locked.transcript, *entries]
        for name, value in fields.items():
            setattr(locked, name, value)
        locked.save()
    return locked


def chat_turn(conversation: Conversation, text: str) -> tuple[Conversation, list[dict]]:
    """Free chat: grammar feedback on the learner's text, then the partner's reply.

    The model is called outside any database transaction so no row stays locked
    while it runs. Raises ``DialogueUnavailable`` if the model is unreachable.
    """
    started = time.perf_counter()
    user = learner_entry(text)
    history = [*model_history(conversation.transcript), {"role": "user", "content": text}]
    reply = generate_reply(chat_system_prompt(conversation.user.level), history)
    total_ms = round((time.perf_counter() - started) * 1000)
    partner = partner_entry(reply, total_ms=total_ms)
    updated = append(conversation.pk, [user, partner])
    return updated, [user, partner]

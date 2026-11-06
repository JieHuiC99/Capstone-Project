"""Generate a filtered dialogue reply (FR-CHAT-01, L-14)."""

from dataclasses import dataclass

from .filters import language_problem
from .llm import get_client
from .prompts import FALLBACK_REPLY, STRICT_RETRY_NOTE

# How the language filter treated a reply; stored with each message as evidence for L-14.
FILTER_OK = "ok"
FILTER_RETRIED = "retried"
FILTER_FALLBACK = "fallback"


@dataclass(frozen=True)
class Reply:
    text: str
    latency_ms: int  # total model time, including any retry
    model: str
    filter: str
    rejected: tuple[str, ...] = ()  # reasons the rejected attempts failed


def generate_reply(system_prompt: str, history: list[dict]) -> Reply:
    """Ask the model for a reply; retry once with a stricter note, then fall back.

    ``history`` is a list of ``{"role": "user" | "assistant", "content": str}``.
    Raises ``DialogueUnavailable`` if the model cannot be reached.
    """
    client = get_client()
    messages = [{"role": "system", "content": system_prompt}, *history]
    first = client.chat(messages)
    problem = language_problem(first.text)
    if problem is None:
        return Reply(first.text, first.latency_ms, first.model, FILTER_OK)

    retry_messages = [*messages, {"role": "system", "content": STRICT_RETRY_NOTE}]
    second = client.chat(retry_messages, temperature=0.3)
    latency = first.latency_ms + second.latency_ms
    second_problem = language_problem(second.text)
    if second_problem is None:
        return Reply(second.text, latency, second.model, FILTER_RETRIED, (problem,))
    return Reply(FALLBACK_REPLY, latency, second.model, FILTER_FALLBACK, (problem, second_problem))

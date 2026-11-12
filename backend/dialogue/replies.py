"""Generate a filtered dialogue reply (FR-CHAT-01, L-14)."""

from dataclasses import dataclass

from core import languages

from .llm import get_client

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


def generate_reply(system_prompt: str, history: list[dict], pack=None) -> Reply:
    """Ask the model for a reply; retry once with a stricter note, then fall back.

    ``history`` is a list of ``{"role": "user" | "assistant", "content": str}``. The
    language pack (default Japanese) decides what counts as a reply in the right language.
    Raises ``DialogueUnavailable`` if the model cannot be reached.
    """
    pack = pack or languages.get(languages.DEFAULT)
    language_problem = pack.reply_problem
    client = get_client()
    messages = [{"role": "system", "content": system_prompt}, *history]
    first = client.chat(messages)
    problem = language_problem(first.text)
    if problem is None:
        return Reply(first.text, first.latency_ms, first.model, FILTER_OK)

    retry_messages = [*messages, {"role": "system", "content": pack.strict_note()}]
    second = client.chat(retry_messages, temperature=0.3)
    latency = first.latency_ms + second.latency_ms
    second_problem = language_problem(second.text)
    if second_problem is None:
        return Reply(second.text, latency, second.model, FILTER_RETRIED, (problem,))
    return Reply(
        pack.fallback_reply(), latency, second.model, FILTER_FALLBACK, (problem, second_problem)
    )

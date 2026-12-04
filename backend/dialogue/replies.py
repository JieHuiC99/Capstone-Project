"""Generate a filtered, level-checked dialogue reply (FR-CHAT-01, FR-CHAT-07, L-14).

Every AI reply a learner reads goes through ``generate_reply``. Each attempt is checked twice:

1. the language filter (L-14): the reply must be in the pack's language;
2. the level checker (ADR-019): its words and grammar must be at the learner's level.

A failed attempt is retried with a note (a stricter language note, or one naming the
out-of-level words): up to ``LEVEL_MAX_RETRIES`` retries in all when the level check is on,
and never more than one for language (as before, L-14). After that the authored fallback is
used: the pack's line for a language failure, or an in-level line (or the glossed reply,
``LEVEL_ON_FAIL = "gloss"``) for a level failure. Report-only languages are checked and
stored but never retried for level.
"""

from dataclasses import dataclass

from django.conf import settings

from core import languages

from . import level as levels
from . import llm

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
    level: str | None = None  # the learner level the reply was checked against
    level_check: str = levels.LEVEL_OFF
    out_of_level: tuple[dict, ...] = ()  # of the reply as sent, or of the last rejected one
    level_retries: int = 0  # attempts rejected for level

    def level_fields(self) -> dict:
        """What is stored with the message (FR-CHAT-07)."""
        return {
            "level": self.level,
            "level_check": self.level_check,
            "out_of_level": list(self.out_of_level),
            "level_retries": self.level_retries,
        }


def generate_reply(
    system_prompt: str,
    history: list[dict],
    pack=None,
    *,
    level: str | None = None,
    allow: frozenset[str] = frozenset(),
) -> Reply:
    """Ask the model for a reply in the pack's language at ``level``.

    ``history`` is a list of ``{"role": "user" | "assistant", "content": str}``. ``level`` is
    the learner's level code (N5, H1 ...); a level of another language means the pack's first
    level. ``allow`` holds extra accepted words (see ``level.allow_keys``).
    Raises ``DialogueUnavailable`` if the model cannot be reached.
    """
    pack = pack or languages.get(languages.DEFAULT)
    checked = levels.enabled(pack)
    level = levels.course_level(pack, level) if checked else None
    max_retries = settings.LEVEL_MAX_RETRIES if checked else 1
    messages = [{"role": "system", "content": system_prompt}, *history]
    # The certificate-tuned model was trained with a level tag in its system prompt
    # (FR-CHAT-08); the base model gets the prompt unchanged.
    tag = levels.level_tag(level or levels.course_level(pack, None) or "")
    tuned = [{"role": "system", "content": f"{system_prompt}\n{tag}"}, *history]
    note: list[dict] = []
    rejected: list[str] = []
    latency, level_retries, language_failures = 0, 0, 0
    last_level: levels.LevelResult | None = None
    last_failed_text, completion = "", None
    for attempt in range(max_retries + 1):
        completion = llm.chat(
            pack.code,
            [*messages, *note],
            tuned_messages=[*tuned, *note],
            temperature=0.7 if attempt == 0 else 0.3,
        )
        latency += completion.latency_ms
        problem = pack.reply_problem(completion.text)
        if problem is not None:
            rejected.append(problem)
            language_failures += 1
            last_failed_text = ""
            if language_failures > 1:  # one language retry, as before (L-14)
                break
            note = [{"role": "system", "content": pack.strict_note()}]
            continue
        result = levels.check(completion.text, level, pack, allow) if checked else None
        if result is None or result.ok or result.mode != "enforce":
            status = (
                levels.LEVEL_OFF
                if result is None
                else levels.LEVEL_REPORTED
                if not result.ok
                else levels.LEVEL_OK
                if level_retries == 0
                else levels.LEVEL_RETRIED
            )
            return Reply(
                completion.text,
                latency,
                completion.model,
                FILTER_OK if attempt == 0 else FILTER_RETRIED,
                tuple(rejected),
                level,
                status,
                result.out_of_level if result else (),
                level_retries,
            )
        level_retries += 1
        rejected.append("level")
        last_level, last_failed_text = result, completion.text
        note = [{"role": "system", "content": levels.retry_note(result, pack)}]

    model = completion.model
    if last_failed_text and last_level is not None:
        # The last attempt was in the right language but out of level.
        if settings.LEVEL_ON_FAIL == "gloss":
            return Reply(
                last_failed_text,
                latency,
                model,
                FILTER_RETRIED,
                tuple(rejected),
                level,
                levels.LEVEL_GLOSSED,
                last_level.out_of_level,
                level_retries,
            )
        text = levels.fallback_line(level, pack, turn=len(history) // 2)
        return Reply(
            text,
            latency,
            model,
            FILTER_FALLBACK,
            tuple(rejected),
            level,
            levels.LEVEL_FALLBACK,
            last_level.out_of_level,
            level_retries,
        )
    return Reply(
        pack.fallback_reply(),
        latency,
        model,
        FILTER_FALLBACK,
        tuple(rejected),
        level,
        levels.LEVEL_FALLBACK if checked else levels.LEVEL_OFF,
        last_level.out_of_level if last_level else (),
        level_retries,
    )

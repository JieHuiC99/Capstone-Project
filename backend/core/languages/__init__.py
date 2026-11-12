"""Language packs: everything that depends on the language being learnt (ADR-011).

The rest of the system (FSRS scheduling, conversations, roleplay state machines,
speech scoring, dashboards) is language-agnostic and asks the learner's pack for:

* ``tokens(text)``: tappable words in a partner reply (surface, base, reading, ...)
* ``surfaces(text)``: word surfaces, for roleplay pattern matching
* ``grammar(text)``: curated grammar findings (rule-based, ADR-004)
* ``feedback(reference, heard)``: speech/listening score with per-word marks
* ``reply_problem(text)``: why a model reply is not in this language (L-14)
* ``chat_prompt(level)``, ``strict_note()``, ``fallback_reply()``, ``grammar_llm_prompt()``:
  dialogue model wording
* ``tts_locale``, ``asr_language``: the phone voice and the Whisper language

Each JLPT/TOPIK/HSK/CEFR level code is two characters and belongs to exactly one
language, so a level also tells us the language (N5 -> ja, K1 -> ko, H1 -> zh, A1 -> en).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field


@dataclass(frozen=True)
class LanguagePack:
    code: str  # ISO 639-1
    name: str  # English name
    native: str  # name in the language itself
    framework: str  # certification the levels follow
    levels: dict[str, str]  # level code -> label, e.g. {"N5": "JLPT N5"}
    tts_locale: str
    asr_language: str
    tokens: Callable[[str], list[dict]]
    surfaces: Callable[[str], list[str]]
    grammar: Callable[[str], list[dict]]
    feedback: Callable[[str, str], object]
    reply_problem: Callable[[str], str | None]
    chat_prompt: Callable[[str], str]
    strict_note: Callable[[], str]  # added when a reply was not in this language
    fallback_reply: Callable[[], str]  # authored line used after two rejected replies
    grammar_llm_prompt: Callable[[], str]
    # FR-CHAT-05: asks the partner to reuse the learner's weakest words, in this language.
    targets_note: Callable[[list[str]], str] = lambda words: (
        "If it is natural, use some of these words in your reply: " + ", ".join(words) + "."
    )
    # Content readiness: a pack is offered to learners only when it has content.
    has_alphabet_lessons: bool = False
    extra: dict = field(default_factory=dict)


_PACKS: dict[str, LanguagePack] = {}


def register(pack: LanguagePack) -> LanguagePack:
    for level in pack.levels:
        assert len(level) == 2, level
        for other in _PACKS.values():
            taken = other.code != pack.code and level in other.levels
            assert not taken, f"{level} already belongs to {other.code}"
    _PACKS[pack.code] = pack
    return pack


_loaded = False


def _load() -> None:
    # A flag, not "is _PACKS empty": importing one pack module directly registers it early.
    global _loaded
    if _loaded:
        return
    _loaded = True
    from . import ja  # noqa: F401  (registers itself)

    for optional in ("ko", "zh", "en"):
        try:
            __import__(f"{__name__}.{optional}")
        except ModuleNotFoundError as exc:
            if exc.name != f"{__name__}.{optional}":
                raise


def packs() -> list[LanguagePack]:
    _load()
    return list(_PACKS.values())


def get(code: str) -> LanguagePack:
    _load()
    return _PACKS[code]


DEFAULT = "ja"

# Fixed by the certifications themselves, so it does not depend on which packs are installed.
LANGUAGE_LEVELS: dict[str, list[str]] = {
    "ja": ["N5", "N4"],  # JLPT
    "ko": ["K1", "K2"],  # TOPIK I levels 1-2
    "zh": ["H1", "H2"],  # HSK 1-2
    "en": ["A1", "A2"],  # CEFR
}


def language_of_level(level: str) -> str:
    """The language a level belongs to; unknown or empty levels mean the default (ja)."""
    for code, levels in LANGUAGE_LEVELS.items():
        if level in levels:
            return code
    return DEFAULT


def levels_of(language: str) -> list[str]:
    return list(LANGUAGE_LEVELS.get(language, LANGUAGE_LEVELS[DEFAULT]))


def is_available(code: str) -> bool:
    """A language can be chosen once its pack is installed."""
    _load()
    return code in _PACKS


def for_level(level: str) -> LanguagePack:
    return get(language_of_level(level))


def all_levels() -> list[tuple[str, str]]:
    return [(code, label) for pack in packs() for code, label in pack.levels.items()]

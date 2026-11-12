"""Japanese (JLPT N5-N4): the first language pack, wrapping the existing modules unchanged."""

from . import LanguagePack, register


def _tokens(text: str) -> list[dict]:
    from dialogue.words import tokens

    return tokens(text)


def _surfaces(text: str) -> list[str]:
    from core import japanese

    return japanese.surfaces(text)


def _grammar(text: str) -> list[dict]:
    from dialogue.grammar import rule_findings

    return rule_findings(text)


def _feedback(reference: str, heard: str):
    from voice import kana

    return kana.feedback(reference, heard)


def _reply_problem(text: str) -> str | None:
    from dialogue.filters import language_problem

    return language_problem(text)


def _chat_prompt(level: str) -> str:
    from dialogue.prompts import chat_system_prompt

    return chat_system_prompt(level)


def _strict_note() -> str:
    from dialogue.prompts import STRICT_RETRY_NOTE

    return STRICT_RETRY_NOTE


def _fallback() -> str:
    from dialogue.prompts import FALLBACK_REPLY

    return FALLBACK_REPLY


def _targets_note(words: list[str]) -> str:
    return "できれば、次の言葉を自然に使ってください：" + "、".join(words) + "。"


def _grammar_prompt() -> str:
    from dialogue.prompts import GRAMMAR_SYSTEM_PROMPT

    return GRAMMAR_SYSTEM_PROMPT


JA = register(
    LanguagePack(
        code="ja",
        name="Japanese",
        native="日本語",
        framework="JLPT",
        levels={"N5": "JLPT N5", "N4": "JLPT N4"},
        tts_locale="ja-JP",
        asr_language="ja",
        tokens=_tokens,
        surfaces=_surfaces,
        grammar=_grammar,
        feedback=_feedback,
        reply_problem=_reply_problem,
        chat_prompt=_chat_prompt,
        strict_note=_strict_note,
        fallback_reply=_fallback,
        grammar_llm_prompt=_grammar_prompt,
        targets_note=_targets_note,
        has_alphabet_lessons=True,
    )
)

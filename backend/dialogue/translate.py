"""FR-CHAT-11: subtitles for Lotl's replies, translated on request (9 Dec feedback).

A reply is translated only when the learner has subtitles on, so a turn is never slower for
those who don't. The translation is stored on the transcript entry, so each line is translated
once. Japanese, Korean and Chinese go into English; the English course is glossed in Malay
(FR-LANG-04), so its subtitles are Malay.
"""

import re

from django.conf import settings
from django.db import transaction

from core import languages

from . import llm
from .models import Conversation

INTO = {"en": "Malay"}
MAX_TOKENS = 200


# Han, kana and Hangul: a subtitle that still holds these was not translated (the small model
# sometimes answers in Chinese). English and Malay subtitles never legitimately contain them.
_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]")


# The script each course is written in. A message with none of it was typed in the learner's own
# language (or in romaji), and is put into the course language first (15 Dec).
_SCRIPT = {
    "ja": re.compile(r"[\u3040-\u30ff\u3400-\u9fff]"),
    "zh": re.compile(r"[\u3400-\u9fff]"),
    "ko": re.compile(r"[\uac00-\ud7af\u1100-\u11ff]"),
}
_LETTER = re.compile(r"[^\W\d_]")


def needs_target(text: str, code: str) -> bool:
    """True when ``text`` is not written in the course language and should be translated into it.

    Japanese, Chinese and Korean are told apart by script. English has no script of its own, so
    only a message written in another script counts (a Malay or Spanish sentence typed into the
    English course is left as it is: L-90). Numbers, emoji and one-off symbols are never
    translated.
    """
    if not _LETTER.search(text):
        return False
    script = _SCRIPT.get(code)
    if script is not None:
        return script.search(text) is None
    return _CJK.search(text) is not None


class NotTranslatable(ValueError):
    """The index is not one of Lotl's messages."""


def target_language(code: str) -> str:
    return INTO.get(code, "English")


def _clean(text: str) -> str:
    line = next((part.strip() for part in text.strip().splitlines() if part.strip()), "")
    return line.strip().strip('"“”「」').strip()


def translate(conversation: Conversation, index: int) -> str:
    """The translation of transcript entry ``index`` (an assistant message), cached on it."""
    transcript = conversation.transcript
    if not 0 <= index < len(transcript) or transcript[index].get("role") != "assistant":
        raise NotTranslatable(index)
    entry = transcript[index]
    if entry.get("translation"):
        return entry["translation"]
    pack = languages.get(conversation.language or languages.DEFAULT)
    into = target_language(pack.code)
    # Called outside a transaction, so the row is not locked while the model works.
    translation = ""
    for attempt in range(2):
        strict = (
            f" Your answer must be written in {into} using the Latin alphabet only. "
            f"Never answer in Chinese, Japanese or Korean."
            if attempt
            else ""
        )
        reply = llm.get_client().chat(
            [
                {
                    "role": "system",
                    "content": (
                        f"Translate the user's {pack.name} text into natural, simple {into}. "
                        f"Reply with the {into} translation only: no notes, no quotes, "
                        f"no romanization.{strict}"
                    ),
                },
                {"role": "user", "content": entry["text"]},
            ],
            max_tokens=MAX_TOKENS,
            temperature=0.2,
            model=settings.DIALOGUE_MODEL,
        )
        translation = _clean(reply.text)
        if translation and not _CJK.search(translation):
            break
        translation = ""
    if not translation:
        raise llm.DialogueUnavailable("empty translation")
    with transaction.atomic():
        locked = Conversation.objects.select_for_update().get(pk=conversation.pk)
        saved = list(locked.transcript)
        if index < len(saved) and saved[index].get("text") == entry["text"]:
            saved[index] = {**saved[index], "translation": translation}
            locked.transcript = saved
            locked.save(update_fields=["transcript", "updated_at"])
    return translation


def to_target(text: str, pack) -> str:
    """``text`` (typed in the learner's own language) as a short, natural sentence in the course
    language, for a beginner. Raises ``DialogueUnavailable`` rather than returning something that
    is not in the course language."""
    script = _SCRIPT.get(pack.code)
    for attempt in range(2):
        strict = (
            f" Write the sentence in {pack.name} only. Do not answer in any other language."
            if attempt
            else ""
        )
        reply = llm.get_client().chat(
            [
                {
                    "role": "system",
                    "content": (
                        f"The user is learning {pack.name} and wrote what they want to say "
                        f"in their own language. Say it in natural, simple {pack.name} that a "
                        f"beginner could use. Reply with the {pack.name} sentence only: no "
                        f"notes, no quotes, no romanization, no translation.{strict}"
                    ),
                },
                {"role": "user", "content": text},
            ],
            max_tokens=MAX_TOKENS,
            temperature=0.2,
            model=settings.DIALOGUE_MODEL,
        )
        result = _clean(reply.text)
        in_course_language = (
            script.search(result) is not None if script else not _CJK.search(result)
        )
        if result and in_course_language:
            return result
    raise llm.DialogueUnavailable("could not put the message into the course language")

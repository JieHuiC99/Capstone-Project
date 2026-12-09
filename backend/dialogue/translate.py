"""FR-CHAT-11: subtitles for Lotl's replies, translated on request (9 Dec feedback).

A reply is translated only when the learner has subtitles on, so a turn is never slower for
those who don't. The translation is stored on the transcript entry, so each line is translated
once. Japanese, Korean and Chinese go into English; the English course is glossed in Malay
(FR-LANG-04), so its subtitles are Malay.
"""

from django.conf import settings
from django.db import transaction

from core import languages

from . import llm
from .models import Conversation

INTO = {"en": "Malay"}
MAX_TOKENS = 200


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
    reply = llm.get_client().chat(
        [
            {
                "role": "system",
                "content": (
                    f"Translate the user's {pack.name} text into natural, simple {into}. "
                    f"Reply with the {into} translation only: no notes, no quotes, no romanization."
                ),
            },
            {"role": "user", "content": entry["text"]},
        ],
        max_tokens=MAX_TOKENS,
        temperature=0.2,
        model=settings.DIALOGUE_MODEL,
    )
    translation = _clean(reply.text)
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

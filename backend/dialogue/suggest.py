"""Guided conversation (14 Dec): replies a complete beginner could say next.

Only asked for when the learner turns Guided on in Talk with Lotl. One model call returns two
short replies to Lotl's latest message, each with its meaning; replies above the learner's
level are dropped, and each keeps its tokens so the app can show the reading.
"""

import json
import re

from django.conf import settings

from core import languages

from . import level, llm
from .conversation import learner_level
from .models import Conversation
from .translate import target_language

MAX_SUGGESTIONS = 2
MAX_CHARS = 60
MAX_TOKENS = 220


class NothingToAnswer(Exception):
    """The conversation has no message from Lotl to answer yet."""


def prompt(language_name: str, into: str) -> str:
    return (
        f"You help a complete beginner answer in {language_name}. Read the conversation and "
        f"write {MAX_SUGGESTIONS} different short, very easy replies the learner could say "
        "next to the last question, in the first person, using only basic beginner words. "
        f'Reply with JSON only: {{"replies": [{{"text": "...", "meaning": "..."}}]}}, where '
        f'"meaning" is the {into} translation.'
    )


def parse(raw: str) -> list[dict]:
    """Pure helper: the replies in the model's JSON; anything malformed is skipped."""
    match = re.search(r"\{.*\}", raw, re.S)
    try:
        data = json.loads(match.group(0) if match else raw)
    except (json.JSONDecodeError, TypeError):
        return []
    out = []
    for item in data.get("replies", []) if isinstance(data, dict) else []:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text", "")).strip()[:MAX_CHARS]
        meaning = str(item.get("meaning", "")).strip()[: MAX_CHARS * 2]
        if text and text not in {o["text"] for o in out}:
            out.append({"text": text, "meaning": meaning})
    return out[:MAX_SUGGESTIONS]


def suggest(conversation: Conversation) -> list[dict]:
    transcript = conversation.transcript
    if not any(m.get("role") == "assistant" for m in transcript):
        raise NothingToAnswer()
    pack = languages.get(conversation.language or languages.DEFAULT)
    recent = [{"role": m["role"], "content": m["text"]} for m in transcript[-6:] if m.get("text")]
    reply = llm.get_client().chat(
        [{"role": "system", "content": prompt(pack.name, target_language(pack.code))}, *recent],
        max_tokens=MAX_TOKENS,
        temperature=0.6,
        json_output=True,
        model=settings.DIALOGUE_MODEL,
    )
    learner = learner_level(conversation.user, pack)
    out = []
    for item in parse(reply.text):
        if level.enabled(pack):
            checked = level.check(item["text"], level.course_level(pack, learner), pack)
            if not checked.ok and checked.mode == "enforce":
                continue
        out.append({**item, "tokens": pack.tokens(item["text"])})
    return out

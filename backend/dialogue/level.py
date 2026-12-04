"""Runtime level checker: every AI reply speaks at the learner's level (FR-CHAT-07, ADR-019).

A reply is out of level when it uses a word that is not listed at the learner's level or
below, or a grammar point above it. Always allowed, whatever their level:

* names and numbers (the analyser never judges them);
* the curriculum's own allow-list (interjections such as へえ);
* words the learner used in this conversation, and the learner's own target words;
* words the caller passes in ``allow``: persona nouns, scenario vocabulary.

``generate_reply`` retries with a note naming the out-of-level words and then, if the reply
is still out of level, replaces it with an authored line (``LEVEL_ON_FAIL = "fallback"``) or
keeps it with the out-of-level words glossed (``"gloss"``). The language filter (L-14) runs
first and is unchanged; this module only adds the level check.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field

from django.conf import settings

from core import languages
from core.languages import curriculum

# How the level check treated a reply; stored with each message (FR-CHAT-07).
LEVEL_OK = "ok"  # first in-level attempt
LEVEL_RETRIED = "retried"  # in level after one or more retries
LEVEL_FALLBACK = "fallback"  # still out of level; replaced by an authored line
LEVEL_GLOSSED = "glossed"  # still out of level; kept, with glosses
LEVEL_REPORTED = "reported"  # report-only language: checked, nothing changed
LEVEL_OFF = "off"  # no curriculum for this language, or the check is switched off


@dataclass(frozen=True)
class LevelResult:
    level: str
    mode: str  # "enforce" or "report"
    out_of_level: tuple[dict, ...] = field(default_factory=tuple)

    @property
    def ok(self) -> bool:
        return not self.out_of_level

    def words(self) -> list[str]:
        return list(dict.fromkeys(item["surface"] for item in self.out_of_level))


def level_tag(level: str) -> str:
    """The tag the certificate-tuned model was trained with (FR-CHAT-08, training/)."""
    return f"<level={level}>"


def course_level(pack, level: str | None) -> str | None:
    """The level to check against: ``level`` if it belongs to the pack, else its first."""
    levels = list(pack.levels)
    if level in levels:
        return level
    return levels[0] if levels else None


def enabled(pack) -> bool:
    return settings.LEVEL_CHECK and curriculum.get(pack.code) is not None


def allow_keys(pack, texts: Iterable[str] = (), words: Iterable[str] = ()) -> frozenset[str]:
    """Keys to accept: every word in ``texts`` (the learner's messages) plus ``words``."""
    keys = {curriculum.normalise_key(pack.code, w) for w in words if w}
    for text in texts:
        analysis = curriculum.analyse(pack.code, text)
        for unit in analysis.words if analysis else ():
            keys.update(unit.keys)
    return frozenset(keys)


def check(text: str, level: str, pack=None, allow: frozenset[str] = frozenset()) -> LevelResult:
    """Judge ``text`` against ``level`` (cumulative: N4 means N5 + N4)."""
    pack = pack or languages.get(languages.DEFAULT)
    cur = curriculum.get(pack.code)
    analysis = curriculum.analyse(pack.code, text)
    if cur is None or analysis is None:
        return LevelResult(level, "off")
    found = []
    for unit in analysis.words:
        if any(k in cur.allow or k in allow for k in unit.keys):
            continue
        listed = [cur.level_of_key[k] for k in unit.keys if k in cur.level_of_key]
        lowest = min(listed, key=cur.rank) if listed else None
        if cur.above(lowest, level):
            gloss = next((cur.gloss[k] for k in unit.keys if k in cur.gloss), "")
            item = {"surface": unit.surface, "base": unit.base, "kind": "word", "level": lowest}
            if gloss:
                item["gloss"] = gloss
            found.append(item)
    for hit in analysis.grammar:
        if cur.above(hit.level, level):
            found.append(
                {
                    "surface": hit.surface,
                    "kind": "grammar",
                    "id": hit.id,
                    "label": hit.label,
                    "level": hit.level,
                }
            )
    return LevelResult(level, cur.mode, tuple(found))


def retry_note(result: LevelResult, pack) -> str:
    cur = curriculum.get(pack.code)
    words = "、" if pack.code in ("ja", "zh") else ", "
    return cur.retry_note.format(label=cur.label(result.level), words=words.join(result.words()))


def fallback_line(level: str, pack, turn: int = 0) -> str:
    """An authored in-level line; ``turn`` rotates through them so replies vary."""
    cur = curriculum.get(pack.code)
    lines = cur.fallback.get(level) or next(iter(cur.fallback.values()))
    return lines[turn % len(lines)]


def annotate_tokens(tokens: list[dict], result: LevelResult | None) -> list[dict]:
    """Mark out-of-level words in tappable tokens with their level and gloss (``gloss`` mode)."""
    if not result or result.ok:
        return tokens
    by_surface = {i["surface"]: i for i in result.out_of_level if i["kind"] == "word"}
    by_base = {i.get("base"): i for i in result.out_of_level if i["kind"] == "word"}
    out = []
    for token in tokens:
        item = by_surface.get(token["surface"]) or by_base.get(token.get("base"))
        if item:
            token = {**token, "level": item["level"]}
            if item.get("gloss"):
                token["gloss"] = item["gloss"]
        out.append(token)
    return out


MAX_LEARNER_WORDS = 4


def learner_words(text: str, level: str | None, pack) -> list[dict]:
    """Listed words the learner used, with their level (FR-CHAT-09 vocabulary feedback).

    Words above the learner's level come first, marked ``stretch``: they are praised, never
    penalised (the learner may use any word). Unlisted words, names and numbers are skipped.
    """
    if not settings.LEVEL_CHECK:
        return []
    cur = curriculum.get(pack.code)
    analysis = curriculum.analyse(pack.code, text)
    if cur is None or analysis is None:
        return []
    level = course_level(pack, level)
    seen, out = set(), []
    for unit in analysis.words:
        listed = [cur.level_of_key[k] for k in unit.keys if k in cur.level_of_key]
        if not listed or unit.surface in seen:
            continue
        seen.add(unit.surface)
        lowest = min(listed, key=cur.rank)
        item = {"surface": unit.surface, "level": lowest, "label": cur.label(lowest)}
        if level and cur.above(lowest, level):
            item["stretch"] = True
        if gloss := next((cur.gloss[k] for k in unit.keys if k in cur.gloss), ""):
            item["gloss"] = gloss
        out.append(item)
    out.sort(key=lambda i: not i.get("stretch"))
    return out[:MAX_LEARNER_WORDS]

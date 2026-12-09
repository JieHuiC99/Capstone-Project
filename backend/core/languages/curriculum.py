"""Curriculum inventories: the words and grammar of each certificate level (FR-CHAT-06).

Read from ``backend/content/<code>/curriculum/`` (ADR-019):

* ``<level>.json``  words of one level, made by ``scripts/build_curriculum.py`` from the
  community lists named in ``SOURCES.md``. ``includes`` lists the lower levels, so the N4
  inventory is N5 + N4. The N5 file points at the flashcard list instead of copying it.
* ``beyond.json``   words of the levels above the course (N3–N1, HSK 3+, B1–B2), used to say
  *which* level an out-of-level word belongs to and, for Japanese, to gloss it.
* ``rules.json``    written by hand: level order, grammar detectors, allow-list, the retry
  note and the authored fallback lines.

``analyse(code, text)`` splits a reply into the units the level checker judges: content words
(each with the keys it may be listed under) and grammar points found by the detectors.
Particles, auxiliaries, punctuation, numbers and names are not judged as words.
"""

from __future__ import annotations

import csv
import json
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from django.conf import settings

ROOT = Path(settings.BASE_DIR) / "content"


def _folder(code: str) -> Path:
    return ROOT / code / "curriculum"


def to_hiragana(text: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in text)


# List markers: "～語" (a suffix), "けっこん (する)", "しまった (かん)".
LIST_MARKS = re.compile(r"[～~]|\s*[(（][^)）]*[)）]")


def normalise_key(code: str, word: str) -> str:
    word = LIST_MARKS.sub("", word).strip()
    if code == "ja":
        return to_hiragana(word)
    if code == "en":
        return word.lower()
    return word


@dataclass(frozen=True)
class Curriculum:
    code: str
    certificate: str
    levels: tuple[str, ...]  # lowest first, including the levels beyond the course
    labels: dict[str, str]
    mode: str  # "enforce" (retry, then fall back) or "report" (store the result only)
    level_of_key: dict[str, str]  # normalised word -> lowest level it is listed at
    gloss: dict[str, str]  # normalised word -> meaning, where the source has one
    grammar: tuple[dict, ...]
    allow: frozenset[str]
    allow_phrases: tuple[str, ...]  # multi-character allow entries, removed before analysis
    retry_note: str
    fallback: dict[str, list[str]]

    def rank(self, level: str) -> int:
        return self.levels.index(level) if level in self.levels else len(self.levels)

    def above(self, found: str | None, level: str) -> bool:
        """Is a unit listed at ``found`` (None = not listed anywhere) above ``level``?"""
        return found is None or self.rank(found) > self.rank(level)

    def label(self, level: str) -> str:
        return self.labels.get(level, level)

    def course_levels(self) -> list[str]:
        return list(self.fallback)


def _read_words(code: str, data: dict) -> list[dict]:
    if "vocabulary_file" in data:
        path = Path(settings.BASE_DIR) / data["vocabulary_file"]
        with path.open(encoding="utf-8") as f:
            return [
                {
                    "expression": [x.strip() for x in r["expression"].split(";") if x.strip()],
                    "reading": [x.strip() for x in r["reading"].split(";") if x.strip()],
                    "meaning": r.get("meaning", ""),
                }
                for r in csv.DictReader(f)
            ]
    return data.get("vocabulary", [])


@cache
def get(code: str) -> Curriculum | None:
    """The curriculum of a language, or None if it has none (Korean, for now)."""
    folder = _folder(code)
    rules_path = folder / "rules.json"
    if not rules_path.exists():
        return None
    rules = json.loads(rules_path.read_text(encoding="utf-8"))
    level_of: dict[str, str] = {}
    gloss: dict[str, str] = {}
    levels = rules["levels"]

    def add(word: dict, level: str) -> None:
        for raw in [*word.get("expression", []), *word.get("reading", [])]:
            key = normalise_key(code, raw)
            if not key:
                continue
            known = level_of.get(key)
            if known is None or levels.index(level) < levels.index(known):
                level_of[key] = level
            if word.get("meaning") and key not in gloss:
                gloss[key] = word["meaning"]

    for level in levels:
        path = folder / f"{level}.json"
        if path.exists():
            for word in _read_words(code, json.loads(path.read_text(encoding="utf-8"))):
                add(word, level)
    beyond = folder / "beyond.json"
    if beyond.exists():
        for word in json.loads(beyond.read_text(encoding="utf-8"))["vocabulary"]:
            add(word, word["level"])
    return Curriculum(
        code=code,
        certificate=rules["certificate"],
        levels=tuple(levels),
        labels=rules.get("labels", {}),
        mode=rules.get("mode", "enforce"),
        level_of_key=level_of,
        gloss=gloss,
        grammar=tuple(rules.get("grammar", [])),
        allow=frozenset(normalise_key(code, w) for w in rules.get("allow", [])),
        allow_phrases=tuple(
            sorted((w for w in rules.get("allow", []) if len(w) > 1), key=len, reverse=True)
        ),
        retry_note=rules["retry_note"],
        fallback=rules.get("fallback", {}),
    )


# --- analysis -------------------------------------------------------------------------
@dataclass(frozen=True)
class Unit:
    """A content word of a reply, with every key it may be listed under."""

    surface: str
    keys: tuple[str, ...]
    base: str = ""


@dataclass(frozen=True)
class GrammarHit:
    id: str
    level: str
    label: str
    surface: str
    start: int


@dataclass(frozen=True)
class Analysis:
    words: list[Unit]
    grammar: list[GrammarHit]


# Japanese: what is judged as a word, and what is grammar or always allowed.
JA_FUNCTION_POS = {"助詞", "助動詞", "補助記号", "記号", "空白", "接頭辞", "フィラー"}
JA_SKIP_POS2 = {"固有名詞", "数詞", "接尾", "非自立", "特殊"}
# Potential forms (書ける) are their own verbs in the dictionary; map back to the verb.
POTENTIAL = dict(zip("えけげせてねべめれ", "うくぐすつぬぶむる", strict=True))
# Punctuation and numbers, in any width (!, ？, 3, ３, 三).
JA_NOT_A_WORD = re.compile(r"[\W\d_０-９]+")
JA_KANJI = re.compile(r"[一-鿿]")
JA_NUMBER = re.compile(r"[\d０-９一二三四五六七八九十百千万]+")


def _split_listed(word: str, cur: Curriculum) -> list[str] | None:
    """Split a compound into listed words or numbers, longest first; None if it can't be."""
    out, i = [], 0
    while i < len(word):
        for j in range(len(word), i, -1):
            piece = word[i:j]
            if (j - i < len(word)) and (
                normalise_key("ja", piece) in cur.level_of_key or JA_NUMBER.fullmatch(piece)
            ):
                if not JA_NUMBER.fullmatch(piece):
                    out.append(piece)
                i = j
                break
        else:
            return None
    return out or None


def _ja_matches(matcher: dict, token) -> bool:
    for field, want in matcher.items():
        if field.endswith("_in"):
            if getattr(token, field[:-3]) not in want:
                return False
        elif field == "form":
            if not token.form.startswith(want):
                return False
        elif getattr(token, field) != want:
            return False
    return True


def _ja_grammar(tokens, rules: tuple[dict, ...]) -> list[GrammarHit]:
    found = []
    for i in range(len(tokens)):
        for point in rules:
            for pattern in point.get("patterns", []):
                end = i + len(pattern)
                if end > len(tokens) or not all(
                    _ja_matches(m, t) for m, t in zip(pattern, tokens[i:end], strict=True)
                ):
                    continue
                unless = point.get("unless_next")
                if unless and end < len(tokens) and _ja_matches(unless, tokens[end]):
                    continue
                text = "".join(t.surface for t in tokens[i:end])
                found.append((i, end, point, text))
    # Keep the longest match where matches overlap (ようになる beats ように).
    found.sort(key=lambda m: (-(m[1] - m[0]), m[0]))
    taken: set[int] = set()
    hits = []
    for start, end, point, text in found:
        if taken.intersection(range(start, end)):
            continue
        taken.update(range(start, end))
        hits.append(GrammarHit(point["id"], point["level"], point["label"], text, start))
    return sorted(hits, key=lambda h: h.start)


def _ja_analyse(text: str, cur: Curriculum) -> Analysis:
    from core import japanese

    tokens = japanese.tokenize(text)
    words, grammar = [], _ja_grammar(tokens, cur.grammar)
    for token in tokens:
        if token.pos in JA_FUNCTION_POS or token.pos2 in JA_SKIP_POS2:
            continue
        if JA_NOT_A_WORD.fullmatch(token.surface):
            continue
        base = token.base or token.surface
        keys = [base, token.surface, japanese.dictionary_reading(base), token.reading]
        if token.pos == "名詞" and token.pos2 == "サ変接続":
            keys.append(base + "する")
        if token.pos == "副詞":
            keys.append(base + "に")  # the list has すぐに; replies say すぐ
        key_set = tuple(dict.fromkeys(normalise_key("ja", k) for k in keys if k))
        listed = any(k in cur.level_of_key for k in key_set)
        if not listed and token.pos in ("名詞", "副詞") and JA_KANJI.search(base):
            # Compounds the dictionary keeps whole (日本語, もう少し): judge the listed parts.
            parts = _split_listed(base, cur)
            if parts:
                words += [Unit(p, (normalise_key("ja", p),), p) for p in parts]
                continue
        if (
            not listed
            and token.pos == "動詞"
            and len(base) >= 2
            and base.endswith("る")
            and base[-2] in POTENTIAL
        ):
            plain = base[:-2] + POTENTIAL[base[-2]]
            plain_keys = (plain, normalise_key("ja", japanese.dictionary_reading(plain)))
            if any(k in cur.level_of_key for k in plain_keys):
                point = next((p for p in cur.grammar if p["id"] == "ja-potential"), None)
                if point:
                    grammar.append(
                        GrammarHit(point["id"], point["level"], point["label"], token.surface, -1)
                    )
                words.append(Unit(token.surface, plain_keys, plain))
                continue
        words.append(Unit(token.surface, key_set, base))
    return Analysis(words, grammar)


ZH_NUMBER = re.compile(r"^[\d零〇一二两三四五六七八九十百千万亿几点.]+$")
ZH_NOT_A_WORD = re.compile(r"^[\s\W_]+$")


def _zh_split(piece: str, cur: Curriculum) -> list[str] | None:
    """Split a chunk the list does not know into listed words (longest first), or None."""
    out, i = [], 0
    while i < len(piece):
        for j in range(len(piece), i, -1):
            if piece[i:j] in cur.level_of_key or ZH_NUMBER.match(piece[i:j]):
                out.append(piece[i:j])
                i = j
                break
        else:
            return None
    return out


def _zh_analyse(text: str, cur: Curriculum) -> Analysis:
    from core.languages import zh

    words = []
    for piece in zh.segment(text):
        if ZH_NOT_A_WORD.match(piece) or ZH_NUMBER.match(piece):
            continue
        if piece in cur.level_of_key:
            words.append(Unit(piece, (piece,), piece))
            continue
        # 喝咖啡 or 十二个: judge the listed words inside; an unknown chunk is one unit.
        parts = _zh_split(piece, cur)
        for part in parts or [piece]:
            if not ZH_NUMBER.match(part):
                words.append(Unit(part, (part,), part))
    return Analysis(words, [])


# Accented Latin letters count too, so "café" is one word (A1 lists "café").
_EN_LETTERS = "A-Za-zÀ-ÖØ-öø-ÿ"
EN_WORD = re.compile(rf"[{_EN_LETTERS}]+(?:'[{_EN_LETTERS}]+)?")
EN_IRREGULAR = {
    "am": "be", "is": "be", "are": "be", "was": "be", "were": "be", "been": "be", "being": "be",
    "has": "have", "had": "have", "does": "do", "did": "do", "done": "do", "went": "go",
    "gone": "go", "got": "get", "made": "make", "took": "take", "taken": "take", "saw": "see",
    "seen": "see", "came": "come", "ate": "eat", "eaten": "eat", "drank": "drink",
    "bought": "buy", "thought": "think", "said": "say", "told": "tell", "knew": "know",
    "known": "know", "gave": "give", "given": "give", "wrote": "write", "written": "write",
    "ran": "run", "sat": "sit", "met": "meet", "left": "leave", "felt": "feel",
    "found": "find", "better": "good", "best": "good", "worse": "bad", "worst": "bad",
    "children": "child", "men": "man", "women": "woman", "people": "person", "feet": "foot",
    "teeth": "tooth", "slept": "sleep", "swam": "swim", "sang": "sing", "spoke": "speak",
    "taught": "teach", "brought": "bring", "heard": "hear", "kept": "keep", "lost": "lose",
    "paid": "pay", "put": "put", "read": "read", "sent": "send", "stood": "stand",
    "understood": "understand", "won": "win", "wore": "wear", "flew": "fly", "drove": "drive",
    "rode": "ride", "began": "begin", "broke": "break", "chose": "choose", "fell": "fall",
    "forgot": "forget", "grew": "grow", "hid": "hide", "let": "let", "sold": "sell",
    "spent": "spend", "woke": "wake",
}  # fmt: skip
EN_CLITICS = {"n't": "not", "'m": "be", "'re": "be", "'s": "", "'ve": "have", "'ll": "will",
              "'d": "would"}  # fmt: skip


def _en_candidates(word: str) -> list[str]:
    w = word.lower()
    out = [w, EN_IRREGULAR.get(w, "")]
    if w.endswith("ies"):
        out.append(w[:-3] + "y")
    if w.endswith("es"):
        out.append(w[:-2])
    if w.endswith("s"):
        out.append(w[:-1])
    if w.endswith("ied"):
        out.append(w[:-3] + "y")
    if w.endswith("ed"):
        out += [w[:-2], w[:-1], w[:-3] if len(w) > 4 and w[-3] == w[-4] else ""]
    if w.endswith("ing"):
        out += [w[:-3], w[:-3] + "e", w[:-4] if len(w) > 5 and w[-4] == w[-5] else ""]
    if w.endswith("er"):
        out += [w[:-2], w[:-1]]
    if w.endswith("est"):
        out += [w[:-3], w[:-2]]
    if w.endswith("ly"):
        out.append(w[:-2])
    return [c for c in dict.fromkeys(out) if c]


def _en_analyse(text: str, cur: Curriculum) -> Analysis:
    words = []
    for i, m in enumerate(EN_WORD.finditer(text)):
        raw = m.group()
        stem, clitic = raw, ""
        for suffix in EN_CLITICS:
            if raw.lower().endswith(suffix) and len(raw) > len(suffix):
                stem, clitic = raw[: -len(suffix)], suffix
                break
        if stem.lower() in ("ca", "wo"):  # can't, won't
            stem = {"ca": "can", "wo": "will"}[stem.lower()]
        # A capitalised word that does not start a sentence is a name.
        before = text[: m.start()].rstrip()
        if i > 0 and stem[:1].isupper() and stem != "I" and before and before[-1] not in ".!?":
            continue
        words.append(Unit(stem, tuple(_en_candidates(stem)), stem.lower()))
        if clitic and EN_CLITICS[clitic]:
            words.append(Unit(clitic, (EN_CLITICS[clitic],), EN_CLITICS[clitic]))
    return Analysis(words, [])


ANALYSERS = {"ja": _ja_analyse, "zh": _zh_analyse, "en": _en_analyse}


def analyse(code: str, text: str) -> Analysis | None:
    cur = get(code)
    if cur is None or code not in ANALYSERS:
        return None
    for phrase in cur.allow_phrases:  # set phrases (もう一度) are allowed whole
        if code == "en":  # whole words only: "hi" must not cut "this" in two
            text = re.sub(rf"\b{re.escape(phrase)}\b", " ", text, flags=re.IGNORECASE)
        else:
            text = text.replace(phrase, "　" if code == "ja" else " ")
    return ANALYSERS[code](text, cur)


@cache
def scenario_words(code: str) -> dict[str, list[str]]:
    """Situational words each roleplay scenario may use above the level (``scenarios.json``)."""
    path = _folder(code) / "scenarios.json"
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {slug: entry["words"] for slug, entry in data["scenarios"].items()}

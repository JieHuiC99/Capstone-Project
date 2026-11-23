"""Mandarin Chinese (HSK 1-2) language pack (ADR-011, FR-LANG-03).

Pure Python (Smart App Control, ADR-006):

* Words: ``jieba`` (MIT) without its HMM guesser, with the pack's vocabulary added to its
  dictionary. Chunks jieba keeps whole but the vocabulary does not know (两本书, 喝咖啡)
  are split again into known words, so a tap offers 书 or 咖啡.
* Readings and scoring: ``pypinyin`` (MIT). Speech and listening are scored on toneless
  pinyin syllables, one per character. Recognition often swaps homophones (他/她, 在/再),
  and those count as right because they *sound* the same. Tones are not scored (a
  limitation, recorded in docs/limitations.md).
* Grammar: three mechanical rules a beginner often breaks:
  - ZH_MEASURE: a number or 这/那 straight before a counted noun (一书 → 一本书);
  - ZH_LIANG: 二 before a measure word (二个 → 两个; 十二个 is right);
  - ZH_SHI_ADJ: 是 before an adjective at the end of a clause (我是很高兴 → 我很高兴).
"""

import logging
import re
import warnings
from functools import cache

from . import LanguagePack, content, register
from .common import HANGUL, KANA, LATIN_WORD, Word, normalise, unit_feedback

HAN_CHAR = re.compile(r"[㐀-䶿一-鿿]")
NUMERALS = "一二两三四五六七八九十几"
DEMONSTRATIVES = ("这", "那", "哪")
MEASURES = "个本杯张件位只口块把台部辆条家所碗份种架"
DEGREE = ("很", "非常", "太", "真")
CLAUSE_END = "。！？，、；,.!?;"
NOT_A_WORD = re.compile(r"^[\s\W\d_]+$")


@cache
def vocabulary() -> list[dict]:
    return content.vocabulary("zh")


@cache
def words() -> frozenset[str]:
    return frozenset(r["expression"] for r in vocabulary())


@cache
def by_word() -> dict[str, dict]:
    return {r["expression"]: r for r in vocabulary()}


@cache
def measure_of() -> dict[str, str]:
    # Nouns that are also measure words (家: 一家饭店) are left out: 那家 is right.
    return {
        r["expression"]: r["measure"]
        for r in vocabulary()
        if r.get("measure") and r["expression"] not in MEASURES
    }


@cache
def adjectives() -> list[str]:
    return sorted(
        (r["expression"] for r in vocabulary() if r["pos"] == "adjective"), key=len, reverse=True
    )


@cache
def _segmenter():
    # jieba 0.42 has old regex escapes that Python 3.12 warns about once, on first compile.
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", SyntaxWarning)
        import jieba

    jieba.setLogLevel(logging.WARNING)
    tokenizer = jieba.Tokenizer()
    for word in words():
        tokenizer.add_word(word, freq=100_000)
    return tokenizer


def _split_unknown(chunk: str) -> list[str]:
    """Split a chunk the vocabulary does not know into known words (longest first)."""
    if chunk in words() or len(chunk) < 2:
        return [chunk]
    out, i = [], 0
    while i < len(chunk):
        for j in range(len(chunk), i, -1):
            if chunk[i:j] in words() or j == i + 1:
                out.append(chunk[i:j])
                i = j
                break
    return out if all(p in words() or p in MEASURES or p in NUMERALS for p in out) else [chunk]


def segment(text: str) -> list[str]:
    return [p for chunk in _segmenter().lcut(text, HMM=False) for p in _split_unknown(chunk)]


def _pinyin(text: str, tones: bool = True) -> list[str]:
    from pypinyin import Style, lazy_pinyin

    return lazy_pinyin(text, style=Style.TONE if tones else Style.NORMAL, errors="ignore")


def reading(word: str) -> str:
    known = by_word().get(word)
    return known["reading"] if known else "".join(_pinyin(word))


def tokens(text: str) -> list[dict]:
    out = []
    for piece in segment(text):
        if piece.isspace():
            if out:
                out[-1]["space"] = True
            continue
        han = bool(HAN_CHAR.search(piece))
        out.append(
            {
                "surface": piece,
                "base": piece,
                "reading": reading(piece) if han else "",
                "surface_reading": reading(piece) if han else "",
                "pos": by_word().get(piece, {}).get("pos", "word"),
                "addable": han,
                "space": False,  # Chinese is written without spaces
            }
        )
    return out


def surfaces(text: str) -> list[str]:
    return [p for p in segment(text) if not NOT_A_WORD.match(p)]


# --- grammar --------------------------------------------------------------------
def grammar(text: str) -> list[dict]:
    from dialogue.grammar import HINT, _finding

    findings = []
    nouns = sorted(measure_of(), key=len, reverse=True)
    noun = "|".join(map(re.escape, nouns)) or r"(?!)"
    # ZH_MEASURE: 一书 / 三苹果 / 这书. Not after 星期 or 第 (星期一, 第一).
    for match in re.finditer(rf"([{NUMERALS}]+|[这那哪])(?=({noun}))", text):
        before = text[max(0, match.start() - 2) : match.start()]
        if before.endswith(("星期", "第", "礼拜")):
            continue
        noun = match.group(2)
        number = match.group(1)
        demonstrative = number in DEMONSTRATIVES
        right = ("两" if number == "二" else number) + measure_of()[noun]
        findings.append(
            _finding(
                "ZH_MEASURE",
                "measure_word",
                number + noun,
                right + noun,
                f"Put a measure word between a number and a noun: {right}{noun}. "
                f"{noun} is counted with {measure_of()[noun]}.",
                match.start(),
                **({"severity": HINT} if demonstrative else {}),
            )
        )
    # ZH_LIANG: 二个 -> 两个 (but 十二个, 二十个 and 第二个 are right).
    for match in re.finditer(rf"(?<![{NUMERALS}第0-9])二(?=[{MEASURES}])", text):
        findings.append(
            _finding(
                "ZH_LIANG",
                "number",
                "二",
                "两",
                "Before a measure word, 'two' is 两 (两个人), not 二.",
                match.start(),
            )
        )
    # ZH_SHI_ADJ: 我是很高兴 -> 我很高兴 (他是很好的老师 is right: the 的 makes it a noun phrase).
    adjective = "|".join(map(re.escape, adjectives()))
    if adjective:
        pattern = rf"是({'|'.join(DEGREE)})?({adjective})(?=$|[{CLAUSE_END}])"
        for match in re.finditer(pattern, text):
            degree = match.group(1) or "很"
            findings.append(
                _finding(
                    "ZH_SHI_ADJ",
                    "copula",
                    match.group(0),
                    degree + match.group(2),
                    "Adjectives do not take 是: say 很 + adjective (我很高兴).",
                    match.start(),
                )
            )
    return findings


# --- speech scoring on toneless pinyin -------------------------------------------
def _han_pinyin(text: str) -> tuple[list[str], list[int]]:
    """Toneless pinyin of every Han character (read in context, so 银行 is yin hang), with
    the index of each character in ``text``."""
    positions = [i for i, ch in enumerate(text) if HAN_CHAR.match(ch)]
    syllables = _pinyin("".join(text[i] for i in positions), tones=False)
    return syllables, positions


def _word(surface: str) -> Word:
    units, char_of_unit = _han_pinyin(surface)
    return Word(surface, surface, units, char_of_unit)


def feedback(reference: str, heard: str):
    ref_words = [w for w in (_word(s) for s in surfaces(normalise(reference))) if w.units]
    hyp_units, _ = _han_pinyin(normalise(heard))
    return unit_feedback(ref_words, hyp_units, extra_joiner=" ")


def reply_problem(text: str) -> str | None:
    if not text.strip():
        return "empty"
    if LATIN_WORD.search(text):
        return "latin"
    if KANA.search(text):
        return "kana"
    if HANGUL.search(text):
        return "hangul"
    if not HAN_CHAR.search(text):
        return "no_han"
    return None


LEVEL_HINT = {"H1": "HSK一级的非常简单的汉语", "H2": "HSK二级的简单汉语"}


def chat_prompt(level: str) -> str:
    hint = LEVEL_HINT.get(level, LEVEL_HINT["H1"])
    return (
        "你是一个友好的聊天伙伴，帮助正在学习汉语的人练习。"
        f"请用{hint}回答，只说一两句短句。"
        "只用简体中文回答，不要用英语、拼音或别的语言。"
        "最后问一个简单的问题，让对话继续。"
    )


ZH = register(
    LanguagePack(
        code="zh",
        name="Mandarin Chinese",
        native="中文",
        framework="HSK",
        levels={"H1": "HSK 1", "H2": "HSK 2"},
        tts_locale="zh-CN",
        asr_language="zh",
        tokens=tokens,
        surfaces=surfaces,
        grammar=grammar,
        feedback=feedback,
        reply_problem=reply_problem,
        chat_prompt=chat_prompt,
        strict_note=lambda: (
            "上一个回答里有不是汉语的内容。请只用简单的简体中文，再短短地回答一次。"
        ),
        # In HSK 1 words only (FR-CHAT-07): 再说一遍 uses H3-H4 words.
        fallback_reply=lambda: "对不起，我不知道你说什么。",
        grammar_llm_prompt=lambda: (
            "You check Mandarin Chinese sentences written by beginner learners (HSK 1-2). Find "
            "clear grammar mistakes only: measure words, word order, 了, 是 with adjectives, "
            "question particles. Ignore style and word choice if the sentence is grammatical. "
            'Answer with JSON only: {"errors": [{"span": "<exact wrong part copied from the '
            'sentence>", "fix": "<corrected part>", "explain": "<one short English sentence>"}]}. '
            'If there is no mistake, answer {"errors": []}.'
        ),
        targets_note=lambda targets: "如果自然的话，请用这些词：" + "、".join(targets) + "。",
        has_alphabet_lessons=True,
    )
)

"""Korean (TOPIK I levels 1-2) language pack (ADR-011, FR-LANG-02).

Pure Python, no external analyser (Smart App Control, ADR-006):

* Words are eojeol (space-separated units). A trailing particle is split off when the
  rest is a noun from the pack's own vocabulary list, so tapping 학교에 offers 학교.
* Speech and listening are scored on **jamo**: each Hangul syllable is decomposed
  arithmetically (Unicode Hangul block) into its initial, vowel and final letters.
* Grammar rules check particle and copula choice after a known noun, which depends only
  on whether the noun ends in a final consonant (batchim): 은/는, 이/가, 을/를, 와/과,
  (으)로 and 이에요/예요. Restricting them to known nouns avoids false alarms on verb
  endings (먹는 is correct; it is not the particle 는).
"""

import re
from functools import cache

from core import romanize

from . import LanguagePack, content, register
from .common import HAN, HANGUL, KANA, LATIN_WORD, Word, normalise, unit_feedback

S_BASE, L_COUNT, V_COUNT, T_COUNT = 0xAC00, 19, 21, 28
INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
VOWELS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
FINALS = ["", *"ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"]

# Longest first, so 에서 is not read as 에 + 서.
PARTICLES = sorted(
    ["은", "는", "이", "가", "을", "를", "에", "에서", "에게", "한테", "의", "도", "와", "과",
     "로", "으로", "만", "까지", "부터", "하고", "이랑", "랑", "보다", "처럼"],
    key=len, reverse=True,
)  # fmt: skip
SPLIT = re.compile(r"[\s,.!?~·…\"'()]+")


def is_syllable(ch: str) -> bool:
    return S_BASE <= ord(ch) < S_BASE + L_COUNT * V_COUNT * T_COUNT


def jamo(ch: str) -> list[str]:
    """Letters of one Hangul syllable (initial, vowel, optional final)."""
    if not is_syllable(ch):
        return [ch] if HANGUL.match(ch) else []
    index = ord(ch) - S_BASE
    initial, vowel, final = (
        index // (V_COUNT * T_COUNT),
        (index % (V_COUNT * T_COUNT)) // T_COUNT,
        index % T_COUNT,
    )
    return [INITIALS[initial], VOWELS[vowel]] + ([FINALS[final]] if final else [])


def final_consonant(ch: str) -> str:
    """The batchim of a syllable ("" when it ends in a vowel)."""
    return FINALS[(ord(ch) - S_BASE) % T_COUNT] if is_syllable(ch) else ""


@cache
def vocabulary() -> list[dict]:
    return content.vocabulary("ko")


@cache
def nouns() -> frozenset[str]:
    return frozenset(r["expression"] for r in vocabulary() if r.get("pos") in ("noun", "pronoun"))


def split_particle(eojeol: str) -> tuple[str, str]:
    """(stem, particle) when a known noun is followed by a particle; else (eojeol, "")."""
    for particle in PARTICLES:
        stem = eojeol[: -len(particle)]
        if eojeol.endswith(particle) and stem in nouns():
            return stem, particle
    return eojeol, ""


def eojeols(text: str) -> list[tuple[str, int]]:
    """Space-separated words with their start offsets in ``text``."""
    return [(m.group(), m.start()) for m in re.finditer(r"[^\s,.!?~·…\"'()]+", text)]


def tokens(text: str) -> list[dict]:
    out = []
    words = eojeols(text)
    for i, (word, start) in enumerate(words):
        stem, _ = split_particle(word)
        next_start = words[i + 1][1] if i + 1 < len(words) else len(text)
        out.append(
            {
                "surface": word,
                "base": stem,
                "reading": stem,
                "surface_reading": word,
                "romanized": romanize.ko(word),
                "pos": "noun" if stem in nouns() else "word",
                "addable": bool(HANGUL.search(word)),
                "space": next_start > start + len(word),
            }
        )
    return out


def surfaces(text: str) -> list[str]:
    out = []
    for word, _ in eojeols(text):
        stem, _ = split_particle(word)
        out += [word, stem] if stem != word else [word]
    return out


# --- grammar: particle and copula choice after a known noun ---------------------
PAIRS = {  # particle -> (after a final consonant, after a vowel)
    "은": ("은", "는"), "는": ("은", "는"),
    "이": ("이", "가"), "가": ("이", "가"),
    "을": ("을", "를"), "를": ("을", "를"),
    "과": ("과", "와"), "와": ("과", "와"),
}  # fmt: skip
EXPLAIN = {
    "은": "After a final consonant use 은, after a vowel use 는 (topic).",
    "이": "After a final consonant use 이, after a vowel use 가 (subject).",
    "을": "After a final consonant use 을, after a vowel use 를 (object).",
    "과": "After a final consonant use 과, after a vowel use 와 (and/with).",
}


def grammar(text: str) -> list[dict]:
    from dialogue.grammar import _finding

    findings = []
    for word, start in eojeols(text):
        for noun in sorted(nouns(), key=len, reverse=True):
            if not word.startswith(noun) or len(word) == len(noun):
                continue
            rest = word[len(noun) :]
            batchim = final_consonant(noun[-1])
            pos = start + len(noun)
            # copula: 이에요 after a consonant, 예요 after a vowel
            if rest.startswith("예요") and batchim:
                findings.append(
                    _finding(
                        "KO_COPULA",
                        "copula",
                        "예요",
                        "이에요",
                        "After a final consonant the copula is 이에요 (학생이에요).",
                        pos,
                    )
                )
            elif rest.startswith("이에요") and not batchim:
                findings.append(
                    _finding(
                        "KO_COPULA",
                        "copula",
                        "이에요",
                        "예요",
                        "After a vowel the copula is 예요 (의사예요).",
                        pos,
                    )
                )
            elif rest in PAIRS:
                right = PAIRS[rest][0 if batchim else 1]
                if rest != right:
                    key = {
                        "은": "은",
                        "는": "은",
                        "이": "이",
                        "가": "이",
                        "을": "을",
                        "를": "을",
                        "과": "과",
                        "와": "과",
                    }[rest]
                    findings.append(
                        _finding("KO_PARTICLE", "particle", rest, right, EXPLAIN[key], pos)
                    )
            elif rest in ("로", "으로"):
                right = "으로" if batchim and batchim != "ㄹ" else "로"
                if rest != right:
                    findings.append(
                        _finding(
                            "KO_PARTICLE",
                            "particle",
                            rest,
                            right,
                            "Use 으로 after a final consonant (except ㄹ), otherwise 로.",
                            pos,
                        )
                    )
            break  # longest matching noun only
    return findings


# --- speech scoring on jamo ------------------------------------------------------
def _word(surface: str) -> Word:
    units, char_of_unit = [], []
    for i, ch in enumerate(surface):
        letters = jamo(ch)
        units += letters
        char_of_unit += [i] * len(letters)
    return Word(surface, surface, units, char_of_unit)


def feedback(reference: str, heard: str):
    ref_words = [_word(w) for w, _ in eojeols(normalise(reference))]
    hyp_units = [u for ch in normalise(heard) for u in jamo(ch)]
    return unit_feedback(ref_words, hyp_units)


def reply_problem(text: str) -> str | None:
    if not text.strip():
        return "empty"
    if LATIN_WORD.search(text):
        return "latin"
    if KANA.search(text):
        return "kana"
    if HAN.search(text):
        return "han"
    if not HANGUL.search(text):
        return "no_hangul"
    return None


LEVEL_HINT = {"K1": "TOPIK I 1급 수준의 아주 쉬운 한국어", "K2": "TOPIK I 2급 수준의 쉬운 한국어"}


def chat_prompt(level: str) -> str:
    hint = LEVEL_HINT.get(level, LEVEL_HINT["K1"])
    return (
        "당신은 한국어를 배우는 사람을 위한 친절한 대화 상대입니다. "
        f"{hint}로 한두 문장으로 짧게 대답하세요. "
        "영어나 다른 언어는 쓰지 말고 한국어로만 대답하세요. 해요체를 쓰세요. "
        "마지막에 간단한 질문을 해서 대화를 이어 가세요."
    )


KO = register(
    LanguagePack(
        code="ko",
        name="Korean",
        native="한국어",
        framework="TOPIK I",
        levels={"K1": "TOPIK I · level 1", "K2": "TOPIK I · level 2"},
        tts_locale="ko-KR",
        asr_language="ko",
        tokens=tokens,
        surfaces=surfaces,
        grammar=grammar,
        feedback=feedback,
        reply_problem=reply_problem,
        chat_prompt=chat_prompt,
        strict_note=lambda: (
            "앞의 대답에 한국어가 아닌 말이 있었습니다. 쉬운 한국어로만 짧게 다시 대답하세요."
        ),
        fallback_reply=lambda: "죄송해요. 다시 한 번 말해 주세요.",
        grammar_llm_prompt=lambda: (
            "You check Korean sentences written by beginner learners (TOPIK I). Find clear "
            "grammar mistakes only: particles, verb endings, copula, tense. Ignore style and "
            'word choice if the sentence is grammatical. Answer with JSON only: {"errors": '
            '[{"span": "<exact wrong part copied from the sentence>", "fix": "<corrected '
            'part>", "explain": "<one short English sentence>"}]}. If there is no mistake, '
            'answer {"errors": []}.'
        ),
        targets_note=lambda words: (
            "가능하면 다음 단어를 자연스럽게 사용하세요: " + ", ".join(words) + "."
        ),
        has_alphabet_lessons=True,
    )
)

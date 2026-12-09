"""English (CEFR A1-A2) language pack (ADR-011, FR-LANG-04).

No extra libraries:

* Words: a regular expression (letters with an optional apostrophe part). A tapped word
  is reduced to its dictionary form when that form is in the vocabulary (likes → like,
  books → book, played → play).
* Speech and listening are scored as **word error rate** (WER) on lower-cased words, the
  usual measure for English recognition. Contractions are expanded on both sides
  (I'm = I am) and small numbers are written out (2 = two), so the recogniser's spelling
  choices do not count as mistakes.
* Grammar: three mechanical rules for common learner errors:
  - EN_A_AN: "a" before a vowel sound, "an" before a consonant sound (with the usual
    exceptions: an hour, a university, a one-way ticket);
  - EN_THIRD_PERSON: he / she / it + a bare verb from the list (she like → she likes);
  - EN_BE_VERB: am / is / are + a bare verb such as agree or like (I am agree → I agree).
"""

import re
from functools import cache

from . import LanguagePack, content, register
from .common import HAN, HANGUL, KANA, Word, normalise, unit_feedback

# Latin letters including accented ones, so "café" stays one word.
_LETTERS = "A-Za-zÀ-ÖØ-öø-ÿ"
WORD = re.compile(rf"[{_LETTERS}]+(?:'[{_LETTERS}]+)?")
CONTRACTIONS = {
    "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are",
    "he's": "he is", "she's": "she is", "it's": "it is", "that's": "that is",
    "what's": "what is", "where's": "where is", "there's": "there is",
    "don't": "do not", "doesn't": "does not", "didn't": "did not", "isn't": "is not",
    "aren't": "are not", "wasn't": "was not", "can't": "can not", "cannot": "can not",
    "won't": "will not", "i'll": "i will", "you'll": "you will", "i've": "i have",
    "i'd": "i would", "let's": "let us",
}  # fmt: skip
NUMBERS = {
    "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five",
    "6": "six", "7": "seven", "8": "eight", "9": "nine", "10": "ten",
}  # fmt: skip

# a/an go by sound, not spelling.
AN_EXCEPTIONS = ("hour", "honest", "honour", "honor", "heir")  # silent h: an hour
A_EXCEPTIONS = ("uni", "use", "usu", "eur", "one", "once", "ukulele", "uber")  # a university
SUBJECTS_3RD = ("he", "she", "it")
BE = ("am", "is", "are")
# Verbs that are wrong straight after am/is/are. Not "like" (it is like a dream) and not
# "live" (the show is live): those are also prepositions or adjectives.
BARE_AFTER_BE = (
    "agree", "want", "need", "know", "understand", "think", "go", "come",
    "eat", "drink", "work", "speak", "have",
)  # fmt: skip
# After these, he/she + bare verb is right: does he like, let her go, I saw him run.
BARE_VERB_ALLOWED_AFTER = (
    "do", "does", "did", "don't", "doesn't", "didn't", "can", "will", "would", "could",
    "should", "must", "may", "might", "let", "make", "made", "help", "see", "saw",
    "watch", "hear", "heard", "to",
)  # fmt: skip
# Words after he/she/it that are not bare present verbs (modal, past, adverb ...).
NOT_A_THIRD_PERSON_SLOT = ("can", "will", "must", "should", "could", "would", "may", "might")


@cache
def vocabulary() -> list[dict]:
    return content.vocabulary("en")


@cache
def by_word() -> dict[str, dict]:
    return {r["expression"].lower(): r for r in vocabulary()}


@cache
def verbs() -> frozenset[str]:
    return frozenset(r["expression"].lower() for r in vocabulary() if r["pos"] == "verb")


def lemma(word: str) -> str:
    """Dictionary form when the vocabulary has it (likes → like, studies → study)."""
    w = word.lower()
    if w in by_word():
        return w
    candidates = []
    if w.endswith("ies"):
        candidates.append(w[:-3] + "y")
    if w.endswith("es"):
        candidates.append(w[:-2])
    if w.endswith("s"):
        candidates.append(w[:-1])
    if w.endswith("ed"):
        candidates += [w[:-2], w[:-1]]
    if w.endswith("ing"):
        candidates += [w[:-3], w[:-3] + "e"]
    return next((c for c in candidates if c in by_word()), w)


def tokens(text: str) -> list[dict]:
    out = []
    matches = list(WORD.finditer(text))
    for i, m in enumerate(matches):
        word = m.group()
        base = lemma(word)
        next_start = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        out.append(
            {
                "surface": word,
                "base": base,
                "reading": "",
                "surface_reading": "",
                "pos": by_word().get(base, {}).get("pos", "word"),
                "addable": True,
                "space": " " in text[m.end() : next_start],
            }
        )
    return out


def surfaces(text: str) -> list[str]:
    out = []
    for m in WORD.finditer(text):
        word = m.group().lower()
        base = lemma(word)
        out += [word, base] if base != word else [word]
    return out


# --- grammar ------------------------------------------------------------------------
def _needs_an(word: str) -> bool:
    w = word.lower()
    if w.startswith(AN_EXCEPTIONS):
        return True
    if w.startswith(A_EXCEPTIONS):
        return False
    return w[:1] in "aeiou"


def grammar(text: str) -> list[dict]:
    from dialogue.grammar import _finding

    findings = []
    words = list(WORD.finditer(text))
    for i, m in enumerate(words[:-1]):
        word, following = m.group(), words[i + 1].group()
        low, next_low = word.lower(), following.lower()
        if low in ("a", "an"):
            right = "an" if _needs_an(following) else "a"
            if low != right:
                fixed = right.capitalize() if word[0].isupper() else right
                findings.append(
                    _finding(
                        "EN_A_AN",
                        "article",
                        word,
                        fixed,
                        f"Use “an” before a vowel sound and “a” before a consonant sound: "
                        f"{right} {following}.",
                        m.start(),
                    )
                )
        elif (
            low in SUBJECTS_3RD
            and next_low in verbs()
            and next_low not in (NOT_A_THIRD_PERSON_SLOT)
        ):
            right = _third_person(next_low)
            before = words[i - 1].group().lower() if i else ""
            # "it" + verb is rare at this level and often a noun (it rain); he/she only.
            if low != "it" and before not in BARE_VERB_ALLOWED_AFTER:
                findings.append(
                    _finding(
                        "EN_THIRD_PERSON",
                        "verb_form",
                        following,
                        right,
                        f"After he, she or it, a present verb ends in -s: {word} {right}.",
                        words[i + 1].start(),
                    )
                )
        elif low in BE and next_low in BARE_AFTER_BE:
            span = text[m.start() : words[i + 1].end()]
            findings.append(
                _finding(
                    "EN_BE_VERB",
                    "verb_form",
                    span,
                    following,
                    f"“{following}” is already a verb, so drop “{word}” (I agree, not I am agree).",
                    m.start(),
                )
            )
    return findings


def _third_person(verb: str) -> str:
    if verb == "have":
        return "has"
    if verb in ("go", "do"):
        return verb + "es"
    if verb.endswith(("s", "sh", "ch", "x", "z")):
        return verb + "es"
    if verb.endswith("y") and verb[-2:-1] not in "aeiou":
        return verb[:-1] + "ies"
    return verb + "s"


# --- speech scoring: word error rate --------------------------------------------------
def _units(word: str) -> list[str]:
    w = word.lower()
    return CONTRACTIONS.get(w, NUMBERS.get(w, w)).split()


def _spoken_words(text: str) -> list[str]:
    return re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?|\d+", normalise(text))


def feedback(reference: str, heard: str):
    ref_words = []
    for word in _spoken_words(reference):
        units = _units(word)
        ref_words.append(Word(word, word, units, [0] * len(units)))
    hyp_units = [u for w in _spoken_words(heard) for u in _units(w)]
    return unit_feedback(ref_words, hyp_units, extra_joiner=" ")


def reply_problem(text: str) -> str | None:
    if not text.strip():
        return "empty"
    if KANA.search(text):
        return "kana"
    if HANGUL.search(text):
        return "hangul"
    if HAN.search(text):
        return "han"
    if not WORD.search(text):
        return "no_latin"
    return None


LEVEL_HINT = {"A1": "very simple English (CEFR A1)", "A2": "simple English (CEFR A2)"}


def chat_prompt(level: str) -> str:
    hint = LEVEL_HINT.get(level, LEVEL_HINT["A1"])
    return (
        "You are a friendly conversation partner for someone learning English. "
        f"Answer in {hint}, in one or two short sentences, with common everyday words. "
        "Use only English. End with a simple question to keep the conversation going."
    )


EN = register(
    LanguagePack(
        code="en",
        name="English",
        native="English",
        framework="CEFR",
        levels={"A1": "CEFR A1", "A2": "CEFR A2"},
        tts_locale="en-US",
        asr_language="en",
        tokens=tokens,
        surfaces=surfaces,
        grammar=grammar,
        feedback=feedback,
        reply_problem=reply_problem,
        chat_prompt=chat_prompt,
        strict_note=lambda: (
            "Your last answer was not only in English. Answer again in short, simple English."
        ),
        fallback_reply=lambda: "Sorry, could you say that again?",
        grammar_llm_prompt=lambda: (
            "You check English sentences written by beginner learners (CEFR A1-A2). Find clear "
            "grammar mistakes only: verb forms, articles, prepositions, word order, plurals. "
            "Ignore style, capital letters and punctuation. Answer with JSON only: "
            '{"errors": [{"span": "<exact wrong part copied from the sentence>", "fix": '
            '"<corrected part>", "explain": "<one short English sentence>"}]}. If there is no '
            'mistake, answer {"errors": []}.'
        ),
        targets_note=lambda targets: (
            "If it fits naturally, use these words: " + ", ".join(targets) + "."
        ),
        has_alphabet_lessons=False,
    )
)

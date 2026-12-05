"""Split partner replies into tappable words (FR-CHAT-03).

Each token carries its dictionary form and reading so the app can add the
word to the learner's flashcards with one tap.
"""

from core import japanese, romanize

# Parts of speech worth turning into a flashcard.
ADDABLE_POS = {"名詞", "代名詞", "動詞", "形容詞", "形状詞", "副詞", "連体詞", "感動詞"}
KATAKANA = set(chr(c) for c in range(0x30A1, 0x30FB)) | {"ー"}


def to_hiragana(text: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in text)


def _reading(base: str, kana: str) -> str:
    # Loanwords stay in katakana (コーヒー); everything else reads in hiragana.
    return kana if base and all(c in KATAKANA for c in base) else to_hiragana(kana)


def tokens(text: str) -> list[dict]:
    out = []
    items = japanese.tokenize(text)
    for i, token in enumerate(items):
        next_start = items[i + 1].start if i + 1 < len(items) else len(text)
        out.append(
            {
                "surface": token.surface,
                "base": token.base,
                # Reading of the dictionary form (for flashcards) and of the surface (furigana).
                "reading": _reading(token.base, japanese.dictionary_reading(token.base)),
                "surface_reading": _reading(token.surface, token.reading),
                # Romaji of the word as written, for learners who switch it on (FR-UI-01).
                "romanized": romanize.ja(
                    token.reading or token.surface, particle=token.pos == "助詞"
                ),
                "pos": token.pos,
                "addable": token.pos in ADDABLE_POS and token.pos2 != "数詞",
                "space": next_start > token.end,
            }
        )
    return out

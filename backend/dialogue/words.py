"""Split partner replies into tappable words (FR-CHAT-03).

Each token carries its dictionary form and reading so the app can add the
word to the learner's flashcards with one tap.
"""

from .grammar import _tagger

# Parts of speech worth turning into a flashcard.
ADDABLE_POS = {"名詞", "代名詞", "動詞", "形容詞", "形状詞", "副詞", "連体詞", "感動詞"}
KATAKANA = set(chr(c) for c in range(0x30A1, 0x30FB)) | {"ー"}


def to_hiragana(text: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in text)


def tokens(text: str) -> list[dict]:
    out = []
    for word in _tagger()(text):
        feature = word.feature
        pos = feature.pos1 or ""
        base = feature.orthBase or word.surface
        kana = feature.kanaBase or ""
        # Loanwords stay in katakana (コーヒー); everything else reads in hiragana.
        reading = kana if base and all(c in KATAKANA for c in base) else to_hiragana(kana)
        out.append(
            {
                "surface": word.surface,
                "base": base,
                "reading": reading,
                "pos": pos,
                "addable": pos in ADDABLE_POS and feature.pos2 != "数詞",
                "space": bool(word.white_space),
            }
        )
    return out

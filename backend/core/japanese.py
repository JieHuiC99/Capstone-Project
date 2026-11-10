"""Japanese tokenisation in pure Python (ADR-006).

Wraps janome (IPADIC dictionary, Apache-2.0) behind one small token type, so the
grammar rules, tappable words, furigana and kana-normalised CER all depend on
this module rather than on a particular tokeniser. janome replaced fugashi/MeCab
because MeCab's native DLL can be blocked by Windows Smart App Control; janome
contains no native code.

IPADIC tags are mapped onto the UniDic-style names the rest of the code uses:

* part of speech: 名詞,形容動詞語幹 -> 形状詞 (na-adjective stem), 名詞,代名詞 -> 代名詞,
  記号 -> 補助記号, 接頭詞 -> 接頭辞; 名詞,数 gets pos2 数詞;
* conjugation form: 基本形 -> 終止形-一般, 連用形 -> 連用形-一般,
  連用タ接続 -> 連用形-促音便, and so on.
"""

from dataclasses import dataclass
from functools import cache, lru_cache

FORMS = {
    "基本形": "終止形-一般",
    "連用形": "連用形-一般",
    "連用タ接続": "連用形-促音便",
    "連用テ接続": "連用形-一般",
    "連用ゴザイ接続": "連用形-一般",
    "未然形": "未然形-一般",
    "未然ウ接続": "未然形-一般",
    "未然ヌ接続": "未然形-一般",
    "仮定形": "仮定形-一般",
    "仮定縮約１": "仮定形-融合",
    "命令ｅ": "命令形",
    "命令ｒｏ": "命令形",
    "命令ｙｏ": "命令形",
    "命令ｉ": "命令形",
    "体言接続": "連体形-一般",
    "ガル接続": "語幹-一般",
}


@dataclass(frozen=True)
class Token:
    surface: str
    pos: str  # UniDic-style top-level part of speech
    pos2: str  # second level, e.g. 数詞 for numbers
    form: str  # UniDic-style conjugation form ("" if not conjugating)
    base: str  # dictionary form
    reading: str  # katakana reading of the surface
    start: int
    end: int


@cache
def _tokenizer():
    from janome.tokenizer import Tokenizer  # loading the dictionary takes ~1 s; done once

    return Tokenizer()


def _map_pos(parts: list[str]) -> tuple[str, str]:
    top = parts[0]
    second = parts[1] if len(parts) > 1 else "*"
    if top == "名詞":
        if second == "形容動詞語幹":
            return "形状詞", "一般"
        if second == "代名詞":
            return "代名詞", "*"
        if second == "数":
            return "名詞", "数詞"
        return "名詞", second
    if top == "記号":
        return "補助記号", second
    if top == "接頭詞":
        return "接頭辞", second
    if top == "フィラー":
        return "感動詞", second
    return top, second


@lru_cache(maxsize=4096)
def _tokens(text: str) -> tuple[Token, ...]:
    out, pos = [], 0
    for word in _tokenizer().tokenize(text):
        surface = word.surface
        start = text.find(surface, pos)
        if start < 0:
            start = pos
        end = start + len(surface)
        top, second = _map_pos(word.part_of_speech.split(","))
        base = word.base_form if word.base_form not in ("*", "") else surface
        reading = word.reading if word.reading not in ("*", "") else surface
        out.append(
            Token(
                surface=surface,
                pos=top,
                pos2=second,
                form=FORMS.get(word.infl_form, ""),
                base=base,
                reading=reading,
                start=start,
                end=end,
            )
        )
        pos = end
    return tuple(out)


def tokenize(text: str) -> list[Token]:
    """Tokens of ``text`` in order, with character offsets."""
    return list(_tokens(text))


@lru_cache(maxsize=4096)
def dictionary_reading(base: str) -> str:
    """Katakana reading of a dictionary form (飲む -> ノム), for flashcards."""
    return "".join(t.reading for t in _tokens(base)) or base


def surfaces(text: str) -> set[str]:
    return {t.surface for t in _tokens(text)}

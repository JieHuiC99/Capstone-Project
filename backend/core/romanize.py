"""Romanization shown under conversation replies (5 Dec feedback: romaji / romaja on or off).

Japanese: Hepburn from the kana reading (long vowels written out, e.g. kyou, koohii, so the
spelling maps one-to-one onto the kana). Korean: Revised Romanization of Korean with the common
sound changes (linking, nasalisation, ㄹ rules). Both are approximate reading aids, not a
pronunciation guide (L-72). Chinese uses pinyin, which the tokens already carry.
"""

# --- Japanese -------------------------------------------------------------------

_KANA = {
    "あ": "a", "い": "i", "う": "u", "え": "e", "お": "o",
    "か": "ka", "き": "ki", "く": "ku", "け": "ke", "こ": "ko",
    "さ": "sa", "し": "shi", "す": "su", "せ": "se", "そ": "so",
    "た": "ta", "ち": "chi", "つ": "tsu", "て": "te", "と": "to",
    "な": "na", "に": "ni", "ぬ": "nu", "ね": "ne", "の": "no",
    "は": "ha", "ひ": "hi", "ふ": "fu", "へ": "he", "ほ": "ho",
    "ま": "ma", "み": "mi", "む": "mu", "め": "me", "も": "mo",
    "や": "ya", "ゆ": "yu", "よ": "yo",
    "ら": "ra", "り": "ri", "る": "ru", "れ": "re", "ろ": "ro",
    "わ": "wa", "ゐ": "i", "ゑ": "e", "を": "o", "ん": "n",
    "が": "ga", "ぎ": "gi", "ぐ": "gu", "げ": "ge", "ご": "go",
    "ざ": "za", "じ": "ji", "ず": "zu", "ぜ": "ze", "ぞ": "zo",
    "だ": "da", "ぢ": "ji", "づ": "zu", "で": "de", "ど": "do",
    "ば": "ba", "び": "bi", "ぶ": "bu", "べ": "be", "ぼ": "bo",
    "ぱ": "pa", "ぴ": "pi", "ぷ": "pu", "ぺ": "pe", "ぽ": "po",
    "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o", "ゔ": "vu",
}  # fmt: skip
# Second kana of a combination: きゃ -> kya, しゃ -> sha, ちゃ -> cha, じゃ -> ja.
_SMALL_Y = {"ゃ": "a", "ゅ": "u", "ょ": "o"}
_SMALL_VOWEL = {"ぁ": "a", "ぃ": "i", "ぇ": "e", "ぉ": "o"}  # ファ -> fa, ティ -> ti
_PUNCT = {"。": ".", "、": ",", "！": "!", "？": "?", "「": '"', "」": '"', "・": " ", "　": " "}
# Greetings that end in the particle は, written as one word.
_WA_WORDS = {"こんにちは": "konnichiwa", "こんばんは": "konbanwa"}


def _hiragana(text: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in text)


def ja(kana: str, particle: bool = False) -> str:
    """Hepburn for a kana reading; with ``particle``, は and へ read wa and e."""
    text = _hiragana(kana)
    if text in _WA_WORDS:
        return _WA_WORDS[text]
    if particle and text in ("は", "へ"):
        return {"は": "wa", "へ": "e"}[text]
    out: list[str] = []
    double_next = False
    i = 0
    while i < len(text):
        c = text[i]
        nxt = text[i + 1] if i + 1 < len(text) else ""
        if c == "っ":
            double_next = True
            i += 1
            continue
        if c == "ー":
            vowel = next((ch for ch in reversed("".join(out)) if ch in "aeiou"), "")
            out.append(vowel)
            i += 1
            continue
        if c in _PUNCT:
            out.append(_PUNCT[c])
            i += 1
            continue
        roman = _KANA.get(c)
        if roman is None:
            out.append(c)  # kanji without a reading, Latin letters, digits
            i += 1
            continue
        step = 1
        if nxt in _SMALL_Y and roman.endswith("i") and c != "い":
            stem = roman[:-1]
            roman = (stem if stem in ("sh", "ch", "j") else stem + "y") + _SMALL_Y[nxt]
            step = 2
        elif nxt in _SMALL_VOWEL and c not in _SMALL_VOWEL:
            roman = roman.rstrip("aeiou") + _SMALL_VOWEL[nxt]  # ファ fa, ティ ti
            step = 2
        if double_next:
            roman = ("t" + roman) if roman.startswith("ch") else roman[0] + roman
            double_next = False
        if c == "ん" and nxt and (_KANA.get(nxt, "x")[0] in "aeiouy"):
            roman = "n'"  # ほんや hon'ya, not honya
        out.append(roman)
        i += step
    return "".join(out)


# --- Korean ---------------------------------------------------------------------

_BASE = 0xAC00
_INITIAL = "g kk n d tt r m b pp s ss - j jj ch k t p h".replace("-", "").split(" ")
_VOWEL = "a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i".split()
_FINALS = "_ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"
# Final consonant -> (sound at the end of a syllable, the part that moves to a following ㅇ).
_FINAL = {
    "ㄱ": ("k", "g"), "ㄲ": ("k", "kk"), "ㄳ": ("k", "s"), "ㄴ": ("n", "n"), "ㄵ": ("n", "j"),
    "ㄶ": ("n", "n"), "ㄷ": ("t", "d"), "ㄹ": ("l", "r"), "ㄺ": ("k", "lg"), "ㄻ": ("m", "lm"),
    "ㄼ": ("l", "lb"), "ㄽ": ("l", "ls"), "ㄾ": ("l", "lt"), "ㄿ": ("p", "lp"), "ㅀ": ("l", "r"),
    "ㅁ": ("m", "m"), "ㅂ": ("p", "b"), "ㅄ": ("p", "ps"), "ㅅ": ("t", "s"), "ㅆ": ("t", "ss"),
    "ㅇ": ("ng", "ng"), "ㅈ": ("t", "j"), "ㅊ": ("t", "ch"), "ㅋ": ("k", "k"), "ㅌ": ("t", "t"),
    "ㅍ": ("p", "p"), "ㅎ": ("t", ""),
}  # fmt: skip
_NASAL = {"k": "ng", "t": "n", "p": "m"}  # before ㄴ or ㅁ


def _split(ch: str) -> tuple[int, int, str] | None:
    code = ord(ch) - _BASE
    if not 0 <= code < 11172:
        return None
    return code // 588, (code % 588) // 28, _FINALS[code % 28]


def ko(text: str) -> str:
    """Revised Romanization of a Korean word or phrase (spaces and punctuation kept)."""
    out: list[str] = []
    chars = list(text)
    carried = None  # initial sound moved over from the previous syllable's final
    prev_end = ""  # how the previous syllable ended ("" after a vowel)
    for i, ch in enumerate(chars):
        parts = _split(ch)
        if parts is None:
            out.append(ch)
            carried = None
            prev_end = ""
            continue
        initial, vowel, final = parts
        nxt = _split(chars[i + 1]) if i + 1 < len(chars) else None
        onset = _INITIAL[initial]
        if carried is not None:
            onset = carried
        elif initial == 5 and prev_end and prev_end not in ("l", "n"):
            onset = "n"  # ㄹ after a consonant other than ㄹ/ㄴ is read n (심리 simni)
        syllable = onset + _VOWEL[vowel]
        carried = None
        if final != "_":
            end, moves = _FINAL[final]
            if nxt and nxt[0] == 11 and final != "ㅇ":  # next syllable starts with silent ㅇ
                # Linking: the final is read as the next syllable's first sound (한국어 hangugeo);
                # of a double final, the first letter stays (읽어요 ilgeoyo).
                double = moves.startswith("l") and len(moves) > 1
                end, carried = ("l", moves[1:]) if double else ("", moves)
            else:
                if nxt and nxt[0] in (2, 6):  # ㄴ, ㅁ: nasalisation
                    end = _NASAL.get(end, end)
                if nxt and nxt[0] == 5:  # ㄹ next
                    if end in ("n", "l"):
                        end, carried = "l", "l"
                    elif end in _NASAL:
                        end, carried = _NASAL[end], "n"
                if final == "ㅎ" and nxt and nxt[0] in (0, 3, 12):  # ㅎ + ㄱ/ㄷ/ㅈ -> k/t/ch
                    end, carried = "", {0: "k", 3: "t", 12: "ch"}[nxt[0]]
                if final == "ㄹ" and carried is None and nxt and nxt[0] == 5:
                    carried = "l"
            syllable += end
        prev_end = end if final != "_" else ""
        out.append(syllable)
    return "".join(out)

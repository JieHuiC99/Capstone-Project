"""Grammar feedback on learner messages (FR-CHAT-02, ADR-004).

Two sources, merged:

1. **Rules**: curated checks for common N5/N4 learner errors. Each rule is
   deterministic and unit-tested. Rules that depend on the part of speech
   (e.g. i-adjective vs na-adjective) use tokens from core.japanese; the rest are
   regular expressions.
2. **LLM check**: the dialogue model is asked for JSON corrections. Its output
   is validated (the span must occur in the message, the fix must differ) and
   anything overlapping a rule finding is dropped. LLM items are labelled with
   ``source="llm"`` so the app can show them as less certain.

Each finding is a dict:
``{rule, category, severity, span, fix, explain, source, start, end}``.
"""

import json
import logging
import re
import time
from dataclasses import dataclass, field

from core import japanese

from . import llm
from .llm import DialogueUnavailable
from .prompts import GRAMMAR_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

MAX_LLM_FINDINGS = 3
ERROR = "error"
HINT = "hint"  # style advice, not a grammar error


Token = japanese.Token


def tokenize(text: str) -> list[Token]:
    return japanese.tokenize(text)


def _finding(rule, category, span, fix, explain, start, severity=ERROR):
    return {
        "rule": rule,
        "category": category,
        "severity": severity,
        "span": span,
        "fix": fix,
        "explain": explain,
        "source": "rule",
        "start": start,
        "end": start + len(span),
    }


# ---------------------------------------------------------------------------
# Token-based rules
# ---------------------------------------------------------------------------


def _is_dictionary_form(token: Token) -> bool:
    return token.form.startswith("終止形")


def rule_iadj_past(text, tokens):
    """難しいでした → 難しかったです (i-adjectives conjugate themselves)."""
    out = []
    for adj, desu, ta in zip(tokens, tokens[1:], tokens[2:], strict=False):
        if (
            adj.pos == "形容詞"
            and _is_dictionary_form(adj)
            and desu.base == "です"
            and desu.surface == "でし"
            and ta.surface == "た"
        ):
            stem = "よ" if adj.surface in ("いい", "良い") else adj.surface[:-1]
            if adj.surface == "良い":
                stem = "良"
            span = text[adj.start : ta.end]
            out.append(
                _finding(
                    "IADJ_PAST",
                    "i-adjective past",
                    span,
                    f"{stem}かったです",
                    "An i-adjective forms its own past tense: change い to かった, "
                    "then add です (not でした).",
                    adj.start,
                )
            )
    return out


def rule_iadj_na(text, tokens):
    """大きいな犬 → 大きい犬 (な is only for na-adjectives)."""
    out = []
    for adj, na, noun in zip(tokens, tokens[1:], tokens[2:], strict=False):
        if (
            adj.pos == "形容詞"
            and _is_dictionary_form(adj)
            and na.surface == "な"
            and noun.pos in ("名詞", "代名詞")
        ):
            span = text[adj.start : na.end]
            out.append(
                _finding(
                    "IADJ_NA",
                    "i-adjective with な",
                    span,
                    adj.surface,
                    "An i-adjective goes straight before a noun; な is only used "
                    "with na-adjectives.",
                    adj.start,
                )
            )
    return out


def rule_naadj_i(text, tokens):
    """静かいです → 静かです (na-adjectives do not take い)."""
    out = []
    for adj, extra in zip(tokens, tokens[1:], strict=False):
        # IPADIC tags this い as a verb (いる); after a na-adjective stem it is always wrong.
        if adj.pos == "形状詞" and extra.surface == "い":
            span = text[adj.start : extra.end]
            out.append(
                _finding(
                    "NAADJ_I",
                    "na-adjective with い",
                    span,
                    adj.surface,
                    f"{adj.surface} is a na-adjective, so it does not end in い. "
                    f"Say {adj.surface}です, or {adj.surface}な before a noun.",
                    adj.start,
                )
            )
    return out


def rule_verb_desu(text, tokens):
    """読むです → 読むことです / 読みます (no です straight after a dictionary-form verb)."""
    out = []
    for verb, desu in zip(tokens, tokens[1:], strict=False):
        if verb.pos == "動詞" and _is_dictionary_form(verb) and desu.base == "です":
            span = text[verb.start : desu.end]
            out.append(
                _finding(
                    "VERB_DESU",
                    "verb + です",
                    span,
                    f"{verb.surface}ことです",
                    "です cannot follow a dictionary-form verb. Use the ます form, or "
                    "add こと to turn the verb into a noun (e.g. 趣味は本を読むことです).",
                    verb.start,
                )
            )
    return out


def rule_double_copula(text, tokens):
    """学生だです → 学生です (だ and です are the same word, plain and polite)."""
    out = []
    for da, desu in zip(tokens, tokens[1:], strict=False):
        if da.surface == "だ" and da.pos == "助動詞" and desu.base == "です":
            span = text[da.start : desu.end]
            out.append(
                _finding(
                    "COPULA_DOUBLE",
                    "double copula",
                    span,
                    "です",
                    "だ and です mean the same thing (plain and polite); use only one.",
                    da.start,
                )
            )
    return out


_POLITE_ENDINGS = {"です", "ます"}


def _sentence_style(content: list[Token]) -> str | None:
    """'polite', 'plain' or None (fragment) for one sentence's content tokens."""
    if not content:
        return None
    if any(t.base in _POLITE_ENDINGS for t in content[-3:]):
        return "polite"  # です, ます, でした, ました, ません, ...
    last = content[-1]
    if last.surface == "だ" or (last.pos in ("動詞", "形容詞") and _is_dictionary_form(last)):
        return "plain"
    if last.surface == "た" and len(content) > 1 and content[-2].pos in ("動詞", "形容詞"):
        return "plain"  # 行った, 楽しかった
    return None


def rule_polite_mix(text, tokens):
    """Mixing polite (です/ます) and plain sentence endings in one message (hint only)."""
    styles, sentence = set(), []
    for token in [*tokens, None]:
        if token is None or token.surface in ("。", "！", "？", "!", "?"):
            content = [t for t in sentence if t.pos not in ("助詞", "補助記号", "感動詞")]
            style = _sentence_style(content)
            if style:
                styles.add(style)
            sentence = []
        else:
            sentence.append(token)
    if styles == {"polite", "plain"}:
        return [
            _finding(
                "POLITE_MIX",
                "polite and plain mixed",
                text,
                "",
                "This message mixes polite (です/ます) and plain endings. Pick one "
                "style; with new people, use です/ます.",
                0,
                severity=HINT,
            )
        ]
    return []


# ---------------------------------------------------------------------------
# Regular-expression rules
# ---------------------------------------------------------------------------

# Path nouns legitimately take を with motion verbs (道を行く = go along the road).
_PATH_NOUNS = "道|みち|橋|はし|川|かわ|通り|とおり|廊下|角|かど|空|そら|公園の中"

# Common N5/N4 na-adjectives (kanji and kana spellings).
_NA_ADJECTIVES = (
    "静か|しずか|有名|ゆうめい|元気|げんき|好き|すき|便利|べんり|不便|ふべん|上手|じょうず|"
    "下手|へた|暇|ひま|簡単|かんたん|親切|しんせつ|大変|たいへん|大切|たいせつ|丈夫|じょうぶ|"
    "賑やか|にぎやか|綺麗|きれい"
)

REGEX_RULES = [
    {
        "rule": "MOTION_WO",
        "category": "destination particle",
        # 行く/来る/帰る after を; 行わ/行い/行う (おこなう) and 来週/来年 are excluded.
        "pattern": re.compile(
            r"(?P<span>を(?P<verb>行(?=[きくかっけこ])|来(?=[まるたてな])"
            r"|帰(?=[りるっらろれ])|いき|いく|かえり|かえる))"
        ),
        "fix": lambda m: "に" + m.group("verb"),
        "explain": "Use に (or へ) for the place you go to, come to or return to.",
        "unless_before": re.compile(rf"({_PATH_NOUNS})$"),
    },
    {
        # Fallback for na-adjectives the tokeniser splits oddly (静かい -> 静 + かい).
        "rule": "NAADJ_I",
        "category": "na-adjective with い",
        "pattern": re.compile(r"(?P<span>(?P<adj>" + _NA_ADJECTIVES + r")い)(?![っるまらりれろ])"),
        "fix": lambda m: m.group("adj"),
        "explain": "This is a na-adjective, so it does not end in い. Say …です, or …な before a "
        "noun.",
    },
    {
        "rule": "SUMU_DE",
        "category": "location particle",
        "pattern": re.compile(r"(?P<span>で住)(?=[んみむま])"),
        "fix": lambda m: "に住",
        "explain": "住む takes に for where you live (東京に住んでいます).",
    },
    {
        "rule": "FUTURE_PAST",
        "category": "tense",
        "pattern": re.compile(
            r"(?P<time>明日|あした|あす|来週|らいしゅう|来月|らいげつ|来年|らいねん)"
            r"[^。！？!?]*?(?P<span>ました)(?=[。！？!?]|$)"
        ),
        "fix": lambda m: "ます",
        "explain": "The time word refers to the future, so use the non-past ます form.",
    },
    # Added 12 Nov from errors seen in the 10 Nov phone test.
    {
        "rule": "GREETING_WA",
        "category": "spelling",
        "pattern": re.compile(r"(?P<span>(?P<word>こんばん|こんにち)わ)"),
        "fix": lambda m: m.group("word") + "は",
        "explain": "Greetings are written with the particle は (read わ): こんにちは、こんばんは.",
    },
    {
        "rule": "WO_PARTICLE",
        "category": "object particle spelling",
        # A noun written in kanji/katakana, then お, then a common transitive verb.
        "pattern": re.compile(
            r"(?<=[一-鿿ァ-ヶー])(?P<span>お)"
            r"(?=読|飲|食べ|書|買|聞き|勉強|作|洗|使|習|撮|たべ|のみ|よみ|かい|みま)"
        ),
        "fix": lambda m: "を",
        "explain": "The object particle is written を (read o), not お: 本を読みます.",
    },
    {
        "rule": "IADJ_NEG_PAST",
        "category": "i-adjective negative past",
        "pattern": re.compile(r"(?P<span>くないでした)"),
        "fix": lambda m: "くなかったです",
        "explain": "The past of …くない is …くなかった: おいしくなかったです.",
    },
]


def _regex_findings(text):
    out = []
    for rule in REGEX_RULES:
        for match in rule["pattern"].finditer(text):
            start = match.start("span")
            guard = rule.get("unless_before")
            if guard and guard.search(text[:start]):
                continue
            out.append(
                _finding(
                    rule["rule"],
                    rule["category"],
                    match.group("span"),
                    rule["fix"](match),
                    rule["explain"],
                    start,
                )
            )
    return out


def rule_tte_colloquial(text, tokens):
    """日本語て → 日本語って: casual topic marker after a noun (a style tip, not an error).

    Added 12 Nov from the 10 Nov phone test. A verb's te-form (来て, 見て) is a verb token
    followed by て, so it is never flagged.
    """
    out = []
    for prev, tok in zip(tokens, tokens[1:], strict=False):
        if prev.pos == "名詞" and tok.surface == "て" and tok.pos == "助詞":
            out.append(
                _finding(
                    "TTE_COLLOQUIAL",
                    "casual topic marker",
                    "て",
                    "って",
                    "After a noun, the casual topic marker is って (日本語って難しい), "
                    "or use は in polite speech.",
                    tok.start,
                    severity=HINT,
                )
            )
    return out


TOKEN_RULES = [
    rule_iadj_past,
    rule_iadj_na,
    rule_naadj_i,
    rule_verb_desu,
    rule_double_copula,
    rule_polite_mix,
    rule_tte_colloquial,
]


def rule_findings(text: str) -> list[dict]:
    """All rule findings for ``text``, in reading order."""
    tokens = tokenize(text)
    findings = _regex_findings(text)
    for rule in TOKEN_RULES:
        findings.extend(rule(text, tokens))
    # The token rule and its regex fallback can both catch the same na-adjective error.
    unique = {(f["rule"], f["start"]): f for f in findings}
    return sorted(unique.values(), key=lambda f: (f["start"], f["rule"]))


# ---------------------------------------------------------------------------
# LLM check
# ---------------------------------------------------------------------------


def parse_llm_findings(text: str, raw: str) -> list[dict]:
    """Validate the model's JSON; anything malformed or unverifiable is dropped."""
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return []
    errors = data.get("errors") if isinstance(data, dict) else None
    if not isinstance(errors, list):
        return []
    out = []
    for item in errors:
        if not isinstance(item, dict):
            continue
        span, fix, explain = item.get("span"), item.get("fix"), item.get("explain", "")
        meaning = item.get("meaning", "")
        if not isinstance(span, str) or not isinstance(fix, str) or not span.strip():
            continue
        span = span.strip()
        fix = fix.strip()
        start = text.find(span)
        if start < 0 or fix == span or fix == "":
            continue  # the span is not in the message, or nothing would change
        out.append(
            {
                "rule": "LLM",
                "category": "ai suggestion",
                "severity": ERROR,
                "span": span,
                "fix": fix,
                "explain": explain.strip() if isinstance(explain, str) else "",
                # 13 Dec: what the corrected words mean, in the learner's own language.
                "meaning": meaning.strip()[:MAX_MEANING] if isinstance(meaning, str) else "",
                "source": "llm",
                "start": start,
                "end": start + len(span),
            }
        )
        if len(out) == MAX_LLM_FINDINGS:
            break
    return out


# FR-CHAT-09: the same call also suggests one more natural wording, so the richer feedback
# costs no extra model request (the hosted free tier is rate-limited, L-65).
NATURAL_NOTE = (
    ' Also add the key "natural": the whole sentence as a native speaker would say it, kept '
    'simple enough for the same beginner, in the same language as the sentence; use "" if '
    "the sentence is already natural."
)


def meaning_note(into: str = "English") -> str:
    """13 Dec: ask for meanings in the same call, so the learner sees what the fix says."""
    return (
        f' For each error also add the key "meaning": what the corrected words mean in {into}. '
        f'Add the key "natural_meaning": the {into} meaning of "natural" ("" if "natural" is "").'
    )


MAX_MEANING = 300
MAX_NATURAL_FACTOR = 3  # a rewording much longer than the learner's sentence is not a rewording


def _plain(text: str) -> str:
    return re.sub(r"[\s。、．，,.!?！？]+", "", text).lower()


def parse_natural(text: str, raw: str) -> str:
    """The model's "natural" rewording, or "" when missing, unchanged or implausible."""
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return ""
    natural = data.get("natural") if isinstance(data, dict) else None
    if not isinstance(natural, str):
        return ""
    natural = natural.strip()
    if not natural or _plain(natural) == _plain(text):
        return ""
    if len(natural) > MAX_NATURAL_FACTOR * len(text) + 20:
        return ""
    return natural


def parse_natural_meaning(raw: str) -> str:
    """The meaning of the natural wording, or "" when missing."""
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return ""
    value = data.get("natural_meaning") if isinstance(data, dict) else None
    return value.strip()[:MAX_MEANING] if isinstance(value, str) else ""


@dataclass
class LlmCheck:
    findings: list[dict] = field(default_factory=list)
    latency_ms: int = 0
    ok: bool = False  # False when the model could not be reached (rules only)
    natural: str = ""
    natural_meaning: str = ""


def llm_findings(
    text: str, prompt: str = GRAMMAR_SYSTEM_PROMPT, code: str = "ja", into: str = "English"
) -> LlmCheck:
    """The model's suggested corrections, a more natural wording, and the time taken (ms).

    Uses the language's model (FR-CHAT-08): the tuned model when installed, so the base
    model is never loaded beside it."""
    started = time.perf_counter()
    try:
        completion = llm.chat(
            code,
            [
                {"role": "system", "content": prompt + NATURAL_NOTE + meaning_note(into)},
                {"role": "user", "content": text},
            ],
            temperature=0.0,
            json_output=True,
            max_tokens=380,
        )
    except DialogueUnavailable:
        logger.warning("Grammar LLM check skipped: dialogue model unavailable")
        return LlmCheck(latency_ms=round((time.perf_counter() - started) * 1000))
    return LlmCheck(
        parse_llm_findings(text, completion.text),
        completion.latency_ms,
        True,
        parse_natural(text, completion.text),
        parse_natural_meaning(completion.text),
    )


def _reading(text: str) -> str:
    return "".join(t.reading for t in tokenize(text))


def spelling_only(finding: dict, code: str) -> bool:
    """Whether an AI "fix" only writes the same words another way (きのう -> 昨日).

    Kana and kanji spellings are both correct, and speech scoring treats them as equal (kana
    CER), so they are not grammar errors and are not shown."""
    if code != "ja":
        return False
    return _reading(finding["span"]) == _reading(finding["fix"])


def _overlaps(a, b):
    return a["start"] < b["end"] and b["start"] < a["end"]


def merge(rules: list[dict], llm: list[dict]) -> list[dict]:
    """Rule findings first; LLM findings that overlap a rule error are dropped."""
    rule_errors = [f for f in rules if f["severity"] == ERROR]
    kept = [f for f in llm if not any(_overlaps(f, r) for r in rule_errors)]
    return rules + kept


CHECKED_RULES = "rules"
CHECKED_RULES_AI = "rules+ai"


@dataclass
class Feedback:
    findings: list[dict] = field(default_factory=list)
    llm_ms: int = 0
    # FR-CHAT-02: which checks ran, so the app never says "no issues" when only rules ran.
    checked_by: str = CHECKED_RULES
    natural: str = ""
    natural_meaning: str = ""


def check(text: str, *, use_llm: bool = True, pack=None) -> Feedback:
    """Rule findings from the language pack (ADR-011), plus labelled LLM suggestions."""
    if pack is None:
        from core import languages

        pack = languages.get(languages.DEFAULT)
    rules = pack.grammar(text)
    if not use_llm:
        return Feedback(rules, 0)
    # The English course is glossed in Malay (FR-LANG-04), the others in English.
    result = llm_findings(
        text, pack.grammar_llm_prompt(), pack.code, "Malay" if pack.code == "en" else "English"
    )
    if not result.ok:
        return Feedback(rules, result.latency_ms, CHECKED_RULES)
    natural = result.natural
    if natural and pack.reply_problem(natural) is not None:
        natural = ""  # not in the course language
    suggestions = [f for f in result.findings if not spelling_only(f, pack.code)]
    meaning = result.natural_meaning if natural else ""
    return Feedback(
        merge(rules, suggestions), result.latency_ms, CHECKED_RULES_AI, natural, meaning
    )

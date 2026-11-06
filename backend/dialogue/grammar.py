"""Grammar feedback on learner messages (FR-CHAT-02, ADR-004).

Two sources, merged:

1. **Rules**: curated checks for common N5/N4 learner errors. Each rule is
   deterministic and unit-tested. Rules that depend on the part of speech
   (e.g. i-adjective vs na-adjective) use fugashi/UniDic tokens; the rest are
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
from functools import cache

from .llm import DialogueUnavailable, get_client
from .prompts import GRAMMAR_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

MAX_LLM_FINDINGS = 3
ERROR = "error"
HINT = "hint"  # style advice, not a grammar error


@cache
def _tagger():
    import fugashi  # imported lazily: loading the dictionary takes ~0.2 s

    return fugashi.Tagger()


@dataclass
class Token:
    surface: str
    pos: str  # UniDic pos1, e.g. 名詞, 動詞, 形容詞, 形状詞, 助動詞
    form: str  # conjugation form, e.g. 終止形-一般
    base: str  # dictionary form (orthBase)
    start: int
    end: int


def tokenize(text: str) -> list[Token]:
    tokens, pos = [], 0
    for word in _tagger()(text):
        start = text.find(word.surface, pos)
        if start < 0:  # should not happen; fall back to running position
            start = pos
        end = start + len(word.surface)
        feature = word.feature
        tokens.append(
            Token(
                surface=word.surface,
                pos=feature.pos1 or "",
                form=feature.cForm or "",
                base=feature.orthBase or word.surface,
                start=start,
                end=end,
            )
        )
        pos = end
    return tokens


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
        if adj.pos == "形状詞" and extra.surface == "い" and extra.pos != "動詞":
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


TOKEN_RULES = [
    rule_iadj_past,
    rule_iadj_na,
    rule_naadj_i,
    rule_verb_desu,
    rule_double_copula,
    rule_polite_mix,
]


def rule_findings(text: str) -> list[dict]:
    """All rule findings for ``text``, in reading order."""
    tokens = tokenize(text)
    findings = _regex_findings(text)
    for rule in TOKEN_RULES:
        findings.extend(rule(text, tokens))
    return sorted(findings, key=lambda f: (f["start"], f["rule"]))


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
                "source": "llm",
                "start": start,
                "end": start + len(span),
            }
        )
        if len(out) == MAX_LLM_FINDINGS:
            break
    return out


def llm_findings(text: str) -> tuple[list[dict], int]:
    """The model's suggested corrections and the time taken (ms)."""
    started = time.perf_counter()
    try:
        completion = get_client().chat(
            [
                {"role": "system", "content": GRAMMAR_SYSTEM_PROMPT},
                {"role": "user", "content": text},
            ],
            temperature=0.0,
            json_output=True,
            max_tokens=200,
        )
    except DialogueUnavailable:
        logger.warning("Grammar LLM check skipped: dialogue model unavailable")
        return [], round((time.perf_counter() - started) * 1000)
    return parse_llm_findings(text, completion.text), completion.latency_ms


def _overlaps(a, b):
    return a["start"] < b["end"] and b["start"] < a["end"]


def merge(rules: list[dict], llm: list[dict]) -> list[dict]:
    """Rule findings first; LLM findings that overlap a rule error are dropped."""
    rule_errors = [f for f in rules if f["severity"] == ERROR]
    kept = [f for f in llm if not any(_overlaps(f, r) for r in rule_errors)]
    return rules + kept


@dataclass
class Feedback:
    findings: list[dict] = field(default_factory=list)
    llm_ms: int = 0


def check(text: str, *, use_llm: bool = True) -> Feedback:
    rules = rule_findings(text)
    if not use_llm:
        return Feedback(rules, 0)
    llm, llm_ms = llm_findings(text)
    return Feedback(merge(rules, llm), llm_ms)

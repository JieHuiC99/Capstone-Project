"""Roleplay scenarios as finite-state machines (FR-RP-01, FR-RP-02).

A scenario script (``dialogue/data/scenarios/*.json``) is human-authored:

* every **state** has the partner's line, a hint for the learner and a
  redirect line used when the learner goes off-script;
* every **intent** a state accepts names the state it leads to, and has
  keyword patterns (kana and kanji spellings) that recognise it.

The ``transitions`` library builds the machine from the script, so only the
authored transitions exist. Learner input is matched to an intent by the
patterns first. Only if none match is the dialogue model asked, and it may
only choose among the current state's intents (or "none"). Partner lines are
always the authored ones, so the conversation cannot leave the script; this
is the bounded-roleplay mitigation for misleading AI output (proposal 4.4.3).
"""

import json
import re
import time
import unicodedata
from dataclasses import dataclass

from django.conf import settings
from django.utils import timezone
from transitions import Machine, MachineError

from core import languages

from . import llm
from .llm import DialogueUnavailable

MATCH_PATTERN = "pattern"
MATCH_LLM = "llm"
MATCH_REPEAT = "repeat"
MATCH_NONE = "none"

# Asking the partner to repeat works in every state and never changes it.
REPEAT_PATTERNS = ("もう一度", "もういちど", "もう1度", "わかりません", "分かりません")
_STRIP = re.compile(r"[\s、。．，,.!?！？「」『』・〜~]")
SHORT_HIRAGANA = re.compile(r"^[ぁ-ゖ]+$")
JAPANESE = re.compile(r"[぀-ヿ一-鿿]")


class ScriptError(ValueError):
    """The scenario script is inconsistent."""


def normalise(text: str) -> str:
    return _STRIP.sub("", unicodedata.normalize("NFKC", text))


def validate_script(script: dict) -> None:
    """Raise ScriptError unless every transition is well formed and the end is reachable."""
    states = script.get("states") or {}
    start = script.get("start")
    if start not in states:
        raise ScriptError(f"start state {start!r} is not defined")
    finals = {name for name, s in states.items() if s.get("final")}
    if not finals:
        raise ScriptError("no final state")
    for name, state in states.items():
        if not state.get("line"):
            raise ScriptError(f"state {name!r} has no partner line")
        if state.get("final"):
            continue
        intents = state.get("intents") or []
        if not intents:
            raise ScriptError(f"state {name!r} has no intents")
        if not state.get("redirect"):
            raise ScriptError(f"state {name!r} has no redirect line")
        seen = set()
        for intent in intents:
            if intent["name"] in seen:
                raise ScriptError(f"state {name!r} repeats intent {intent['name']!r}")
            seen.add(intent["name"])
            if intent["next"] not in states:
                raise ScriptError(f"{name}.{intent['name']} leads to unknown {intent['next']!r}")
            if not intent.get("patterns"):
                raise ScriptError(f"{name}.{intent['name']} has no patterns")
    # Every state must be reachable from the start, and a final state from every state.
    graph = {n: {i["next"] for i in s.get("intents", [])} for n, s in states.items()}
    reachable, frontier = {start}, [start]
    while frontier:
        for nxt in graph[frontier.pop()]:
            if nxt not in reachable:
                reachable.add(nxt)
                frontier.append(nxt)
    if unreachable := set(states) - reachable:
        raise ScriptError(f"unreachable states: {sorted(unreachable)}")
    for name in states:
        seen, frontier = {name}, [name]
        while frontier and not (seen & finals):
            for nxt in graph[frontier.pop()]:
                if nxt not in seen:
                    seen.add(nxt)
                    frontier.append(nxt)
        if not seen & finals:
            raise ScriptError(f"no final state reachable from {name!r}")


class _Session:
    """The model object the ``transitions`` machine drives."""


def build_machine(script: dict, state: str) -> _Session:
    session = _Session()
    transitions = [
        {"trigger": intent["name"], "source": name, "dest": intent["next"]}
        for name, s in script["states"].items()
        for intent in s.get("intents", [])
    ]
    Machine(
        model=session,
        states=list(script["states"]),
        transitions=transitions,
        initial=state,
        auto_transitions=False,  # no implicit to_<state>() shortcuts: only authored moves
        ignore_invalid_triggers=False,
    )
    return session


@dataclass(frozen=True)
class Step:
    state_before: str
    state_after: str
    intent: str | None
    matched_by: str
    line: str
    hint: str
    completed: bool
    classify_ms: int


def _hits(pattern: str, norm: str, words: set[str], raw: str = "") -> bool:
    """Short hiragana patterns (はい, みず) must be a whole word: は+いい is not はい.

    Patterns in Latin letters (English scripts, ADR-011) match whole words, ignoring
    case, so "no" is not found in "another". Longer or kanji/katakana patterns match
    anywhere in the normalised text.
    """
    if pattern.isascii() and re.search(r"[A-Za-z]", pattern):
        found = re.search(rf"(?<![a-z]){re.escape(pattern.lower())}(?![a-z])", raw.lower())
        return found is not None
    pattern = normalise(pattern)
    if len(pattern) <= 2 and SHORT_HIRAGANA.match(pattern):
        return pattern in words
    return pattern in norm


def match_pattern(state: dict, text: str, level: str = "N5") -> str | None:
    from core import languages

    norm = normalise(text)
    words = languages.for_level(level).surfaces(norm)
    for intent in state.get("intents", []):
        if any(_hits(p, norm, words, text) for p in intent["patterns"]):
            return intent["name"]
    return None


def classify_with_model(state: dict, text: str, code: str = "ja") -> tuple[str | None, int]:
    """Ask the model to pick one of the state's intents; anything else counts as none."""
    options = {
        i["name"]: i.get("description", "") + " e.g. " + " / ".join(i.get("examples", [])[:2])
        for i in state["intents"]
    }
    prompt = (
        "A Japanese learner is in a roleplay. The partner just said: "
        f"{state['line']}\nThe learner answered: {text}\n"
        "Which option matches what the learner meant? Options:\n"
        + "\n".join(f"- {name}: {desc}" for name, desc in options.items())
        + "\n- none: none of the above\n"
        "Choose none if the answer does not respond to the partner, is small talk, or is "
        "not Japanese. When unsure, choose none.\n"
        'Answer with JSON only: {"intent": "<option name>"}'
    )
    started = time.perf_counter()
    try:
        completion = llm.chat(
            code,
            [{"role": "user", "content": prompt}],
            temperature=0.0,
            json_output=True,
            max_tokens=30,
        )
    except DialogueUnavailable:
        return None, round((time.perf_counter() - started) * 1000)
    try:
        intent = json.loads(completion.text).get("intent")
    except (ValueError, AttributeError):
        intent = None
    return (intent if intent in options else None), completion.latency_ms


def advance(script: dict, state_name: str, text: str, *, use_model: bool | None = None) -> Step:
    """Work out the partner's response to ``text`` in ``state_name``.

    ``use_model`` defaults to the ROLEPLAY_MODEL_FALLBACK setting. It is off by
    default: on 6 Nov 2026 the 1.5B model misread 3 of 8 off-pattern inputs
    (e.g. 好きな食べ物は何ですか → "ask for the toilet"), and a wrong state jump
    confuses a beginner more than a redirect line does (L-15).
    """
    if use_model is None:
        use_model = settings.ROLEPLAY_MODEL_FALLBACK
    state = script["states"][state_name]
    norm = normalise(text)
    level = script.get("level", "N5")
    intent, matched_by, classify_ms = match_pattern(state, text, level), MATCH_PATTERN, 0
    if intent is None and any(normalise(p) in norm for p in REPEAT_PATTERNS):
        return Step(
            state_name, state_name, None, MATCH_REPEAT, state["line"], state.get("hint", ""),
            False, 0,
        )  # fmt: skip
    # Text with no Japanese at all is never sent to the model (it guesses wildly).
    if intent is None and use_model and JAPANESE.search(text):
        intent, classify_ms = classify_with_model(state, text, languages.language_of_level(level))
        matched_by = MATCH_LLM
    if intent is None:
        return Step(
            state_name, state_name, None, MATCH_NONE, state["redirect"], state.get("hint", ""),
            False, classify_ms,
        )  # fmt: skip

    session = build_machine(script, state_name)
    try:
        session.trigger(intent)
    except MachineError as exc:  # cannot happen for a validated script
        raise ScriptError(str(exc)) from exc
    new_state = script["states"][session.state]
    chosen = next(i for i in state["intents"] if i["name"] == intent)
    line = chosen.get("reply") or new_state["line"]
    return Step(
        state_before=state_name,
        state_after=session.state,
        intent=intent,
        matched_by=matched_by,
        line=line,
        hint=new_state.get("hint", ""),
        completed=bool(new_state.get("final")),
        classify_ms=classify_ms,
    )


def suggestions(state: dict) -> list[str]:
    """Up to three phrases a beginner could say in this state.

    The first intent's examples come first; when it has fewer than two, the first
    example of each other intent tops the list up, so the learner sees real choices
    (coffee, tea, juice). A script's ``examples_meaning`` lines up with this list.
    """
    intents = state.get("intents") or []
    if not intents:
        return []
    picked = list(intents[0].get("examples", [])[:3])
    if len(picked) < 2:
        for intent in intents[1:]:
            examples = intent.get("examples") or []
            if examples and examples[0] not in picked:
                picked.append(examples[0])
            if len(picked) == 3:
                break
    return picked


def main_path(script: dict) -> list[str]:
    """The non-final states met by always taking the first intent that moves on."""
    states = script["states"]
    path, name = [], script["start"]
    while not states[name].get("final"):
        path.append(name)
        nexts = [i["next"] for i in states[name]["intents"] if i["next"] not in path]
        if not nexts:  # cannot happen for a validated script
            break
        name = nexts[0]
    return path


def step_numbers(script: dict) -> tuple[dict[str, int], int]:
    """1-based step of every state along the main path, and the number of steps.

    A side state (e.g. "which cake?") takes the step after the state that leads to
    it; a final state counts as the last step.
    """
    states = script["states"]
    path = main_path(script)
    total = len(path)
    steps = {name: index for index, name in enumerate(path, start=1)}
    changed = True
    while changed:
        changed = False
        for name, state in states.items():
            if name not in steps:
                continue
            for intent in state.get("intents", []):
                nxt = intent["next"]
                if nxt not in steps:
                    final = states[nxt].get("final")
                    steps[nxt] = total if final else min(total, steps[name] + 1)
                    changed = True
    return steps, total


def guide(script: dict, state_name: str) -> dict:
    """The beginner's guide for a state (FR-RP-01): what to do, what was said, what to say."""
    state = script["states"][state_name]
    steps, total = step_numbers(script)
    meanings = state.get("examples_meaning") or []
    return {
        "line_meaning": state.get("line_meaning", ""),
        "goal": state.get("goal", ""),
        "step": steps.get(state_name, 1),
        "steps": total,
        "examples": [
            {"text": text, "meaning": meanings[i] if i < len(meanings) else ""}
            for i, text in enumerate(suggestions(state))
        ],
    }


def guides(script: dict) -> dict[str, dict]:
    """Every state's guide, with its line and redirect so a client can match either."""
    return {
        name: {
            **guide(script, name),
            "line": state["line"],
            "redirect": state.get("redirect", ""),
            "redirect_meaning": state.get("redirect_meaning", ""),
        }
        for name, state in script["states"].items()
    }


def opening_entry(script: dict) -> dict:
    start = script["states"][script["start"]]
    return {
        "role": "assistant",
        "text": start["line"],
        "model": "script",
        "latency_ms": 0,
        "filter": "authored",
        "rejected": [],
        "state": script["start"],
        "hint": start.get("hint", ""),
        **guide(script, script["start"]),
        # Later partner lines carry only their state: the app looks its guide up here.
        "guides": guides(script),
        "created_at": timezone.now().isoformat(),
    }

"""Guided café roleplay for beginners (FR-RP-01): every step says what to do, what the
barista said and what the learner could say, with meanings."""

import json
import uuid
from pathlib import Path

import pytest
from django.core.management import call_command

from dialogue import roleplay
from dialogue.models import Scenario

BACKEND = Path(__file__).resolve().parent.parent
CAFE_FILES = [
    BACKEND / "dialogue" / "data" / "scenarios" / "cafe-order.json",
    *(
        BACKEND / "content" / code / "scenarios" / f"{code}-cafe-order.json"
        for code in ("ko", "zh", "en")
    ),
]
CAFES = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in CAFE_FILES}


@pytest.mark.parametrize("slug", sorted(CAFES))
def test_FR_RP_01_every_cafe_state_has_a_guide(slug):
    script = CAFES[slug]
    roleplay.validate_script(script)
    for name, state in script["states"].items():
        assert state.get("line_meaning", "").strip(), f"{slug}:{name} line_meaning"
        assert state.get("goal", "").strip(), f"{slug}:{name} goal"
        if state.get("final"):
            continue
        examples = roleplay.suggestions(state)
        assert 2 <= len(examples) <= 3, f"{slug}:{name} examples"
        meanings = state.get("examples_meaning") or []
        assert len(meanings) == len(examples), f"{slug}:{name} examples_meaning"
        assert all(m.strip() for m in meanings), f"{slug}:{name} empty meaning"
        assert state.get("redirect_meaning", "").strip(), f"{slug}:{name} redirect_meaning"
        # Every suggested phrase is one the script understands.
        for text in examples:
            step = roleplay.advance(script, name, text, use_model=False)
            assert step.intent is not None, f"{slug}:{name} {text}"


@pytest.mark.parametrize("slug", sorted(CAFES))
def test_FR_RP_01_cafe_guide_counts_steps_along_the_main_path(slug):
    script = CAFES[slug]
    steps, total = roleplay.step_numbers(script)
    assert set(steps) == set(script["states"])
    path = roleplay.main_path(script)
    assert [steps[name] for name in path] == list(range(1, total + 1))
    assert all(1 <= n <= total for n in steps.values())
    start = roleplay.guide(script, script["start"])
    assert start["step"] == 1 and start["steps"] == total
    assert [e["text"] for e in start["examples"]] == roleplay.suggestions(
        script["states"][script["start"]]
    )
    assert all(e["meaning"] for e in start["examples"])


def test_FR_RP_01_japanese_cafe_steps():
    steps, total = roleplay.step_numbers(CAFES["cafe-order"])
    assert total == 6
    assert steps["greet"] == 1 and steps["pay"] == 6
    assert steps["which_cake"] == 5  # the side question after "cake?" (step 4)


@pytest.mark.django_db
def test_FR_RP_01_started_cafe_conversation_carries_the_guide(client_for):
    call_command("seed_scenarios")
    scenario = Scenario.objects.get(slug="cafe-order")
    started = client_for(uuid.uuid4()).post(f"/api/scenarios/{scenario.pk}/start/", format="json")
    assert started.status_code == 201
    opening = started.data["transcript"][0]
    assert opening["line_meaning"] == "Welcome! How many people are in your group?"
    assert opening["goal"] == "Say how many people you are"
    assert (opening["step"], opening["steps"]) == (1, 6)
    assert opening["examples"][0] == {
        "text": "一人です。",
        "meaning": "I'm on my own (one person).",
    }
    assert set(opening["guides"]) == set(scenario.script["states"])
    pay = opening["guides"]["pay"]
    assert pay["line"] == scenario.script["states"]["pay"]["line"]
    assert pay["step"] == 6 and pay["goal"] and pay["redirect_meaning"]
    assert [e["text"] for e in pay["examples"]] == ["カードでお願いします。", "現金で。"]


@pytest.mark.django_db
def test_FR_RP_01_every_barista_turn_carries_its_guide(client_for, fake_llm):
    """14 Dec: later lines carry the guide themselves, not only the opening line."""
    call_command("seed_scenarios")
    client = client_for(uuid.uuid4())
    scenario = Scenario.objects.get(slug="cafe-order")
    cid = client.post(f"/api/scenarios/{scenario.pk}/start/", {}, format="json").data["id"]
    fake_llm.replies = ['{"errors": []}']
    response = client.post(
        f"/api/conversations/{cid}/messages/", {"text": "一人です。"}, format="json"
    )
    partner = response.data["messages"][1]
    assert partner["goal"] and partner["step"] >= 2 and partner["examples"]

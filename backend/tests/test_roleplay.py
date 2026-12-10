"""Roleplay scenarios as finite-state machines (FR-RP-01, FR-RP-02)."""

import copy
import json
import uuid
from pathlib import Path

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from dialogue import roleplay
from dialogue.models import Conversation, Scenario
from learning.models import Card

SCRIPTS_DIR = Path(roleplay.__file__).resolve().parent / "data" / "scenarios"
SCRIPTS = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in SCRIPTS_DIR.glob("*.json")}
TRANSITIONS = [
    (slug, state_name, intent)
    for slug, script in SCRIPTS.items()
    for state_name, state in script["states"].items()
    for intent in state.get("intents", [])
]


def test_FR_RP_01_every_course_has_a_published_branching_scenario():
    """v0.31: one listed branching roleplay per course (the café, reached in the 3D street);
    the hidden directions script stays as a second script the engine is tested on."""
    from pathlib import Path

    content = Path(__file__).resolve().parent.parent / "content"
    published = [s for s in SCRIPTS.values() if s.get("published", True)]
    assert [s["slug"] for s in published] == ["cafe-order"]
    for code in ("en", "ko", "zh"):
        assert list((content / code / "scenarios").glob("*.json")), code
    for script in SCRIPTS.values():
        roleplay.validate_script(script)
        # Branching: some state offers more than one destination.
        assert any(
            len({i["next"] for i in s.get("intents", [])}) > 1 for s in script["states"].values()
        )


@pytest.mark.parametrize(
    "slug, state_name, intent",
    TRANSITIONS,
    ids=[f"{s}:{st}:{i['name']}" for s, st, i in TRANSITIONS],
)
def test_FR_RP_01_every_transition(slug, state_name, intent):
    """Each authored example is recognised and moves to the authored next state."""
    script = SCRIPTS[slug]
    for example in intent["examples"]:
        step = roleplay.advance(script, state_name, example, use_model=False)
        assert step.intent == intent["name"], example
        assert step.matched_by == roleplay.MATCH_PATTERN
        assert step.state_after == intent["next"]
        expected_line = intent.get("reply") or script["states"][intent["next"]]["line"]
        assert step.line == expected_line
        assert step.completed == bool(script["states"][intent["next"]].get("final"))


def test_FR_RP_01_machine_has_only_authored_transitions():
    script = SCRIPTS["cafe-order"]
    session = roleplay.build_machine(script, "greet")
    assert not hasattr(session, "to_done")  # no shortcut to any state
    with pytest.raises(roleplay.MachineError):
        session.trigger("card")  # an intent of another state


def test_FR_RP_01_off_script_input_is_redirected(fake_llm):
    script = SCRIPTS["cafe-order"]
    fake_llm.json_reply = '{"intent": "none"}'
    step = roleplay.advance(script, "order_drink", "今日はいい天気ですね。", use_model=True)
    assert step.state_after == "order_drink"
    assert step.matched_by == roleplay.MATCH_NONE
    assert step.line == script["states"]["order_drink"]["redirect"]


def test_FR_RP_01_model_can_only_choose_an_allowed_intent(fake_llm):
    script = SCRIPTS["cafe-order"]
    fake_llm.json_reply = '{"intent": "order_coffee"}'
    step = roleplay.advance(script, "order_drink", "ラテがほしいです。", use_model=True)
    assert (step.intent, step.matched_by, step.state_after) == (
        "order_coffee",
        roleplay.MATCH_LLM,
        "coffee_type",
    )

    # An intent from another state, or junk, is treated as off-script.
    for reply in ('{"intent": "cash"}', '{"intent": "to_done"}', "not json", "[]"):
        fake_llm.json_reply = reply
        step = roleplay.advance(script, "order_drink", "ラテがほしいです。", use_model=True)
        assert step.state_after == "order_drink" and step.matched_by == roleplay.MATCH_NONE


def test_FR_RP_01_repeat_request_keeps_state():
    script = SCRIPTS["asking-directions"]
    step = roleplay.advance(
        script, "station", "すみません、もう一度お願いします。", use_model=False
    )
    assert step.state_after == "station"
    assert step.matched_by == roleplay.MATCH_REPEAT
    assert step.line == script["states"]["station"]["line"]


@pytest.mark.parametrize(
    "breakage, message",
    [
        (lambda s: s.update(start="nowhere"), "start state"),
        (lambda s: s["states"]["greet"]["intents"][0].update(next="nowhere"), "unknown"),
        (lambda s: s["states"]["greet"].pop("redirect"), "redirect"),
        (lambda s: s["states"]["done"].pop("final"), "final"),
        (lambda s: s["states"]["pay"].update(intents=[]), "no intents"),
        (
            lambda s: s["states"].update(
                orphan={"line": "x", "redirect": "x", "intents": [s["states"]["pay"]["intents"][0]]}
            ),
            "unreachable",
        ),
    ],
)
def test_FR_RP_01_invalid_scripts_are_rejected(breakage, message):
    script = copy.deepcopy(SCRIPTS["cafe-order"])
    breakage(script)
    with pytest.raises(roleplay.ScriptError, match=message):
        roleplay.validate_script(script)


# --- Through the API ---------------------------------------------------------------


@pytest.fixture
def scenarios(db):
    call_command("seed_scenarios")
    return {s.slug: s for s in Scenario.objects.all()}


@pytest.fixture
def directions(scenarios):
    """The unpublished directions script, published again so its state machine stays tested."""
    scenario = scenarios["asking-directions"]
    scenario.published = True
    scenario.save(update_fields=["published"])
    return scenario


def play(client, scenario, lines):
    started = client.post(f"/api/scenarios/{scenario.pk}/start/", format="json")
    assert started.status_code == 201
    cid = started.data["id"]
    responses = [
        client.post(f"/api/conversations/{cid}/messages/", {"text": t}, format="json")
        for t in lines
    ]
    return cid, started, responses


CAFE_PATHS = [
    ["一人です。", "コーヒーをください。", "アイスで。", "いいえ、けっこうです。",
     "はい。", "カードで。"],
    ["二人です。", "紅茶をお願いします。", "はい、お願いします。", "チーズケーキにします。",
     "お水をください。", "以上です。", "現金でお願いします。"],
]  # fmt: skip


@pytest.mark.django_db
@pytest.mark.parametrize("lines", CAFE_PATHS)
def test_FR_RP_01_cafe_scenario_completes_end_to_end(client_for, scenarios, lines):
    cid, started, responses = play(client_for(uuid.uuid4()), scenarios["cafe-order"], lines)
    assert started.data["transcript"][0]["text"] == "いらっしゃいませ。何名様ですか。"
    assert all(r.status_code == 201 for r in responses)
    last = responses[-1].data["messages"][1]
    assert last["completed"] is True and last["state"] == "done"
    conversation = Conversation.objects.get(pk=cid)
    assert conversation.completed_at is not None
    assert conversation.scenario_version == scenarios["cafe-order"].version


@pytest.mark.django_db
def test_FR_RP_01_directions_scenario_completes(client_for, directions):
    _, _, responses = play(
        client_for(uuid.uuid4()),
        directions,
        ["すみません、駅はどこですか。", "遠いですか。", "ありがとうございます。"],
    )
    assert [r.data["messages"][1]["state"] for r in responses] == [
        "station",
        "station_distance",
        "done",
    ]


@pytest.mark.django_db
def test_FR_RP_01_finished_roleplay_rejects_more_messages(client_for, directions):
    client = client_for(uuid.uuid4())
    cid, _, _ = play(client, directions, ["トイレはどこですか。", "ありがとう。"])
    more = client.post(f"/api/conversations/{cid}/messages/", {"text": "はい"}, format="json")
    assert more.status_code == 400


@pytest.mark.django_db
def test_FR_RP_02_completion_adds_vocabulary_once(client_for, directions):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    lines = ["郵便局はどこですか。", "ありがとうございます。"]
    _, _, first = play(client, directions, lines)
    vocab = SCRIPTS["asking-directions"]["vocabulary"]
    assert first[-1].data["messages"][1]["vocabulary_added"] == [w["expression"] for w in vocab]
    assert Card.objects.filter(user_id=user_id).count() == len(vocab)

    _, _, second = play(client, directions, lines)
    assert second[-1].data["messages"][1]["vocabulary_added"] == []
    assert Card.objects.filter(user_id=user_id).count() == len(vocab)


@pytest.mark.django_db
def test_NFR_SEC_01_other_learners_roleplay_is_not_found(client_for, scenarios):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    cid, _, _ = play(alice, scenarios["cafe-order"], ["一人です。"])
    response = bob.post(f"/api/conversations/{cid}/messages/", {"text": "コーヒー"}, format="json")
    assert response.status_code == 404
    assert Conversation.objects.get(pk=cid).state == "order_drink"


@pytest.mark.django_db
def test_FR_RP_01_scenario_list(client_for, scenarios):
    listed = client_for(uuid.uuid4()).get("/api/scenarios/").data
    published = {slug for slug, script in SCRIPTS.items() if script.get("published", True)}
    assert {s["slug"] for s in listed} == published == {"cafe-order"}
    assert all(s["description"] for s in listed)


@pytest.mark.django_db
def test_FR_RP_01_unpublished_scenario_is_hidden_and_cannot_start(client_for, scenarios):
    hidden = scenarios["asking-directions"]
    assert hidden.published is False and scenarios["cafe-order"].published is True
    client = client_for(uuid.uuid4())
    assert hidden.slug not in {s["slug"] for s in client.get("/api/scenarios/").data}
    assert client.post(f"/api/scenarios/{hidden.pk}/start/").status_code == 404


@pytest.mark.django_db
def test_FR_RP_01_past_conversation_of_unpublished_scenario_still_opens(client_for, directions):
    client = client_for(uuid.uuid4())
    cid, _, _ = play(client, directions, ["駅はどこですか。"])
    directions.published = False
    directions.save(update_fields=["published"])
    opened = client.get(f"/api/conversations/{cid}/")
    assert opened.status_code == 200 and opened.data["scenario"]["slug"] == "asking-directions"
    assert Scenario.objects.filter(slug="asking-directions").exists()  # the row is kept


@pytest.mark.django_db
def test_FR_RP_01_reseeding_keeps_the_scenario_hidden_without_a_version_bump(scenarios):
    call_command("seed_scenarios")
    hidden = Scenario.objects.get(slug="asking-directions")
    assert hidden.published is False and hidden.version == 1
    assert "published" not in hidden.script


@pytest.mark.django_db
def test_FR_RP_01_seed_refuses_changed_script_without_new_version(scenarios):
    scenario = scenarios["cafe-order"]
    scenario.script = {**scenario.script, "description": "edited in the database"}
    scenario.save()
    with pytest.raises(CommandError, match="raise the version"):
        call_command("seed_scenarios")


def test_FR_RP_01_short_kana_pattern_must_be_a_whole_word():
    """は+いい contains はい, but 甘いものはいいです is not a "yes"."""
    script = SCRIPTS["cafe-order"]
    step = roleplay.advance(script, "ask_cake", "甘いものはいいです。", use_model=False)
    assert step.intent is None and step.state_after == "ask_cake"
    assert roleplay.advance(script, "ask_cake", "はい。", use_model=False).intent == "accept"


@pytest.mark.parametrize("text", ["四人です。", "よにんです。", "4人です", "5名です。", "よん"])
def test_FR_RP_01_cafe_accepts_any_common_party_size(text):
    """Phone test 10 Nov: よん / larger groups were not recognised at the greeting."""
    step = roleplay.advance(SCRIPTS["cafe-order"], "greet", text, use_model=False)
    assert step.intent == "say_count" and step.state_after == "order_drink"


def test_FR_RP_01_cafe_redirect_shows_an_example():
    step = roleplay.advance(SCRIPTS["cafe-order"], "greet", "さにんです", use_model=False)
    assert step.state_after == "greet" and "例" in step.line


def test_FR_RP_01_non_japanese_input_is_not_sent_to_the_model(fake_llm):
    script = SCRIPTS["asking-directions"]
    step = roleplay.advance(script, "station", "I want to go to Tokyo", use_model=True)
    assert step.matched_by == roleplay.MATCH_NONE and step.state_after == "station"
    assert fake_llm.calls == []


def test_FR_RP_01_model_fallback_is_off_by_default(fake_llm):
    script = SCRIPTS["cafe-order"]
    fake_llm.json_reply = '{"intent": "order_coffee"}'
    step = roleplay.advance(script, "order_drink", "ラテがほしいです。")
    assert step.matched_by == roleplay.MATCH_NONE and fake_llm.calls == []


@pytest.mark.django_db
def test_FR_RP_01_no_message_is_added_after_completion_even_if_racing(client_for, directions):
    """Review fix F5: completion is re-checked under the row lock."""
    from dialogue.conversation import ConversationFinished, append

    client = client_for(uuid.uuid4())
    cid, _, _ = play(client, directions, ["トイレはどこですか。", "ありがとう。"])
    before = len(Conversation.objects.get(pk=cid).transcript)
    with pytest.raises(ConversationFinished):
        append(cid, [{"role": "user", "text": "late"}])
    assert len(Conversation.objects.get(pk=cid).transcript) == before

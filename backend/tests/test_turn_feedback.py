"""Feedback on each conversation turn, and retries that do not duplicate a turn.

FR-CHAT-01 (no duplicate turns), FR-CHAT-02 (which checks ran), FR-CHAT-07 (out-of-level words
marked), FR-CHAT-09 (more natural wording, the learner's own words), FR-FSRS-06 (mistake cards
tagged so the learner can find and review them).
"""

import uuid

import pytest

from core import languages
from dialogue import grammar, level
from dialogue.conversation import find_turn, turn_index
from dialogue.llm import DialogueUnavailable
from dialogue.models import Conversation
from learning.mistakes import TAG
from learning.models import Card

pytestmark = pytest.mark.django_db

JA = languages.get("ja")


def start_chat(client) -> int:
    return client.post("/api/conversations/", {}, format="json").data["id"]


def send(client, cid, text, turn_id=""):
    body = {"text": text, **({"turn_id": turn_id} if turn_id else {})}
    return client.post(f"/api/conversations/{cid}/messages/", body, format="json")


# --- FR-CHAT-02: the app is told whether the AI check ran -----------------------------------
def test_FR_CHAT_02_checked_by_rules_and_ai_when_the_model_answers(fake_llm):
    fake_llm.json_reply = '{"errors": []}'
    assert grammar.check("私は学生です。", pack=JA).checked_by == "rules+ai"


def test_FR_CHAT_02_rules_only_when_llm_fails(monkeypatch):
    def down(*args, **kwargs):
        raise DialogueUnavailable("rate limited")

    monkeypatch.setattr(grammar.llm, "chat", down)
    feedback = grammar.check("日本語は難しいでした。", pack=JA)
    assert feedback.checked_by == "rules"
    assert [f["rule"] for f in feedback.findings] == ["IADJ_PAST"]  # rules still ran


def test_FR_CHAT_02_learner_message_stores_checked_by(client_for):
    client = client_for(uuid.uuid4())
    learner = send(client, start_chat(client), "週末に映画を見ました。").data["messages"][0]
    assert learner["checked_by"] == "rules+ai"


# --- FR-CHAT-09: a more natural wording from the same model call ------------------------------
@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ('{"errors": [], "natural": "週末、映画を見ました。"}', "週末、映画を見ました。"),
        ('{"errors": [], "natural": ""}', ""),
        ('{"errors": [], "natural": "週末に映画を見ました"}', ""),  # same apart from punctuation
        ('{"errors": []}', ""),
        ('{"errors": [], "natural": 3}', ""),
        ("not json", ""),
        ('{"errors": [], "natural": "' + "あ" * 200 + '"}', ""),  # far longer: not a rewording
    ],
)
def test_FR_CHAT_09_natural_wording_validated(raw, expected):
    assert grammar.parse_natural("週末に映画を見ました。", raw) == expected


def test_FR_CHAT_09_natural_wording_needs_no_extra_model_call(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = [
        '{"errors": [], "natural": "週末、映画を見ました。"}',
        "いいですね。",
    ]
    learner = send(client, cid, "週末に映画を見ました。").data["messages"][0]
    assert learner["natural"] == "週末、映画を見ました。"
    assert len(fake_llm.calls) == 2  # one grammar call (with the wording) + one reply
    assert '"natural"' in fake_llm.calls[0]["messages"][0]["content"]


def test_FR_CHAT_09_natural_wording_above_the_level_is_dropped(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    fake_llm.replies = ['{"errors": [], "natural": "週末に映画を鑑賞しました。"}', "いいですね。"]
    learner = send(client, cid, "週末に映画を見ました。").data["messages"][0]
    assert "natural" not in learner  # 鑑賞 is far above N5


def test_FR_CHAT_09_learner_words_listed_with_level():
    words = level.learner_words("週末に映画を見ました。", "N5", JA)
    surfaces = {w["surface"]: w for w in words}
    assert "映画" in surfaces and surfaces["映画"]["level"] == "N5"
    assert not surfaces["映画"].get("stretch")


def test_FR_CHAT_09_stretch_words_come_first():
    words = level.learner_words("映画の説明を読みました。", "N5", JA)
    assert words[0].get("stretch") is True
    assert words[0]["surface"] != "映画"


# --- FR-CHAT-01: a retry after a timeout is not saved twice ---------------------------------
def test_FR_CHAT_01_same_turn_id_not_duplicated(client_for, fake_llm):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    turn_id = str(uuid.uuid4())
    first = send(client, cid, "こんにちは。", turn_id)
    calls = len(fake_llm.calls)
    again = send(client, cid, "こんにちは。", turn_id)
    assert first.status_code == again.status_code == 201
    assert again.data["messages"] == first.data["messages"]
    assert again.data["first_new_index"] == 0
    assert len(fake_llm.calls) == calls  # no model call for the retry
    assert len(Conversation.objects.get(pk=cid).transcript) == 2


def test_FR_CHAT_01_different_turn_ids_are_separate_turns(client_for):
    client = client_for(uuid.uuid4())
    cid = start_chat(client)
    send(client, cid, "こんにちは。", str(uuid.uuid4()))
    second = send(client, cid, "こんにちは。", str(uuid.uuid4()))
    assert second.data["first_new_index"] == 2
    assert len(Conversation.objects.get(pk=cid).transcript) == 4


def test_FR_CHAT_01_find_turn_returns_the_learner_message_and_its_reply():
    transcript = [
        {"role": "user", "text": "a", "turn_id": "x"},
        {"role": "assistant", "text": "b"},
        {"role": "user", "text": "c", "turn_id": "y"},
        {"role": "assistant", "text": "d"},
    ]
    saved = find_turn(transcript, "y")
    assert [m["text"] for m in saved] == ["c", "d"]
    assert turn_index(transcript, saved) == 2
    assert find_turn(transcript, "") is None and find_turn(transcript, "z") is None


def test_FR_CHAT_01_turn_id_of_another_learner_is_not_reachable(client_for):
    alice, bob = client_for(uuid.uuid4()), client_for(uuid.uuid4())
    cid = start_chat(alice)
    turn_id = str(uuid.uuid4())
    send(alice, cid, "こんにちは。", turn_id)
    assert send(bob, cid, "こんにちは。", turn_id).status_code == 404


# --- FR-FSRS-06: mistake cards are counted in the chat and tagged ----------------------------
def test_FR_FSRS_06_mistake_card_counted_and_tagged(client_for):
    user_id = uuid.uuid4()
    client = client_for(user_id)
    learner = send(client, start_chat(client), "日本語は難しいでした。").data["messages"][0]
    assert learner["mistake_cards"] == 1
    card = Card.objects.get(user_id=user_id, item__kind="grammar")
    assert TAG in card.tags
    listed = client.get("/api/cards/", {"tag": TAG}).data
    assert listed["count"] >= 1


# --- FR-CHAT-07: out-of-level words still in the text are marked ----------------------------
def test_FR_CHAT_07_reported_words_annotated():
    from dialogue.conversation import partner_entry
    from dialogue.replies import Reply

    en = languages.get("en")
    result = level.check("We discussed the economy.", "A1", en)
    assert result.mode == "report" and not result.ok
    reply = Reply(
        "We discussed the economy.", 1, "fake", "ok", (), "A1", level.LEVEL_REPORTED,
        result.out_of_level, 0,
    )  # fmt: skip
    tokens = partner_entry(reply, en)["tokens"]
    marked = [t for t in tokens if t.get("level")]
    assert marked, tokens
    assert all(t["level"] != "A1" for t in marked)


def test_FR_CHAT_02_ai_spelling_variant_is_not_a_grammar_error(fake_llm):
    fake_llm.json_reply = (
        '{"errors": [{"span": "きのう", "fix": "昨日", "explain": "x"}], "natural": ""}'
    )
    feedback = grammar.check("きのう、映画を見ました。", pack=JA)
    assert feedback.findings == []


def test_FR_CHAT_07_fallback_lines_alternate_between_turns():
    from dialogue.level import fallback_line

    first = fallback_line("N5", JA, turn=len(["u"]) // 2)
    second = fallback_line("N5", JA, turn=len(["u", "a", "u"]) // 2)
    assert first != second

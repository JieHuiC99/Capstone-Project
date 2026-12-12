"""Grammar feedback rules and LLM-output validation (FR-CHAT-02, ADR-004).

Each rule has positive examples (the error is flagged with the right fix)
and negative examples (correct sentences that look similar are not flagged).
"""

import pytest

from dialogue import grammar

POSITIVE = [
    ("COPULA_DOUBLE", "私は学生だです。", "だです", "です"),
    ("MOTION_WO", "毎日学校を行きます。", "を行", "に行"),
    ("MOTION_WO", "うちをかえります。", "をかえり", "にかえり"),
    ("IADJ_PAST", "日本語は難しいでした。", "難しいでした", "難しかったです"),
    ("IADJ_PAST", "テストはいいでした。", "いいでした", "よかったです"),
    ("NAADJ_I", "この部屋は静かいです。", "静かい", "静か"),
    ("NAADJ_I", "あの人は有名いです。", "有名い", "有名"),
    ("FUTURE_PAST", "明日、友達と映画を見ました。", "ました", "ます"),
    ("VERB_DESU", "私の趣味は本を読むです。", "読むです", "読むことです"),
    ("SUMU_DE", "東京で住んでいます。", "で住", "に住"),
    ("IADJ_NA", "大きいな犬がいます。", "大きいな", "大きい"),
    # 12 Nov: errors seen in the 10 Nov phone test.
    ("GREETING_WA", "こんばんわ!", "こんばんわ", "こんばんは"),
    ("GREETING_WA", "こんにちわ、元気ですか。", "こんにちわ", "こんにちは"),
    ("WO_PARTICLE", "毎日本お読みます。", "お", "を"),
    ("WO_PARTICLE", "コーヒーお飲みます。", "お", "を"),
    ("IADJ_NEG_PAST", "ラーメンはおいしくないでした。", "くないでした", "くなかったです"),
    ("TTE_COLLOQUIAL", "日本語てほんとに難しいです。", "て", "って"),
]

NEGATIVE = [
    "私は学生です。",
    "毎日学校に行きます。",
    "道を行きます。",  # path を is correct with motion verbs
    "会議を行います。",  # 行う (conduct), not 行く
    "宿題を来週出します。",  # 来週 is a time word, not 来る
    "シャツをきます。",  # 着る (wear)
    "日本語は難しかったです。",
    "部屋はきれいでした。",  # きれい is a na-adjective
    "この部屋は静かです。",
    "元気いっぱいです。",
    "明日、友達と映画を見ます。",
    "昨日、映画を見ました。",
    "私の趣味は本を読むことです。",
    "行くのです。",
    "東京に住んでいます。",
    "大きな犬がいます。",  # 大きな is a separate pre-noun word
    "大きい犬がいます。",
    "寒くないです。",
    "食べたいです。",
    "こんにちは。",
    "こんばんは、元気ですか。",
    "おはようございます。",
    "お茶を飲みます。",
    "私はお茶を飲みます。",
    "今日お話しします。",  # honorific お before 話, not a particle
    "ちょっとまって。",
    "来てください。",  # verb te-form
    "見てください。",
    "おいしくなかったです。",
]


@pytest.mark.parametrize("rule, text, span, fix", POSITIVE)
def test_FR_CHAT_02_rule_flags_error(rule, text, span, fix):
    findings = [f for f in grammar.rule_findings(text) if f["rule"] == rule]
    assert len(findings) == 1, grammar.rule_findings(text)
    finding = findings[0]
    assert finding["span"] == span
    assert finding["fix"] == fix
    assert finding["source"] == "rule"
    assert text[finding["start"] : finding["end"]] == span


@pytest.mark.parametrize("text", NEGATIVE)
def test_FR_CHAT_02_rule_no_false_alarm(text):
    assert grammar.rule_findings(text) == []


def test_FR_CHAT_02_polite_plain_mix_is_a_hint_only():
    findings = grammar.rule_findings("元気です。昨日映画を見た。")
    assert [(f["rule"], f["severity"]) for f in findings] == [("POLITE_MIX", "hint")]
    assert grammar.rule_findings("元気です。昨日映画を見ました。") == []
    assert grammar.rule_findings("元気だ。昨日映画を見た。") == []


@pytest.mark.parametrize(
    "raw, expected",
    [
        ('{"errors": [{"span": "本が", "fix": "本を", "explain": "Object takes を."}]}', 1),
        ('{"errors": [{"span": "not in text", "fix": "x", "explain": ""}]}', 0),
        ('{"errors": [{"span": "本が", "fix": "本が", "explain": "same"}]}', 0),
        ('{"errors": [{"span": "本が"}]}', 0),
        ('{"errors": "none"}', 0),
        ("[]", 0),
        ("not json", 0),
        ('{"errors": []}', 0),
    ],
)
def test_FR_CHAT_02_llm_output_is_validated(raw, expected):
    findings = grammar.parse_llm_findings("昨日、本が読みました。", raw)
    assert len(findings) == expected
    for finding in findings:
        assert finding["source"] == "llm"


def test_FR_CHAT_02_llm_findings_overlapping_a_rule_are_dropped(fake_llm):
    text = "毎日学校を行きます。"
    fake_llm.json_reply = (
        '{"errors": [{"span": "学校を", "fix": "学校に", "explain": "destination"},'
        ' {"span": "毎日", "fix": "毎朝", "explain": "every morning"}]}'
    )
    feedback = grammar.check(text)
    assert [f["source"] for f in feedback.findings] == ["rule", "llm"]
    assert feedback.findings[1]["span"] == "毎日"


def test_FR_CHAT_02_rules_still_work_when_model_is_down(monkeypatch):
    from dialogue.llm import DialogueUnavailable

    class Down:
        def chat(self, *args, **kwargs):
            raise DialogueUnavailable("down")

    monkeypatch.setattr(grammar.llm, "get_client", lambda: Down())
    feedback = grammar.check("私は学生だです。")
    assert [f["rule"] for f in feedback.findings] == ["COPULA_DOUBLE"]


def test_FR_CHAT_09_fixes_and_the_natural_wording_carry_their_meaning():
    raw = (
        '{"errors": [{"span": "妹は、じゃない", "fix": "妹はいません", "explain": "Use いません.",'
        ' "meaning": "I have no younger sister"}], "natural": "妹はいません。",'
        ' "natural_meaning": "I don\'t have a younger sister."}'
    )
    findings = grammar.parse_llm_findings("妹は、じゃない。", raw)
    assert findings[0]["meaning"] == "I have no younger sister"
    assert grammar.parse_natural_meaning(raw) == "I don't have a younger sister."
    assert grammar.parse_natural_meaning("not json") == ""
    assert "Malay" in grammar.meaning_note("Malay")

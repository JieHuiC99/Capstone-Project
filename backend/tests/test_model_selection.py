"""The certificate-tuned model per language, with fallback to the base model (FR-CHAT-08)."""

import pytest

from core import languages
from dialogue import grammar, llm, roleplay
from dialogue.replies import generate_reply

JA = languages.get("ja")
ZH = languages.get("zh")
HISTORY = [{"role": "user", "content": "映画を見ました。"}]


@pytest.fixture
def tuned_installed(fake_llm, settings):
    settings.DIALOGUE_MODELS = {"ja": "lotl-jlpt"}
    fake_llm.models = {"lotl-jlpt"}
    return fake_llm


def test_FR_CHAT_08_base_model_answers_until_the_tuned_one_is_installed(fake_llm, settings):
    settings.DIALOGUE_MODELS = {"ja": "lotl-jlpt"}
    fake_llm.replies = ["いいですね。"]
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert fake_llm.calls[0]["model"] == settings.DIALOGUE_MODEL
    assert fake_llm.calls[0]["messages"][0]["content"] == "system"  # no level tag
    assert reply.model == f"fake:{settings.DIALOGUE_MODEL}"


def test_FR_CHAT_08_tuned_model_gets_the_level_tag_and_is_recorded(tuned_installed):
    tuned_installed.replies = ["いいですね。"]
    reply = generate_reply("system", HISTORY, JA, level="N4")
    call = tuned_installed.calls[0]
    assert call["model"] == "lotl-jlpt"
    assert call["messages"][0]["content"] == "system\n<level=N4>"
    assert reply.model == "fake:lotl-jlpt"


def test_FR_CHAT_08_retries_keep_the_tag_and_the_model(tuned_installed):
    tuned_installed.replies = ["会議の準備をしました。", "いいですね。"]
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert reply.level_check == "retried"
    assert [c["model"] for c in tuned_installed.calls] == ["lotl-jlpt", "lotl-jlpt"]
    retry = tuned_installed.calls[1]["messages"]
    assert retry[0]["content"].endswith("<level=N5>") and "会議" in retry[-1]["content"]


def test_FR_CHAT_08_grammar_check_and_roleplay_use_the_same_model(tuned_installed, settings):
    """Every caller for a language uses one model, so Ollama never loads two (ADR-018)."""
    grammar.check("私は学生です。", pack=JA)
    state = {"line": "何にしますか。", "intents": [{"name": "coffee", "examples": ["コーヒー"]}]}
    roleplay.classify_with_model(state, "コーヒーをください。", "ja")
    assert [c["model"] for c in tuned_installed.calls] == ["lotl-jlpt", "lotl-jlpt"]


def test_FR_CHAT_08_missing_tuned_model_falls_back_in_the_same_request(fake_llm, settings):
    settings.DIALOGUE_MODELS = {"ja": "lotl-jlpt"}
    fake_llm.missing = {"lotl-jlpt"}  # listed, but deleted before the request (404)
    fake_llm.replies = ["いいですね。"]
    reply = generate_reply("system", HISTORY, JA, level="N5")
    assert [c["model"] for c in fake_llm.calls] == ["lotl-jlpt", settings.DIALOGUE_MODEL]
    assert reply.text == "いいですね。" and reply.model == f"fake:{settings.DIALOGUE_MODEL}"


def test_FR_CHAT_08_languages_without_a_tuned_model_use_the_base(tuned_installed, settings):
    tuned_installed.replies = ["我喜欢喝茶。"]
    generate_reply("system", [{"role": "user", "content": "你好"}], ZH, level="H1")
    assert tuned_installed.calls[0]["model"] == settings.DIALOGUE_MODEL


def test_FR_CHAT_08_empty_setting_never_uses_a_tuned_model(tuned_installed, settings):
    settings.DIALOGUE_MODELS = {}
    assert llm.model_for("ja") == settings.DIALOGUE_MODEL


def test_FR_CHAT_08_newly_created_model_is_picked_up_after_the_cache_expires(fake_llm, settings):
    settings.DIALOGUE_MODELS = {"ja": "lotl-jlpt"}
    assert llm.model_for("ja") == settings.DIALOGUE_MODEL
    fake_llm.models = {"lotl-jlpt:latest"}  # `ollama create lotl-jlpt` names it :latest
    assert llm.model_for("ja") == settings.DIALOGUE_MODEL  # still cached
    settings.DIALOGUE_MODELS_TTL_S = 0
    assert llm.model_for("ja") == "lotl-jlpt"


def test_FR_CHAT_08_ollama_client_lists_installed_models(monkeypatch):
    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"models": [{"name": "qwen2.5:1.5b"}, {"name": "lotl-jlpt:latest"}]}

    monkeypatch.setattr(llm.requests, "get", lambda url, timeout: Response())
    names = llm.OllamaClient(url="http://h:1").installed()
    assert names == {"qwen2.5:1.5b", "lotl-jlpt:latest"}

    def down(url, timeout):
        raise llm.requests.ConnectionError("refused")

    monkeypatch.setattr(llm.requests, "get", down)
    assert llm.OllamaClient(url="http://h:1").installed() == frozenset()


def test_FR_CHAT_08_ollama_404_is_model_not_found(monkeypatch):
    class Response:
        status_code = 404

        def raise_for_status(self):
            raise AssertionError("not reached")

    monkeypatch.setattr(llm.requests, "post", lambda url, json, timeout: Response())
    with pytest.raises(llm.ModelNotFound):
        llm.OllamaClient(url="http://h:1").chat([], model="lotl-jlpt")

"""Client for the local dialogue model (ADR-003).

The model runs in Ollama on the same machine and is reached over HTTP on
localhost, so no machine-learning library is loaded into Django and learner
text never leaves the machine (NFR-PRIV-01). Which client is used is set by
``DIALOGUE_CLIENT``; the test settings select ``FakeClient`` so that tests
never need a running model.
"""

import time
from dataclasses import dataclass
from functools import cache

import requests
from django.conf import settings
from django.utils.module_loading import import_string


class DialogueUnavailable(Exception):
    """The dialogue model could not be reached or returned an error."""


@dataclass(frozen=True)
class Completion:
    text: str
    latency_ms: int
    model: str


class OllamaClient:
    """Chat completions from a local Ollama server (``/api/chat``)."""

    def __init__(self, url: str | None = None, model: str | None = None):
        self.url = (url or settings.OLLAMA_URL).rstrip("/")
        self.model = model or settings.DIALOGUE_MODEL

    def chat(
        self,
        messages: list[dict],
        *,
        max_tokens: int | None = None,
        temperature: float = 0.7,
        json_output: bool = False,
    ) -> Completion:
        payload = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            # Keep the model in memory between turns: cold starts take 7-75 s (ADR-003).
            "keep_alive": settings.DIALOGUE_KEEP_ALIVE,
            "options": {
                "num_predict": max_tokens or settings.DIALOGUE_MAX_TOKENS,
                "temperature": temperature,
                # One fixed context for every caller: a different num_ctx makes Ollama reload
                # the model. Prompts are at most ~240 tokens; 2048 saves ~60 MB over 4096.
                "num_ctx": settings.DIALOGUE_NUM_CTX,
            },
        }
        if json_output:
            payload["format"] = "json"
        start = time.perf_counter()
        try:
            response = requests.post(
                f"{self.url}/api/chat", json=payload, timeout=settings.DIALOGUE_TIMEOUT_S
            )
            response.raise_for_status()
            text = response.json()["message"]["content"].strip()
        except (requests.RequestException, KeyError, ValueError) as exc:
            raise DialogueUnavailable(str(exc)) from exc
        latency_ms = round((time.perf_counter() - start) * 1000)
        return Completion(text=text, latency_ms=latency_ms, model=f"ollama:{self.model}")


class FakeClient:
    """Deterministic stand-in used by the test settings.

    Replies with ``reply`` (or ``json_reply`` when JSON output is requested).
    Tests can replace these attributes, or ``replies`` for a sequence.
    """

    reply = "そうですか。いいですね。"
    json_reply = '{"errors": []}'

    def __init__(self):
        self.replies: list[str] = []
        self.calls: list[dict] = []

    def chat(self, messages, *, max_tokens=None, temperature=0.7, json_output=False):
        self.calls.append({"messages": messages, "json_output": json_output})
        if self.replies:
            text = self.replies.pop(0)
        else:
            text = self.json_reply if json_output else self.reply
        return Completion(text=text, latency_ms=1, model="fake")


@cache
def get_client():
    """The configured client, created once per process."""
    return import_string(settings.DIALOGUE_CLIENT)()

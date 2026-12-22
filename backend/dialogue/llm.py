"""Client for the local dialogue model (ADR-003) and the choice of model per language.

The hosted evaluator demo (ADR-023) selects ``GroqClient`` instead, so the same app runs on a
free server without a local model; the laptop setup is unchanged.

The model runs in Ollama on the same machine and is reached over HTTP on
localhost, so no machine-learning library is loaded into Django and learner
text never leaves the machine (NFR-PRIV-01). Which client is used is set by
``DIALOGUE_CLIENT``; the test settings select ``FakeClient`` so that tests
never need a running model.

Model per language (FR-CHAT-08, ADR-019): ``DIALOGUE_MODELS`` maps a language to its
certificate-tuned model (``ja`` → ``lotl-jlpt``). It is used only when Ollama has it
installed; otherwise every request goes to the base model ``DIALOGUE_MODEL``. All callers
for one language (chat, grammar check, roleplay classifier) use the same model, so Ollama
never holds the tuned and the base model at once (``OLLAMA_MAX_LOADED_MODELS=1``,
ADR-018). Every completion records the model that actually answered.
"""

import logging
import re
import threading
import time
from dataclasses import dataclass
from functools import cache

import requests
from django.conf import settings
from django.utils.module_loading import import_string

logger = logging.getLogger(__name__)


class DialogueUnavailable(Exception):
    """The dialogue model could not be reached or returned an error."""


class ModelNotFound(DialogueUnavailable):
    """Ollama is running but does not have the requested model."""


@dataclass(frozen=True)
class Completion:
    text: str
    latency_ms: int
    model: str


def _canonical(name: str) -> str:
    return name if ":" in name else f"{name}:latest"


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
        model: str | None = None,
    ) -> Completion:
        name = model or self.model
        payload = {
            "model": name,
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
            if getattr(response, "status_code", 200) == 404:
                raise ModelNotFound(f"model {name!r} not found")
            response.raise_for_status()
            text = response.json()["message"]["content"].strip()
        except (requests.RequestException, KeyError, ValueError) as exc:
            raise DialogueUnavailable(str(exc)) from exc
        latency_ms = round((time.perf_counter() - start) * 1000)
        return Completion(text=text, latency_ms=latency_ms, model=f"ollama:{name}")

    def installed(self) -> frozenset[str]:
        """Names of the models Ollama has (``/api/tags``); empty if it cannot be reached."""
        try:
            response = requests.get(f"{self.url}/api/tags", timeout=5)
            response.raise_for_status()
            return frozenset(_canonical(m["name"]) for m in response.json().get("models", []))
        except (requests.RequestException, KeyError, ValueError, TypeError):
            return frozenset()

    def label(self) -> str:
        return f"ollama:{settings.DIALOGUE_MODEL}"

    def ping(self) -> bool:
        """Is the Ollama server answering?"""
        try:
            return requests.get(f"{self.url}/api/tags", timeout=5).status_code == 200
        except requests.RequestException:
            return False


_THINKING = re.compile(r"<think>.*?</think>", re.DOTALL)


def key_problem(key: str) -> str:
    """Why an API key cannot be sent in a header, without revealing it ("" if it can)."""
    if any(c.isspace() for c in key):
        return "GROQ_API_KEY has a space or line break inside; paste it again as one line"
    if not key.isascii() or not key.isprintable():
        return "GROQ_API_KEY has a non-ASCII or hidden character; paste it again"
    if not key.startswith("gsk_"):
        return "GROQ_API_KEY does not start with gsk_; check that the whole key was pasted"
    return ""


class GroqClient:
    """Chat completions from Groq's OpenAI-compatible API, for the hosted demo only (ADR-023).

    The laptop setup (and everything evaluated) uses ``OllamaClient``; this client lets the
    same app run on a small free server with no local model. Normal replies use
    ``GROQ_CHAT_MODEL``; JSON calls (grammar check, roleplay intent) use the smaller
    ``GROQ_FAST_MODEL``, which spreads Groq's per-model rate limits. Rate-limit and server
    errors become ``DialogueUnavailable``, which every caller already handles. The API key is
    read from the environment and never logged or put in an error message.
    """

    def chat(
        self,
        messages: list[dict],
        *,
        max_tokens: int | None = None,
        temperature: float = 0.7,
        json_output: bool = False,
        model: str | None = None,  # an Ollama name from the callers; not used here
    ) -> Completion:
        if not settings.GROQ_API_KEY:
            raise DialogueUnavailable("GROQ_API_KEY is not set")
        name = settings.GROQ_FAST_MODEL if json_output else settings.GROQ_CHAT_MODEL
        if json_output:
            effort = settings.GROQ_FAST_REASONING_EFFORT
        else:
            effort = settings.GROQ_CHAT_REASONING_EFFORT
        budget = max_tokens or settings.DIALOGUE_MAX_TOKENS
        payload = {
            "model": name,
            "messages": messages,
            "max_tokens": budget,
            "temperature": temperature,
        }
        if effort:
            payload["reasoning_effort"] = effort
            if effort != "none":
                # Thinking tokens count against max_tokens; without room the answer is empty.
                payload["max_tokens"] = budget + settings.GROQ_REASONING_HEADROOM
        if json_output:
            payload["response_format"] = {"type": "json_object"}
        start = time.perf_counter()
        try:
            response = self._post(payload)
            if response.status_code == 429:
                # Groq's free tier limits requests per minute. A short wait (Retry-After) is
                # worth one retry; a long one is not, so the learner gets the "try again"
                # message instead of a reply that never comes.
                wait = _retry_after_s(response)
                if wait is None or wait > settings.GROQ_RETRY_MAX_WAIT_S:
                    raise DialogueUnavailable("the hosted model is busy (rate limit); try again")
                time.sleep(wait)
                response = self._post(payload)
                if response.status_code == 429:
                    raise DialogueUnavailable("the hosted model is busy (rate limit); try again")
            if json_output and _invalid_json_reply(response):
                # The model's own output was not valid JSON. It is random, so ask once more.
                response = self._post(payload)
            response.raise_for_status()
            content = response.json()["choices"][0]["message"]["content"] or ""
        except requests.HTTPError as exc:
            status = getattr(exc.response, "status_code", "?")
            if _invalid_json_reply(exc.response):
                logger.warning("Groq model %r returned invalid JSON twice.", name)
            elif status in (400, 404):
                # Most often a model Groq has retired: name it so the fix is obvious in the logs.
                logger.error("Groq rejected model %r (HTTP %s); check GROQ_*_MODEL.", name, status)
            raise DialogueUnavailable(f"hosted model error {status}") from None
        except (requests.RequestException, KeyError, IndexError, ValueError, TypeError) as exc:
            raise DialogueUnavailable(f"hosted model unavailable: {type(exc).__name__}") from None
        text = _THINKING.sub("", content).strip()
        latency_ms = round((time.perf_counter() - start) * 1000)
        return Completion(text=text, latency_ms=latency_ms, model=f"groq:{name}")

    def installed(self) -> frozenset[str]:
        """No certificate-tuned models on the hosted demo: every language uses the base path."""
        return frozenset()

    def label(self) -> str:
        return f"groq:{settings.GROQ_CHAT_MODEL}"

    def ping(self) -> bool:
        """Can the server reach Groq with its key? One cheap call that uses no chat quota.

        On failure ``ping_error`` says why ("no key", "HTTP 401", "timeout" ...), and the
        log adds Groq's own message. Neither ever contains the key.
        """
        self.ping_error = ""
        key = settings.GROQ_API_KEY.strip()
        if not key:
            self.ping_error = "no key"
            return False
        if key != settings.GROQ_API_KEY:
            logger.warning("GROQ_API_KEY has spaces or line breaks around it; check the value.")
        problem = key_problem(key)
        if problem:
            self.ping_error = problem  # names the fault, never shows the key
            logger.warning("Groq model check failed: %s", problem)
            return False
        try:
            response = requests.get(
                f"{settings.GROQ_BASE_URL.rstrip('/')}/models",
                headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}"},
                timeout=10,
            )
        except requests.Timeout:
            self.ping_error = "timeout"
        except requests.RequestException as exc:
            self.ping_error = type(exc).__name__
        else:
            if response.status_code == 200:
                return True
            self.ping_error = f"HTTP {response.status_code}"
            detail = (getattr(response, "text", "") or "")[:200].replace(key, "[key]")
            logger.warning("Groq model check failed: %s %s", self.ping_error, detail)
            return False
        logger.warning("Groq model check failed: %s", self.ping_error)
        return False

    def _post(self, payload: dict):
        return requests.post(
            f"{settings.GROQ_BASE_URL.rstrip('/')}/chat/completions",
            json=payload,
            headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}"},
            timeout=settings.GROQ_TIMEOUT_S,
        )


def _invalid_json_reply(response) -> bool:
    """Whether Groq refused its model's own output in JSON mode (400, json_validate_failed)."""
    if response is None or response.status_code != 400:
        return False
    try:
        return response.json()["error"]["code"] == "json_validate_failed"
    except (KeyError, TypeError, ValueError):
        return False


def _retry_after_s(response) -> float | None:
    """Groq's Retry-After header in seconds, or None when missing or unreadable."""
    try:
        return max(0.0, float(response.headers.get("retry-after", "")))
    except (TypeError, ValueError, AttributeError):
        return None


class FakeClient:
    """Deterministic stand-in used by the test settings.

    Replies with ``reply`` (or ``json_reply`` when JSON output is requested).
    Tests can replace these attributes, or ``replies`` for a sequence, and set
    ``models`` to the names "installed" in the fake Ollama.
    """

    reply = "そうですか。いいですね。"
    json_reply = '{"errors": []}'

    def __init__(self):
        self.replies: list[str] = []
        self.calls: list[dict] = []
        self.models: set[str] = set()
        self.missing: set[str] = set()  # installed() reports them, but chat() gets a 404

    def chat(self, messages, *, max_tokens=None, temperature=0.7, json_output=False, model=None):
        self.calls.append({"messages": messages, "json_output": json_output, "model": model})
        if model in self.missing:
            raise ModelNotFound(f"model {model!r} not found")
        if self.replies:
            text = self.replies.pop(0)
        else:
            text = self.json_reply if json_output else self.reply
        return Completion(text=text, latency_ms=1, model=f"fake:{model}" if model else "fake")

    def installed(self) -> frozenset[str]:
        return frozenset(_canonical(m) for m in self.models | self.missing)


@cache
def get_client():
    """The configured client, created once per process."""
    return import_string(settings.DIALOGUE_CLIENT)()


# --- model per language (FR-CHAT-08) --------------------------------------------------
_installed_lock = threading.Lock()
_installed: dict = {"at": 0.0, "names": frozenset()}


def forget_installed() -> None:
    """Ask Ollama again on the next request (after ``ollama create`` or a missing model)."""
    with _installed_lock:
        _installed["at"] = 0.0


def _installed_names() -> frozenset[str]:
    with _installed_lock:
        if time.monotonic() - _installed["at"] >= settings.DIALOGUE_MODELS_TTL_S:
            installed = getattr(get_client(), "installed", None)
            _installed["names"] = installed() if installed else frozenset()
            _installed["at"] = time.monotonic()
        return _installed["names"]


def tuned_model(code: str) -> str | None:
    """The certificate-tuned model configured for a language, if any."""
    return (settings.DIALOGUE_MODELS or {}).get(code) or None


def model_for(code: str) -> str:
    """The model that answers in this language: the tuned one if installed, else the base."""
    tuned = tuned_model(code)
    if tuned and _canonical(tuned) in _installed_names():
        return tuned
    return settings.DIALOGUE_MODEL


def chat(code: str, messages: list[dict], *, tuned_messages=None, **options) -> Completion:
    """Send a chat request with the language's model; fall back to the base model if the
    tuned one has gone missing. ``tuned_messages`` (if given) is sent to the tuned model
    instead of ``messages``, e.g. with its level tag added."""
    model = model_for(code)
    client = get_client()
    if model != settings.DIALOGUE_MODEL:
        try:
            return client.chat(tuned_messages or messages, model=model, **options)
        except ModelNotFound:
            forget_installed()  # deleted since the last check: use the base model
    return client.chat(messages, model=settings.DIALOGUE_MODEL, **options)

"""Object detectors for camera AR (ADR-016).

The default is the local vision service (services/vision): YOLOX-Nano in WebAssembly, on
127.0.0.1 only. A frame is sent over localhost and never written to disk, logged or stored
(NFR-PRIV-02). ``FakeDetector`` stands in for tests.
"""

import base64
import json
import logging
import struct
import time
from functools import cache

from django.conf import settings
from django.utils.module_loading import import_string

logger = logging.getLogger(__name__)


class DetectorUnavailable(Exception):
    """The vision service is not running or failed."""


class FrameError(Exception):
    """The frame is not a readable JPEG, or is too large."""


class ServiceDetector:
    """POST the JPEG to services/vision and return its JSON result."""

    def detect(self, frame: bytes) -> dict:
        import requests

        try:
            response = requests.post(
                f"{settings.VISION_URL.rstrip('/')}/detect",
                data=frame,
                headers={"Content-Type": "image/jpeg"},
                timeout=10,
            )
        except requests.RequestException as exc:
            raise DetectorUnavailable("The vision service is not running.") from exc
        if response.status_code in (413, 422):
            raise FrameError("The camera frame could not be read.")
        if response.status_code != 200:
            raise DetectorUnavailable(f"Vision service error {response.status_code}.")
        try:
            return response.json()
        except ValueError as exc:
            raise DetectorUnavailable("Vision service sent an unreadable reply.") from exc

    def identify(self, frame: bytes, crop: dict | None = None) -> dict:
        """What's this? (FR-AR-04): CLIP ranks the concepts for the crop (ADR-017)."""
        import requests

        try:
            response = requests.post(
                f"{settings.VISION_URL.rstrip('/')}/identify",
                data=frame,
                params=crop or None,
                headers={"Content-Type": "image/jpeg"},
                timeout=30,  # the first call loads CLIP (a few seconds)
            )
        except requests.RequestException as exc:
            raise DetectorUnavailable("The vision service is not running.") from exc
        if response.status_code in (400, 413, 422):
            raise FrameError("The camera frame could not be read.")
        if response.status_code != 200:
            raise DetectorUnavailable(f"Vision service error {response.status_code}.")
        try:
            return response.json()
        except ValueError as exc:
            raise DetectorUnavailable("Vision service sent an unreadable reply.") from exc


class GroqVisionDetector:
    """Hosted demo only (ADR-025): Groq's vision-language model stands in for YOLOX and CLIP.

    The free server has no room for the vision service, so the frame goes once to Groq's API
    (``GROQ_VISION_MODEL``) and is not kept by the app (NFR-PRIV-02). The reply is mapped onto
    the same JSON as the vision service, so the views, word mapping and hunt are unchanged:

    * ``detect``: COCO-80 objects with boxes (the model returns boxes on a 0-1000 grid);
    * ``identify``: the best concept ids from ``content/concepts.json`` for the chosen spot.

    Only names on those lists are kept, so the model cannot invent a tag. The laptop setup and
    every evaluated AR figure still use the local vision service.
    """

    MAX_OBJECTS = 8

    def detect(self, frame: bytes) -> dict:
        width, height = _jpeg_size(frame)
        # Every object with a word in the courses (151, not only the on-device model's COCO-80),
        # so Scan names things the live view cannot, such as a wallet or a key.
        names = _concept_names()
        prompt = (
            "You are an object detector. List the objects clearly visible in the photo using ONLY "
            "these class names: " + ", ".join(names) + ". Give each a box [x1,y1,x2,y2] on a "
            "0-1000 grid (x across, y down) and a confidence 0-1. Leave out anything you are not "
            f"sure of; at most {self.MAX_OBJECTS}. Reply with compact one-line JSON: "
            '{"objects":[{"name":"cup","box":[100,200,300,400],"score":0.9}]}'
        )
        started = time.perf_counter()
        reply = self._ask(prompt, frame)
        index = _concept_aliases()
        detections = []
        for obj in _objects(reply)[: self.MAX_OBJECTS]:
            concept = index.get(_norm(obj.get("name")))
            box = _pixel_box(obj.get("box"), width, height)
            if concept is None or box is None:
                continue
            detections.append({"concept": concept, "score": _score(obj), "box": box})
        return {
            "width": width,
            "height": height,
            "model": f"groq:{settings.GROQ_VISION_MODEL}",
            "detections": detections,
            "timings": {"infer_ms": round((time.perf_counter() - started) * 1000)},
        }

    def identify(self, frame: bytes, crop: dict | None = None) -> dict:
        ids = list(_concept_ids())
        where = "in the centre of the photo"
        if crop:
            x, y, w, h = (round(float(crop[k]) * 100) for k in "xywh")
            where = f"inside the area from {x}% to {x + w}% across and {y}% to {y + h}% down"
        prompt = (
            f"What is the object {where}? Choose up to 3 ids from this list, best first: "
            + ", ".join(ids)
            + '. Reply with compact one-line JSON: {"ids":["cup"]}'
        )
        started = time.perf_counter()
        reply = self._ask(prompt, frame)
        known = set(ids)
        ranked = []
        for value in reply.get("ids", []) if isinstance(reply, dict) else []:
            concept = _norm(value).replace(" ", "_")
            if concept in known and concept not in ranked:
                ranked.append(concept)
        # The model gives a ranking, not probabilities: scores only keep that order.
        concepts = [{"id": c, "score": round(0.9 - 0.2 * i, 2)} for i, c in enumerate(ranked[:3])]
        return {
            "model": f"groq:{settings.GROQ_VISION_MODEL}",
            "concepts": concepts,
            "timings": {"infer_ms": round((time.perf_counter() - started) * 1000)},
        }

    def _ask(self, prompt: str, frame: bytes):
        import requests

        if not settings.GROQ_API_KEY:
            raise DetectorUnavailable("GROQ_API_KEY is not set.")
        image = "data:image/jpeg;base64," + base64.b64encode(frame).decode("ascii")
        payload = {
            "model": settings.GROQ_VISION_MODEL,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": image}},
                    ],
                }
            ],
            "max_tokens": 500,
            "temperature": 0,
            "reasoning_effort": "none",
        }
        try:
            response = requests.post(
                f"{settings.GROQ_BASE_URL.rstrip('/')}/chat/completions",
                json=payload,
                headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}"},
                timeout=settings.GROQ_TIMEOUT_S,
            )
        except requests.RequestException as exc:
            raise DetectorUnavailable("The hosted vision model did not answer.") from exc
        if response.status_code == 429:
            raise DetectorUnavailable("The hosted vision model is busy; try again shortly.")
        if response.status_code in (400, 404):
            logger.error(
                "Groq rejected vision model %r (HTTP %s); check GROQ_VISION_MODEL.",
                settings.GROQ_VISION_MODEL,
                response.status_code,
            )
        if response.status_code != 200:
            raise DetectorUnavailable(f"Hosted vision model error {response.status_code}.")
        try:
            text = response.json()["choices"][0]["message"]["content"] or ""
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise DetectorUnavailable("The hosted vision model sent an unreadable reply.") from exc
        return _parse_json(text)


def _parse_json(text: str):
    """The first JSON object or list in the model's text, or {} when there is none."""
    pairs = sorted((("{", "}"), ("[", "]")), key=lambda p: text.find(p[0]) % (len(text) + 1))
    for opener, closer in pairs:
        start, end = text.find(opener), text.rfind(closer)
        if start != -1 and end > start:
            try:
                return json.loads(text[start : end + 1])
            except ValueError:
                continue
    return {}


def _objects(reply) -> list[dict]:
    if isinstance(reply, dict):
        reply = reply.get("objects") or reply.get("detections") or []
    return [o for o in reply if isinstance(o, dict)] if isinstance(reply, list) else []


def _norm(value) -> str:
    return str(value or "").strip().lower().replace("_", " ")


def _score(obj: dict) -> float:
    try:
        return min(1.0, max(0.0, float(obj.get("score", 0.9))))
    except (TypeError, ValueError):
        return 0.9


def _pixel_box(box, width: int, height: int) -> list[int] | None:
    """[x1, y1, x2, y2] on a 0-1000 grid -> [x, y, w, h] in pixels, clamped; None if unusable."""
    try:
        x1, y1, x2, y2 = (min(1000.0, max(0.0, float(v))) for v in box)
    except (TypeError, ValueError):
        return None
    if x2 <= x1 or y2 <= y1:
        return None
    x, y = round(x1 * width / 1000), round(y1 * height / 1000)
    return [x, y, round(x2 * width / 1000) - x, round(y2 * height / 1000) - y]


def _jpeg_size(frame: bytes) -> tuple[int, int]:
    """(width, height) from the JPEG's start-of-frame marker, without decoding the picture."""
    if not frame.startswith(b"\xff\xd8"):
        raise FrameError("The camera frame could not be read.")
    i = 2
    while i + 4 <= len(frame):
        if frame[i] != 0xFF:
            i += 1
            continue
        marker = frame[i + 1]
        if marker == 0xFF:  # fill byte
            i += 1
            continue
        if marker in (0x01, *range(0xD0, 0xDA)):  # markers with no length
            i += 2
            continue
        (length,) = struct.unpack(">H", frame[i + 2 : i + 4])
        if marker in _SOF_MARKERS and i + 9 <= len(frame):
            height, width = struct.unpack(">HH", frame[i + 5 : i + 9])
            if width and height:
                return width, height
            break
        i += 2 + length
    raise FrameError("The camera frame could not be read.")


_SOF_MARKERS = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


@cache
def _coco_names() -> dict[int, str]:
    """{COCO-80 index: class name for the prompt} from the concept table (e.g. "cell phone")."""
    from core.languages import content

    return {c["coco"]: _norm(c["id"]) for c in content.concepts().values() if "coco" in c}


@cache
def _coco_aliases() -> dict[str, int]:
    """{any name the model may use (id, English, other names): COCO-80 index}."""
    from core.languages import content

    aliases: dict[str, int] = {}
    for c in content.concepts().values():
        if "coco" in c:
            for name in [c["id"], c.get("en", ""), *c.get("names", [])]:
                aliases.setdefault(_norm(name), c["coco"])
    return aliases


@cache
def _concept_names() -> list[str]:
    """The English name of every concept except people (never labelled)."""
    from core.languages import content

    return [c.get("en") or c["id"] for c in content.concepts().values() if c["id"] != "person"]


def _concept_aliases() -> dict[str, str]:
    """{any name the model may use (id, English, other names): concept id}."""
    from core.languages import content

    aliases: dict[str, str] = {}
    for c in content.concepts().values():
        for name in [c["id"], c.get("en", ""), *c.get("names", [])]:
            if name:
                aliases.setdefault(_norm(name), c["id"])
    return aliases


def _concept_ids() -> tuple[str, ...]:
    from core.languages import content

    return tuple(content.concepts())


class FakeDetector:
    """Test stand-in: returns ``detections`` for any JPEG-looking frame.

    It keeps only the length of each frame it was given, never the bytes.
    """

    detections: list[dict] = []
    width = 640
    height = 480

    def __init__(self):
        self.detections = list(type(self).detections)
        self.concepts: list[dict] = []  # what identify() returns, set by tests
        self.crops: list[dict | None] = []
        self.frame_lengths: list[int] = []

    def identify(self, frame: bytes, crop: dict | None = None) -> dict:
        if not frame.startswith(b"\xff\xd8\xff"):
            raise FrameError("The camera frame could not be read.")
        self.frame_lengths.append(len(frame))
        self.crops.append(crop)
        return {
            "model": "fake-clip",
            "concepts": self.concepts,
            "timings": {"decode_ms": 1, "infer_ms": 3},
        }

    def detect(self, frame: bytes) -> dict:
        if not frame.startswith(b"\xff\xd8\xff"):
            raise FrameError("The camera frame could not be read.")
        self.frame_lengths.append(len(frame))
        return {
            "width": self.width,
            "height": self.height,
            "model": "fake-detector",
            "detections": self.detections,
            "timings": {"decode_ms": 1, "infer_ms": 2},
        }


@cache
def detector():
    return import_string(settings.VISION_DETECTOR)()


def reset() -> None:
    detector.cache_clear()

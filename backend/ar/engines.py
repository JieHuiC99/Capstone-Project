"""Object detectors for camera AR (ADR-016).

The default is the local vision service (services/vision): YOLOX-Nano in WebAssembly, on
127.0.0.1 only. A frame is sent over localhost and never written to disk, logged or stored
(NFR-PRIV-02). ``FakeDetector`` stands in for tests.
"""

from functools import cache

from django.conf import settings
from django.utils.module_loading import import_string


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

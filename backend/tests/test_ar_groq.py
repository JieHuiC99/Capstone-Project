"""Hosted-demo camera AR (ADR-025): GroqVisionDetector with mocked HTTP.

The laptop setup uses the local vision service; this engine is selected only by the hosted
demo's settings. No test reaches the network.
"""

import json
import logging
import struct
import uuid

import pytest
import requests
from django.core.cache import cache

from ar import engines

KEY = "gsk_test_not_a_real_key"


def jpeg(width=640, height=480) -> bytes:
    """A minimal JPEG header: SOI, an APP0 segment, then SOF0 with the size."""
    app0 = (
        b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00" + b"\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    )
    sof0 = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, height, width, 1) + b"\x01\x11\x00"
    return b"\xff\xd8" + app0 + sof0 + b"\xff\xd9"


class FakeResponse:
    def __init__(self, status=200, content=""):
        self.status_code = status
        self._content = content

    def json(self):
        return {"choices": [{"message": {"content": self._content}}]}


@pytest.fixture
def groq(settings, monkeypatch):
    settings.GROQ_API_KEY = KEY
    settings.GROQ_BASE_URL = "https://groq.test/openai/v1"
    settings.GROQ_VISION_MODEL = "vision-model"
    sent = []

    def install(response):
        def fake_post(url, **kwargs):
            sent.append({"url": url, **kwargs})
            if isinstance(response, Exception):
                raise response
            return response

        monkeypatch.setattr(requests, "post", fake_post)

    return sent, install


def reply(obj) -> FakeResponse:
    return FakeResponse(content=json.dumps(obj))


def test_FR_AR_01_jpeg_size_is_read_from_the_header():
    assert engines._jpeg_size(jpeg(640, 480)) == (640, 480)
    assert engines._jpeg_size(jpeg(288, 384)) == (288, 384)
    with pytest.raises(engines.FrameError):
        engines._jpeg_size(b"\x89PNG\r\n\x1a\n")
    with pytest.raises(engines.FrameError):
        engines._jpeg_size(b"\xff\xd8\xff\xe0\x00\x10")  # cut off before the size


def test_FR_AR_01_groq_detect_maps_names_to_concepts_and_pixel_boxes(groq):
    sent, install = groq
    install(
        reply(
            {
                "objects": [
                    {"name": "cup", "box": [100, 250, 300, 750], "score": 0.8},
                    {"name": "Cell Phone", "box": [0, 0, 500, 500]},  # no score: 0.9
                    {"name": "unicorn", "box": [0, 0, 10, 10]},  # not a COCO class: dropped
                    {"name": "book", "box": [500, 500, 400, 600]},  # empty box: dropped
                ]
            }
        )
    )
    result = engines.GroqVisionDetector().detect(jpeg(640, 480))

    assert result["width"] == 640 and result["height"] == 480
    assert result["model"] == "groq:vision-model"
    # Scan names concepts (any of the course's objects), not only COCO classes.
    got = [(d["concept"], d["score"], d["box"]) for d in result["detections"]]
    assert got == [("cup", 0.8, [64, 120, 128, 240]), ("cell_phone", 0.9, [0, 0, 320, 240])]
    body = sent[0]["json"]
    assert sent[0]["url"] == "https://groq.test/openai/v1/chat/completions"
    assert body["model"] == "vision-model" and body["reasoning_effort"] == "none"
    image = body["messages"][0]["content"][1]["image_url"]["url"]
    assert image.startswith("data:image/jpeg;base64,")


def test_FR_AR_01_groq_detect_accepts_a_bare_list_and_survives_prose(groq):
    _, install = groq
    install(FakeResponse(content='Here you go: [{"name": "bottle", "box": [10, 10, 90, 90]}]'))
    result = engines.GroqVisionDetector().detect(jpeg())
    assert [d["concept"] for d in result["detections"]] == ["bottle"]

    install(FakeResponse(content="I cannot see anything."))
    assert engines.GroqVisionDetector().detect(jpeg())["detections"] == []


def test_FR_AR_04_groq_identify_keeps_only_known_concepts_in_order(groq):
    sent, install = groq
    install(reply({"ids": ["cell phone", "dragon", "cup", "cup", "book", "chair"]}))
    result = engines.GroqVisionDetector().identify(
        jpeg(), {"x": 0.25, "y": 0.1, "w": 0.5, "h": 0.4}
    )

    assert [c["id"] for c in result["concepts"]] == ["cell_phone", "cup", "book"]
    scores = [c["score"] for c in result["concepts"]]
    assert scores == sorted(scores, reverse=True)
    prompt = sent[0]["json"]["messages"][0]["content"][0]["text"]
    assert "25% to 75% across and 10% to 50% down" in prompt


@pytest.mark.parametrize(
    "response",
    [
        FakeResponse(status=429),
        FakeResponse(status=500),
        requests.ConnectionError("down"),
    ],
)
def test_FR_AR_01_groq_errors_become_detector_unavailable(groq, response):
    _, install = groq
    install(response)
    with pytest.raises(engines.DetectorUnavailable):
        engines.GroqVisionDetector().detect(jpeg())


def test_NFR_SEC_02_groq_vision_never_logs_the_key(groq, caplog):
    _, install = groq
    install(FakeResponse(status=404))
    with caplog.at_level(logging.DEBUG), pytest.raises(engines.DetectorUnavailable) as raised:
        engines.GroqVisionDetector().identify(jpeg())
    assert "vision-model" in caplog.text  # a retired model is named in the log
    assert KEY not in caplog.text and KEY not in str(raised.value)


def test_FR_AR_01_groq_vision_needs_a_key(settings):
    settings.GROQ_API_KEY = ""
    with pytest.raises(engines.DetectorUnavailable):
        engines.GroqVisionDetector().detect(jpeg())


@pytest.mark.django_db
def test_FR_AR_01_busy_groq_gives_503_through_the_api(client_for, settings, groq):
    _, install = groq
    install(FakeResponse(status=429))
    settings.VISION_AR_ENABLED = True
    settings.VISION_DETECTOR = "ar.engines.GroqVisionDetector"
    cache.clear()
    engines.reset()
    try:
        client = client_for(uuid.uuid4())
        frame = jpeg()
        from django.core.files.uploadedfile import SimpleUploadedFile

        response = client.post(
            "/api/ar/detect/",
            {"frame": SimpleUploadedFile("frame.jpg", frame, content_type="image/jpeg")},
            format="multipart",
        )
        assert response.status_code == 503
    finally:
        engines.reset()
        cache.clear()


@pytest.mark.django_db
def test_FR_AR_01_features_report_live_labels_and_speech_languages(client_for, settings):
    settings.AR_LIVE_LABELS = False
    settings.VOICE_ASR_ENABLED = True
    settings.VOICE_ASR_LANGUAGES = ["ja", "zh", "ko", "en"]
    data = client_for(uuid.uuid4()).get("/api/features/").data
    assert data["ar_live_labels"] is False
    assert data["speech_languages"] == ["ja", "zh", "ko", "en"]

    settings.VOICE_ASR_ENABLED = False
    assert client_for(uuid.uuid4()).get("/api/features/").data["speech_languages"] == []


def test_FR_AR_01_groq_detect_names_objects_beyond_coco(groq):
    """Scan can name a wallet or a key, which the on-device COCO-80 model cannot."""
    _, install = groq
    install(reply({"objects": [{"name": "wallet", "box": [0, 0, 500, 500], "score": 0.8}]}))
    result = engines.GroqVisionDetector().detect(jpeg())
    assert [d["concept"] for d in result["detections"]] == ["wallet"]

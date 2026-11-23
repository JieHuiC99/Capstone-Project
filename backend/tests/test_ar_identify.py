"""Camera AR v2: What's this?, Around-me words, people (FR-AR-04, FR-AR-01/02, NFR-PRIV-02).

CLIP is a fake (ar.engines.FakeDetector.identify), so these tests check mapping, isolation,
privacy and the course-content boundary, not recognition accuracy (ADR-017 spike).
"""

import json
import logging
import os
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from django.apps import apps
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.forms.models import model_to_dict
from django.utils import timezone

from accounts.models import Profile
from ar import engines, mapping
from ar.models import ArFrame
from core.languages import content
from dashboard.stats import coverage
from learning.models import Card, Item, ReviewLog
from learning.scheduling import introduce_new_cards

pytestmark = pytest.mark.django_db

IDENTIFY = "/api/ar/identify/"


@pytest.fixture(autouse=True)
def fresh_detector():
    cache.clear()
    engines.reset()
    yield
    engines.reset()
    cache.clear()


def jpeg(extra: bytes = b"") -> SimpleUploadedFile:
    return SimpleUploadedFile(
        "frame.jpg", b"\xff\xd8\xff\xe0" + extra + b"\x00" * 64, content_type="image/jpeg"
    )


def ranked(*pairs):
    engines.detector().concepts = [{"id": c, "score": s} for c, s in pairs]


def course(level, key):
    expression, reading = key.split("|")
    return Item.objects.create(
        kind=Item.Kind.VOCAB, level=level, key=key, sequence=0, source="t", licence="t",
        content={"expression": expression, "reading": reading, "meaning": f"meaning {expression}"},
    )  # fmt: skip


def learner(language="ja", level="N5"):
    return Profile.objects.create(
        user_id=uuid.uuid4(), target_language=language, level=level, desired_retention=0.9
    )


def identify(client, frame=None, **crop):
    return client.post(IDENTIFY, {"frame": frame or jpeg(), **crop}, format="multipart")


@pytest.fixture
def seeded():
    """The real Around-me words plus a few course words for Japanese."""
    words = {k: course("N5", k) for k in ["猫|ねこ", "本|ほん", "人|ひと", "時計|とけい"]}
    call_command("seed_ar_words")
    return words


# --- Around-me words: content boundary -----------------------------------------------------


def test_FR_AR_01_seed_ar_words_creates_only_words_missing_from_the_course(seeded):
    objects = Item.objects.filter(kind=Item.Kind.OBJECT)
    ja = objects.filter(level="N5")
    tablet = ja.get(key="タブレット|タブレット")
    assert tablet.content["english"] == "tablet" and tablet.content["concept"] == "tablet"
    assert tablet.source == mapping.AROUND_ME_SOURCE and tablet.licence
    assert not ja.filter(content__expression="猫").exists()  # a course word: not duplicated
    for code in ("ko", "zh", "en"):
        assert objects.filter(content__concept="earphones").exists(), code
    count = objects.count()
    call_command("seed_ar_words")  # idempotent
    assert Item.objects.filter(kind=Item.Kind.OBJECT).count() == count


def test_FR_AR_01_around_me_words_never_enter_the_new_card_queue(seeded):
    me = learner()
    introduce_new_cards(me, extra=50)
    kinds = set(Card.objects.filter(user=me).values_list("item__kind", flat=True))
    assert kinds == {Item.Kind.VOCAB}


def test_FR_AR_01_around_me_words_do_not_count_as_coverage(seeded):
    me = learner()
    assert coverage(me.user_id, "N5")["items"] == 4  # the four course words only


def test_FR_AR_01_around_me_words_alone_do_not_make_a_language_available(client_for):
    call_command("seed_ar_words")
    data = client_for(learner().user_id).get("/api/languages/").data
    available = {lang["code"]: lang["available"] for lang in data["languages"]}
    assert available["ko"] is False


# --- FR-AR-04: What's this? ----------------------------------------------------------------


def test_FR_AR_04_returns_course_word_first_then_around_me_with_english(seeded, client_for):
    me = learner()
    ranked(("tablet", 0.61), ("cell_phone", 0.2), ("book", 0.1), ("cat", 0.05))
    response = identify(client_for(me.user_id))
    assert response.status_code == 200
    candidates = response.data["candidates"]
    assert [c["concept"] for c in candidates] == ["tablet", "cell_phone", "book"]  # top 3
    best = candidates[0]
    assert best["item"]["expression"] == "タブレット" and best["english"] == "tablet"
    assert best["item"]["source"] == "around_me" and best["item"]["language"] == "Japanese"
    assert candidates[2]["item"]["source"] == "course"  # 本 is an N5 word
    assert best["status"] == "new" and best["card_id"] is None
    assert response.data["model"] == "fake-clip"


def test_FR_AR_04_concepts_without_a_word_are_dropped(seeded, client_for, monkeypatch):
    monkeypatch.setitem(content.ar_words()["ja"], "stage", {"expression": "", "reading": "",
                        "meaning": "", "loose": False})  # fmt: skip
    ranked(("not_a_concept", 0.9), ("book", 0.1))
    candidates = identify(client_for(learner().user_id)).data["candidates"]
    assert [c["concept"] for c in candidates] == ["book"]


def test_FR_AR_04_status_uses_only_the_callers_cards(seeded, client_for):
    me, other = learner(), learner()
    Card.objects.create(user=other, item=seeded["本|ほん"], step=0, due=timezone.now())
    ranked(("book", 0.9))
    best = identify(client_for(me.user_id)).data["candidates"][0]
    assert best["status"] == "new" and best["card_id"] is None
    mine = Card.objects.create(user=me, item=seeded["本|ほん"], step=0, due=timezone.now())
    best = identify(client_for(me.user_id)).data["candidates"][0]
    assert best["status"] == "learning" and best["card_id"] == mine.pk


def test_FR_AR_04_saving_an_around_me_word_creates_exactly_one_card(seeded, client_for):
    me = learner()
    client = client_for(me.user_id)
    tablet = Item.objects.get(kind=Item.Kind.OBJECT, level="N5", content__concept="tablet")
    first = client.post("/api/ar/cards/", {"item_id": tablet.pk}, format="json")
    second = client.post("/api/ar/cards/", {"item_id": tablet.pk}, format="json")
    assert (first.status_code, second.status_code) == (201, 200)
    assert Card.objects.filter(user=me, item=tablet).count() == 1


def test_FR_AR_04_another_languages_around_me_word_is_404(seeded, client_for):
    korean = Item.objects.get(kind=Item.Kind.OBJECT, level="K1", content__concept="tablet")
    response = client_for(learner().user_id).post(
        "/api/ar/cards/", {"item_id": korean.pk}, format="json"
    )
    assert response.status_code == 404


def test_FR_AR_04_crop_is_passed_and_validated(seeded, client_for):
    client = client_for(learner().user_id)
    ranked(("book", 0.9))
    assert identify(client, x=0.25, y=0.25, w=0.5, h=0.5).status_code == 200
    assert engines.detector().crops[-1] == {"x": 0.25, "y": 0.25, "w": 0.5, "h": 0.5}
    assert identify(client).status_code == 200
    assert engines.detector().crops[-1] is None
    assert identify(client, x=0.5, y=0.5).status_code == 400  # incomplete
    assert identify(client, x=0.8, y=0, w=0.5, h=0.5).status_code == 400  # outside the picture
    assert identify(client, x=0, y=0, w=0, h=0.5).status_code == 400  # empty


def test_FR_AR_04_timings_only_are_stored(seeded, client_for):
    me = learner()
    ranked(("book", 0.9))
    frame_id = identify(client_for(me.user_id)).data["frame_id"]
    frame = ArFrame.objects.get(pk=frame_id)
    assert frame.kind == ArFrame.Kind.IDENTIFY and frame.user == me
    assert frame.infer_ms == 3 and frame.tag_count == 1


def test_FR_AR_04_off_is_503_and_needs_a_token(seeded, client_for, api_client, settings):
    assert api_client.post(IDENTIFY, {"frame": jpeg()}, format="multipart").status_code == 401
    settings.VISION_AR_ENABLED = False
    response = identify(client_for(learner().user_id))
    assert response.status_code == 503 and response.data["code"] == "ar_unavailable"
    assert engines.detector().frame_lengths == []


def test_FR_AR_04_limits_size_and_rate(seeded, client_for, settings):
    client = client_for(learner().user_id)
    settings.AR_RATE = "3/min"
    big = SimpleUploadedFile(
        "b.jpg", b"\xff\xd8\xff" + b"\x00" * 600_000, content_type="image/jpeg"
    )
    assert identify(client, big).status_code == 413  # counts towards the rate too
    ranked(("book", 0.9))
    assert [identify(client).status_code for _ in range(3)] == [200, 200, 429]


def test_NFR_PRIV_02_identify_frames_are_never_stored(seeded, client_for, caplog):
    marker = f"FRAME-{uuid.uuid4().hex}".encode()
    me = learner()
    ranked(("tablet", 0.8))
    caplog.set_level(logging.DEBUG)
    assert identify(client_for(me.user_id), jpeg(marker)).status_code == 200
    text = marker.decode()
    for model in apps.get_models():
        for row in model.objects.all():
            assert text not in json.dumps(model_to_dict(row), default=str), model.__name__
    assert text not in caplog.text
    for key in list(cache._cache):
        assert marker not in cache._cache[key]


# --- FR-AR-02: hunting with What's this? and Around-me words -------------------------------


def test_FR_AR_02_a_find_made_with_whats_this_counts(seeded, client_for):
    me = learner()
    client = client_for(me.user_id)
    tablet = Item.objects.get(kind=Item.Kind.OBJECT, level="N5", content__concept="tablet")
    card = Card.objects.create(
        user=me, item=tablet, step=0, due=timezone.now() - timedelta(hours=1)
    )
    assert [t["card_id"] for t in client.get("/api/ar/hunt/").data["targets"]] == [card.pk]
    ranked(("cell_phone", 0.5), ("tablet", 0.4))  # not the best match: not seen
    identify(client)
    response = client.post(f"/api/ar/hunt/{card.pk}/result/", {"outcome": "found"}, format="json")
    assert response.status_code == 409
    ranked(("tablet", 0.7))
    identify(client)
    response = client.post(f"/api/ar/hunt/{card.pk}/result/", {"outcome": "found"}, format="json")
    assert response.status_code == 201
    assert ReviewLog.objects.get(card=card).source == ReviewLog.Source.AR


def test_FR_AR_02_one_word_for_two_concepts_is_found_through_either(seeded, client_for):
    me = learner()
    client = client_for(me.user_id)
    card = Card.objects.create(user=me, item=seeded["時計|とけい"], step=0, due=timezone.now())
    assert mapping.concepts_of("ja", seeded["時計|とけい"]) == {"clock", "watch"}
    ranked(("watch", 0.8))  # a wristwatch, not a wall clock
    identify(client)
    response = client.post(f"/api/ar/hunt/{card.pk}/result/", {"outcome": "found"}, format="json")
    assert response.status_code == 201


@pytest.mark.skipif(
    not os.environ.get("AR_LIVE_VISION_URL"),
    reason="live check: needs services/vision running (set AR_LIVE_VISION_URL, AR_LIVE_FRAME)",
)
def test_FR_AR_04_live_identify_through_the_vision_service(seeded, client_for, settings):
    """Manual integration check: a real JPEG through Django to CLIP in the running service."""
    settings.VISION_DETECTOR = "ar.engines.ServiceDetector"
    settings.VISION_URL = os.environ["AR_LIVE_VISION_URL"]
    engines.reset()
    frame = Path(os.environ["AR_LIVE_FRAME"]).read_bytes()
    upload = SimpleUploadedFile("frame.jpg", frame, content_type="image/jpeg")
    response = identify(client_for(learner().user_id), upload, x=0.2, y=0.2, w=0.6, h=0.6)
    assert response.status_code == 200, response.data
    assert response.data["model"].startswith("onnxruntime-web-wasm:clip")
    assert response.data["candidates"], "CLIP returned no mapped concept"
    print("live identify:", [(c["concept"], c["score"]) for c in response.data["candidates"]],
          response.data["timings"])  # fmt: skip

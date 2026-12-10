"""Camera AR: Look & label, Lotl's hunt, Say it to catch it (FR-AR-01..03, NFR-PRIV-02).

The detector is a fake (config/test_settings.py), so these tests check the mapping, card and
FSRS logic, isolation and privacy guarantees, not detection accuracy (ADR-016 spike).
"""

import csv
import json
import logging
import os
import tempfile
import uuid
from datetime import timedelta
from pathlib import Path

import fsrs
import pytest
from django.apps import apps
from django.conf import settings
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.forms.models import model_to_dict
from django.utils import timezone

from accounts.models import Profile
from ar import engines, mapping, services
from ar.models import ArFrame
from core.languages import content
from learning.models import Card, Item, ReviewLog
from voice.models import VoiceAttempt

pytestmark = pytest.mark.django_db

DETECT = "/api/ar/detect/"
CARDS = "/api/ar/cards/"
HUNT = "/api/ar/hunt/"
CAT, CUP, PERSON, GIRAFFE = 15, 41, 0, 23


def result_url(card_id):
    return f"/api/ar/hunt/{card_id}/result/"


def say_url(item_id):
    return f"/api/ar/say/{item_id}/"


@pytest.fixture(autouse=True)
def fresh_detector():
    """A new fake detector and an empty cache (throttle counts, seen classes) per test."""
    cache.clear()
    engines.reset()
    yield
    engines.reset()
    cache.clear()


def detections(*items):
    engines.detector().detections = [
        {"class_id": c, "score": s, "box": [10, 20, 100, 80]} for c, s in items
    ]


def jpeg(extra: bytes = b"") -> SimpleUploadedFile:
    data = b"\xff\xd8\xff\xe0" + extra + b"\x00" * 64
    return SimpleUploadedFile("frame.jpg", data, content_type="image/jpeg")


def bank(level, key, kind=Item.Kind.VOCAB):
    expression, reading = key.split("|")
    meaning = f"meaning of {expression}"
    return Item.objects.create(
        kind=kind, level=level, key=key, sequence=0, source="test", licence="test",
        content={"expression": expression, "reading": reading, "meaning": meaning},
    )  # fmt: skip


@pytest.fixture
def ja_items():
    return {"cat": bank("N5", "猫|ねこ"), "cup": bank("N5", "カップ|カップ")}


def learner(language="ja", level="N5"):
    return Profile.objects.create(
        user_id=uuid.uuid4(), target_language=language, level=level, desired_retention=0.9
    )


def post_frame(client, frame=None, **extra):
    return client.post(DETECT, {"frame": frame or jpeg(), **extra}, format="multipart")


# --- Content: every mapping points at a real pack word -----------------------------------


def _pack_keys(code):
    path = (
        Path(settings.BASE_DIR) / "learning" / "data" / "n5_vocab.csv"
        if code == "ja"
        else content.folder(code) / "vocab.csv"
    )
    with path.open(encoding="utf-8") as f:
        return {f"{row['expression']}|{row['reading']}" for row in csv.DictReader(f)}


def test_FR_AR_01_concepts_cover_every_detector_class_once():
    concepts = content.concepts()
    data = json.loads((Path(settings.BASE_DIR) / "content" / "concepts.json").read_text("utf-8"))
    assert data["source"] and data["licence"]
    coco = sorted(c["coco"] for c in concepts.values() if "coco" in c)
    assert coco == list(range(80))  # each COCO-80 class is exactly one concept
    assert len(concepts) >= 150


@pytest.mark.parametrize("code", ["ja", "ko", "zh", "en"])
def test_FR_AR_01_every_concept_has_a_word_in_every_language(code):
    words = content.ar_words()[code]
    assert set(words) == set(content.concepts())
    for concept, word in words.items():
        assert word["expression"] and word["meaning"], (code, concept)
        if code != "en":
            assert word["reading"], (code, concept)  # kana, romanisation or pinyin


@pytest.mark.parametrize("code", ["ja", "ko", "zh", "en"])
def test_FR_AR_01_course_words_win_over_around_me_words(code):
    course = _pack_keys(code)
    for concept, word in content.ar_words()[code].items():
        key, in_course = mapping.word_key(code, word)
        if word["expression"] in content.course_words(code):
            assert in_course and key in course, (code, concept)
        else:
            assert not in_course and key == f"{word['expression']}|{word['reading']}"


def test_FR_AR_01_people_are_labelled_only_generically(ja_items, client_for):
    person = bank("N5", "人|ひと")
    me = learner()
    detections((PERSON, 0.99), (CAT, 0.9))
    tags = post_frame(client_for(me.user_id)).data["tags"]
    assert [t["class_id"] for t in tags] == [PERSON, CAT]
    assert tags[0]["item"]["id"] == person.pk and tags[0]["english"] == "person"
    assert set(tags[0]) == {
        "class_id",
        "concept",
        "english",
        "score",
        "box",
        "item",
        "status",
        "card_id",
    }  # fmt: skip  (a generic word only: no identity, face or attribute fields)


# --- FR-AR-01: Look & label -----------------------------------------------------------------


def test_FR_AR_01_mapped_detections_above_threshold_return_the_pack_item(ja_items, client_for):
    me = learner()
    detections((CAT, 0.91), (CUP, 0.35), (GIRAFFE, 0.95))  # cup below 0.4; giraffe not seeded
    response = post_frame(client_for(me.user_id))

    assert response.status_code == 200
    tags = response.data["tags"]
    assert len(tags) == 1
    tag = tags[0]
    assert tag["item"] == {
        "id": ja_items["cat"].pk, "expression": "猫", "reading": "ねこ", "meaning": "meaning of 猫",
        "english": "cat", "concept": "cat", "language": "Japanese", "level": "N5",
        "source": "course",
    }  # fmt: skip
    assert tag["english"] == "cat" and tag["concept"] == "cat"
    assert tag["status"] == "new" and tag["card_id"] is None
    assert tag["box"] == [10, 20, 100, 80]  # image pixels, placed on the preview by the app
    assert response.data["width"] == 640 and response.data["height"] == 480
    assert {"decode_ms", "infer_ms", "server_ms"} <= set(response.data["timings"])


def test_FR_AR_01_status_uses_only_the_callers_cards(ja_items, client_for):
    me, other = learner(), learner()
    now = timezone.now()
    Card.objects.create(
        user=other, item=ja_items["cat"], state=Card.State.REVIEW, stability=60, step=None,
        due=now + timedelta(days=30), last_review=now,
    )  # fmt: skip
    detections((CAT, 0.9), (CUP, 0.9))

    tags = {t["class_id"]: t for t in post_frame(client_for(me.user_id)).data["tags"]}
    assert tags[CAT]["status"] == "new"  # the other learner knows it; I do not

    mine = Card.objects.create(user=me, item=ja_items["cup"], step=0, due=now)
    tags = {t["class_id"]: t for t in post_frame(client_for(me.user_id)).data["tags"]}
    assert tags[CUP]["status"] == "learning" and tags[CUP]["card_id"] == mine.pk
    mine.state, mine.stability, mine.step = Card.State.REVIEW, 30, None
    mine.save()
    tags = {t["class_id"]: t for t in post_frame(client_for(me.user_id)).data["tags"]}
    assert tags[CUP]["status"] == "known"


def test_NFR_PERF_04_frame_timings_are_stored_with_the_phones_round_trip(ja_items, client_for):
    me, other = learner(), learner()
    client = client_for(me.user_id)
    detections((CAT, 0.9))
    first = post_frame(client, device=json.dumps({"model": "Pixel 7"})).data
    post_frame(client, previous_frame_id=first["frame_id"], previous_client_ms=640)

    frame = ArFrame.objects.get(pk=first["frame_id"])
    assert frame.user == me and frame.client_total_ms == 640
    assert frame.infer_ms == 2 and frame.decode_ms == 1 and frame.server_ms is not None
    assert frame.tag_count == 1 and frame.model == "fake-detector"
    assert frame.device == {"model": "Pixel 7"}
    assert ArFrame.objects.filter(user=me).count() == 2

    theirs = post_frame(client_for(other.user_id)).data["frame_id"]
    post_frame(client, previous_frame_id=theirs, previous_client_ms=5)  # not my frame
    assert ArFrame.objects.get(pk=theirs).client_total_ms is None


def test_FR_AR_01_only_the_learners_language_is_labelled(ja_items, client_for):
    bank("H1", "猫|māo")
    zh = learner("zh", "H1")
    detections((CAT, 0.9))
    tag = post_frame(client_for(zh.user_id)).data["tags"][0]
    assert tag["item"]["reading"] == "māo"


def test_FR_AR_01_tap_creates_exactly_one_card(ja_items, client_for):
    me = learner()
    client = client_for(me.user_id)
    first = client.post(CARDS, {"item_id": ja_items["cat"].pk}, format="json")
    second = client.post(CARDS, {"item_id": ja_items["cat"].pk}, format="json")

    assert first.status_code == 201 and first.data["created"] is True
    assert second.status_code == 200 and second.data["created"] is False
    assert first.data["card_id"] == second.data["card_id"]
    cards = Card.objects.filter(user=me, item=ja_items["cat"], template=Card.Template.RECOGNITION)
    assert cards.count() == 1


def test_FR_AR_01_unmapped_or_other_language_item_is_404(ja_items, client_for):
    me = learner()
    unmapped = bank("N5", "水|みず")
    zh_cat = bank("H1", "猫|māo")
    client = client_for(me.user_id)
    assert client.post(CARDS, {"item_id": unmapped.pk}, format="json").status_code == 404
    assert client.post(CARDS, {"item_id": zh_cat.pk}, format="json").status_code == 404
    assert not Card.objects.filter(user=me).exists()


def test_FR_AR_01_unreadable_frame_is_400_and_detector_down_is_503(
    ja_items, client_for, monkeypatch
):
    client = client_for(learner().user_id)
    bad = SimpleUploadedFile("x.jpg", b"not a jpeg", content_type="image/jpeg")
    assert post_frame(client, bad).data["code"] == "frame_invalid"

    def down(self, frame):
        raise engines.DetectorUnavailable("down")

    monkeypatch.setattr(engines.FakeDetector, "detect", down)
    response = post_frame(client)
    assert response.status_code == 503 and response.data["code"] == "detector_unavailable"


def test_FR_AR_01_requires_a_token(api_client):
    assert api_client.post(DETECT, {"frame": jpeg()}, format="multipart").status_code == 401


# --- FR-AR-02: Lotl's hunt ------------------------------------------------------------------


def test_FR_AR_02_targets_are_only_the_callers_due_or_at_risk_mapped_cards(ja_items, client_for):
    me, other = learner(), learner()
    now = timezone.now()
    unmapped = bank("N5", "水|みず")
    due = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=now - timedelta(hours=1))
    at_risk = Card.objects.create(
        user=me, item=ja_items["cup"], state=Card.State.REVIEW, stability=2, difficulty=5,
        step=None, due=now + timedelta(days=1), last_review=now - timedelta(days=3),
    )  # fmt: skip
    Card.objects.create(user=me, item=unmapped, step=0, due=now - timedelta(days=1))  # not AR
    Card.objects.create(user=other, item=ja_items["cat"], step=0, due=now - timedelta(days=9))

    response = client_for(me.user_id).get(HUNT)
    targets = response.data["targets"]
    assert [t["card_id"] for t in targets] == [due.pk, at_risk.pk]
    assert [t["reason"] for t in targets] == ["due", "at_risk"]
    assert 0 < targets[1]["recall"] < 1
    assert targets[0]["hint"] == "meaning of 猫"


def test_FR_AR_02_suspended_cards_are_not_hunted(ja_items, client_for):
    me = learner()
    Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now(), suspended=True)
    assert client_for(me.user_id).get(HUNT).data["targets"] == []


def test_FR_AR_02_found_is_one_fsrs_review_equal_to_py_fsrs(ja_items, client_for):
    me = learner()
    client = client_for(me.user_id)
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    detections((CAT, 0.9))
    post_frame(client)  # the camera sees the cat

    response = client.post(result_url(card.pk), {"outcome": "found"}, format="json")

    assert response.status_code == 201
    assert response.data["rating"] == int(fsrs.Rating.Good) and response.data["source"] == "ar"
    logs = ReviewLog.objects.filter(card=card)
    assert logs.count() == 1 and logs.get().source == ReviewLog.Source.AR
    stored = Card.objects.get(pk=card.pk)
    reference = fsrs.Card(card_id=card.pk, due=card.due)
    scheduler = fsrs.Scheduler(desired_retention=0.9, enable_fuzzing=False)
    reference, _ = scheduler.review_card(reference, fsrs.Rating.Good, stored.last_review)
    assert stored.state == int(reference.state)
    assert stored.step == reference.step
    assert stored.due == reference.due
    assert stored.stability == pytest.approx(reference.stability)
    assert stored.difficulty == pytest.approx(reference.difficulty)


@pytest.mark.parametrize(
    "outcome, rating",
    [("found_after_hint", fsrs.Rating.Hard), ("gave_up", fsrs.Rating.Again)],
)
def test_FR_AR_02_outcome_mapping(ja_items, client_for, outcome, rating):
    me = learner()
    client = client_for(me.user_id)
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    detections((CAT, 0.9))
    post_frame(client)
    response = client.post(result_url(card.pk), {"outcome": outcome}, format="json")
    assert response.data["rating"] == int(rating)
    assert ReviewLog.objects.filter(card=card, source="ar").count() == 1


def test_FR_AR_02_skip_records_no_review(ja_items, client_for):
    me = learner()
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    before = Card.objects.get(pk=card.pk)
    response = client_for(me.user_id).post(result_url(card.pk), {"outcome": "skip"}, format="json")
    assert response.status_code == 200 and response.data == {"reviewed": False}
    assert not ReviewLog.objects.exists()
    assert Card.objects.get(pk=card.pk).due == before.due


def test_FR_AR_02_found_without_a_recent_detection_is_409(ja_items, client_for):
    me = learner()
    client = client_for(me.user_id)
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    assert client.post(result_url(card.pk), {"outcome": "found"}, format="json").status_code == 409

    detections((CUP, 0.9))  # the camera sees a cup, not the cat
    post_frame(client)
    assert client.post(result_url(card.pk), {"outcome": "found"}, format="json").status_code == 409

    services.remember_seen(me.user_id, {"cat"}, now=0)  # seen, but long ago
    assert not services.seen_recently(me.user_id, {"cat"})
    assert not ReviewLog.objects.exists()


def test_FR_AR_02_another_learners_detection_does_not_count(ja_items, client_for):
    me, other = learner(), learner()
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    detections((CAT, 0.9))
    post_frame(client_for(other.user_id))
    response = client_for(me.user_id).post(result_url(card.pk), {"outcome": "found"}, format="json")
    assert response.status_code == 409


def test_FR_AR_02_other_users_card_is_404(ja_items, client_for):
    me, other = learner(), learner()
    theirs = Card.objects.create(user=other, item=ja_items["cat"], step=0, due=timezone.now())
    detections((CAT, 0.9))
    post_frame(client_for(me.user_id))
    for outcome in ("found", "gave_up", "skip"):
        response = client_for(me.user_id).post(
            result_url(theirs.pk), {"outcome": outcome}, format="json"
        )
        assert response.status_code == 404
    assert not ReviewLog.objects.exists()


def test_FR_AR_02_unmapped_card_is_404(ja_items, client_for):
    me = learner()
    card = Card.objects.create(user=me, item=bank("N5", "水|みず"), step=0, due=timezone.now())
    response = client_for(me.user_id).post(
        result_url(card.pk), {"outcome": "gave_up"}, format="json"
    )
    assert response.status_code == 404


def test_FR_AR_02_resent_result_is_applied_once(ja_items, client_for):
    me = learner()
    client = client_for(me.user_id)
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    detections((CAT, 0.9))
    post_frame(client)
    body = {"outcome": "found", "client_review_id": str(uuid.uuid4())}
    first = client.post(result_url(card.pk), body, format="json")
    cache.clear()  # even after the detection window has passed
    second = client.post(result_url(card.pk), body, format="json")
    assert first.data["review_id"] == second.data["review_id"]
    assert ReviewLog.objects.filter(card=card).count() == 1


def test_FR_AR_02_normal_reviews_keep_source_review(ja_items, client_for):
    me = learner()
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    client_for(me.user_id).post("/api/reviews/", {"card_id": card.pk, "rating": 3}, format="json")
    assert ReviewLog.objects.get(card=card).source == ReviewLog.Source.REVIEW


# --- FR-AR-03: Say it to catch it -----------------------------------------------------------


def recording():
    return SimpleUploadedFile("say.m4a", b"fake-aac-bytes", content_type="audio/mp4")


def test_FR_AR_03_saying_the_word_is_scored_and_stored_as_kind_ar(ja_items, client_for, fake_asr):
    me = learner()
    fake_asr.text = "猫"
    response = client_for(me.user_id).post(
        say_url(ja_items["cat"].pk), {"audio": recording()}, format="multipart"
    )
    assert response.status_code == 201
    assert response.data["score"] == 100 and response.data["item"]["expression"] == "猫"
    attempt = VoiceAttempt.objects.get(user=me)
    assert attempt.kind == VoiceAttempt.Kind.AR
    assert attempt.reference_text == "猫" and attempt.transcript == "猫"
    assert attempt.decode_ms is not None and attempt.asr_ms is not None
    assert attempt.server_ms is not None and attempt.audio_retained is False
    assert fake_asr.languages[-1] == "ja"


def test_FR_AR_03_kana_reading_counts_for_japanese(ja_items, client_for, fake_asr):
    fake_asr.text = "ねこ"
    response = client_for(learner().user_id).post(
        say_url(ja_items["cat"].pk), {"audio": recording()}, format="multipart"
    )
    assert response.data["score"] == 100  # same kana-normalised scoring as FR-VOICE-03


def test_FR_AR_03_chinese_uses_zh_asr_and_pinyin_scoring(client_for, fake_asr):
    cat = bank("H1", "猫|māo")
    zh = learner("zh", "H1")
    fake_asr.text = "毛"  # same toneless pinyin (mao) as 猫
    response = client_for(zh.user_id).post(
        say_url(cat.pk), {"audio": recording()}, format="multipart"
    )
    assert response.status_code == 201 and response.data["score"] == 100
    assert fake_asr.languages[-1] == "zh"


def test_FR_AR_03_korean_is_not_offered(client_for):
    bus = bank("K1", "버스|beoseu")
    ko = learner("ko", "K1")
    response = client_for(ko.user_id).post(
        say_url(bus.pk), {"audio": recording()}, format="multipart"
    )
    assert response.status_code == 400 and response.data["code"] == "language_unsupported"
    assert not VoiceAttempt.objects.exists()


def test_FR_AR_03_removed_by_delete_voice_data(ja_items, client_for, fake_asr):
    me = learner()
    client = client_for(me.user_id)
    client.post(say_url(ja_items["cat"].pk), {"audio": recording()}, format="multipart")
    assert VoiceAttempt.objects.filter(user=me, kind="ar").exists()
    assert client.delete("/api/me/voice-data/").status_code in (200, 204)
    assert not VoiceAttempt.objects.filter(user=me).exists()


def test_FR_AR_03_needs_speech_input(ja_items, client_for, settings):
    settings.VOICE_ASR_ENABLED = False
    response = client_for(learner().user_id).post(
        say_url(ja_items["cat"].pk), {"audio": recording()}, format="multipart"
    )
    assert response.status_code == 503


# --- NFR-PRIV-02: frames are never stored ---------------------------------------------------


def _files_containing(root: Path, marker: bytes, since: float) -> list[Path]:
    hits = []
    for path in root.rglob("*"):
        try:
            if path.is_file() and path.stat().st_mtime >= since and marker in path.read_bytes():
                hits.append(path)
        except OSError:
            continue
    return hits


def test_NFR_PRIV_02_frame_bytes_are_not_in_any_table_log_cache_or_file(
    ja_items, client_for, caplog, settings, tmp_path
):
    import time

    settings.MEDIA_ROOT = str(tmp_path / "media")
    marker = f"FRAME-{uuid.uuid4().hex}".encode()
    me = learner()
    client = client_for(me.user_id)
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    detections((CAT, 0.9))
    started = time.time() - 1
    caplog.set_level(logging.DEBUG)

    response = post_frame(client, jpeg(marker))
    client.post(result_url(card.pk), {"outcome": "found"}, format="json")
    assert response.status_code == 200
    assert engines.detector().frame_lengths  # the detector did receive the frame

    text = marker.decode()
    for model in apps.get_models():
        for row in model.objects.all():
            assert text not in json.dumps(model_to_dict(row), default=str), model.__name__
    assert text not in caplog.text
    for key in list(cache._cache):  # local-memory cache: pickled values
        assert marker not in cache._cache[key]
    assert not _files_containing(Path(tempfile.gettempdir()), marker, started)
    assert not _files_containing(Path(settings.BASE_DIR), marker, started)
    assert not _files_containing(tmp_path, marker, started)


def test_NFR_PRIV_02_frame_over_500_kb_is_413_before_parsing(ja_items, client_for):
    big = SimpleUploadedFile(
        "big.jpg", b"\xff\xd8\xff" + b"\x00" * 600_000, content_type="image/jpeg"
    )
    response = post_frame(client_for(learner().user_id), big)
    assert response.status_code == 413 and response.data["code"] == "frame_too_large"
    assert engines.detector().frame_lengths == []


def test_NFR_PRIV_02_frame_just_over_the_limit_inside_the_form_overhead_is_413(
    ja_items, client_for, settings
):
    settings.AR_MAX_FRAME_BYTES = 1_000
    frame = SimpleUploadedFile(
        "f.jpg", b"\xff\xd8\xff" + b"\x00" * 1_000, content_type="image/jpeg"
    )
    response = post_frame(client_for(learner().user_id), frame)
    assert response.status_code == 413
    assert engines.detector().frame_lengths == []


def test_NFR_PRIV_02_frames_are_rate_limited_per_learner(ja_items, client_for, settings):
    settings.AR_RATE = "3/min"
    me, other = learner(), learner()
    mine = client_for(me.user_id)
    codes = [post_frame(mine).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    assert post_frame(client_for(other.user_id)).status_code == 200  # separate budget


def test_NFR_PRIV_02_ar_off_returns_503_everywhere(ja_items, client_for, settings):
    settings.VISION_AR_ENABLED = False
    settings.AR_ON_DEVICE = False  # all camera AR off (ADR-030 adds the on-device switch)
    me = learner()
    client = client_for(me.user_id)
    card = Card.objects.create(user=me, item=ja_items["cat"], step=0, due=timezone.now())
    responses = [
        post_frame(client),
        client.post(CARDS, {"item_id": ja_items["cat"].pk}, format="json"),
        client.get(HUNT),
        client.post(result_url(card.pk), {"outcome": "gave_up"}, format="json"),
        client.post(say_url(ja_items["cat"].pk), {"audio": recording()}, format="multipart"),
    ]
    assert [r.status_code for r in responses] == [503] * 5
    assert all(r.data["code"] == "ar_unavailable" for r in responses)
    assert engines.detector().frame_lengths == []
    assert not ReviewLog.objects.exists() and not VoiceAttempt.objects.exists()


def test_NFR_PRIV_02_features_report_ar_and_say_languages(client_for, settings):
    client = client_for(learner().user_id)
    data = client.get("/api/features/").data
    assert data["ar"] is True and data["ar_say_languages"] == ["ja", "zh"]
    assert data["ar_on_device"] is True  # ADR-030
    settings.VISION_AR_ENABLED = False
    settings.VOICE_ASR_ENABLED = False
    data = client.get("/api/features/").data
    assert data["ar"] is False and data["ar_say_languages"] == []


# --- Service detector engine (HTTP mocked) --------------------------------------------------


class FakeResponse:
    def __init__(self, status_code, payload=None):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def test_FR_AR_01_service_detector_posts_jpeg_to_localhost(monkeypatch, settings):
    import requests

    settings.VISION_URL = "http://127.0.0.1:8003/"
    calls = []

    def post(url, data=None, headers=None, timeout=None):
        calls.append((url, len(data), headers, timeout))
        return FakeResponse(200, {"width": 1, "height": 1, "detections": []})

    monkeypatch.setattr(requests, "post", post)
    assert engines.ServiceDetector().detect(b"\xff\xd8\xff")["detections"] == []
    assert calls == [("http://127.0.0.1:8003/detect", 3, {"Content-Type": "image/jpeg"}, 10)]

    monkeypatch.setattr(requests, "post", lambda *a, **k: FakeResponse(422))
    with pytest.raises(engines.FrameError):
        engines.ServiceDetector().detect(b"x")

    def down(*a, **k):
        raise requests.ConnectionError("refused")

    monkeypatch.setattr(requests, "post", down)
    with pytest.raises(engines.DetectorUnavailable):
        engines.ServiceDetector().detect(b"x")


def test_FR_AR_01_frames_stay_in_memory():
    """Frames (<= 500 KB) are below Django's in-memory upload limit, so no temp file is made."""
    assert settings.AR_MAX_FRAME_BYTES + 16 * 1024 < settings.FILE_UPLOAD_MAX_MEMORY_SIZE


@pytest.mark.skipif(
    not os.environ.get("AR_LIVE_VISION_URL"),
    reason="live check: needs services/vision running (set AR_LIVE_VISION_URL, AR_LIVE_FRAME)",
)
def test_FR_AR_01_live_round_trip_through_the_vision_service(ja_items, client_for, settings):
    """Manual integration check: a real JPEG through Django to the running WebAssembly detector."""
    settings.VISION_DETECTOR = "ar.engines.ServiceDetector"
    settings.VISION_URL = os.environ["AR_LIVE_VISION_URL"]
    engines.reset()
    frame = Path(os.environ["AR_LIVE_FRAME"]).read_bytes()
    upload = SimpleUploadedFile("frame.jpg", frame, content_type="image/jpeg")

    response = post_frame(client_for(learner().user_id), upload)

    assert response.status_code == 200, response.data
    assert response.data["model"].startswith("onnxruntime-web-wasm:")
    assert response.data["timings"]["infer_ms"] >= 0
    print("live:", len(frame), "bytes", response.data["model"], response.data["timings"])


# --- ADR-030: on-device detection gets the word list once -------------------------------------

VOCAB = "/api/ar/vocabulary/"


def test_FR_AR_01_vocabulary_names_every_seeded_object_but_never_people(ja_items, client_for):
    bank("N5", "人|ひと")
    me = learner()
    data = client_for(me.user_id).get(VOCAB).data
    assert data["language"] == "ja"
    by_concept = {w["concept"]: w for w in data["words"]}
    assert set(by_concept) == {"cat", "cup"}  # people are never labelled in the live view
    cat = by_concept["cat"]
    assert cat["class_id"] == CAT and cat["english"] == "cat" and "cat" in cat["names"]
    assert cat["item"]["expression"] == "猫" and cat["status"] == "new" and cat["card_id"] is None


def test_FR_AR_01_vocabulary_shows_the_learners_own_card_status(ja_items, client_for):
    me = learner()
    client = client_for(me.user_id)
    client.post("/api/ar/cards/", {"item_id": ja_items["cup"].pk}, format="json")
    cup = next(w for w in client.get(VOCAB).data["words"] if w["concept"] == "cup")
    assert cup["card_id"] is not None and cup["status"] == "learning"
    # Another learner's view is unaffected.
    other = next(
        w for w in client_for(learner().user_id).get(VOCAB).data["words"] if w["concept"] == "cup"
    )
    assert other["card_id"] is None and other["status"] == "new"


def test_FR_AR_01_vocabulary_works_on_device_without_the_server_detector(
    ja_items, client_for, settings
):
    settings.VISION_AR_ENABLED = False
    settings.AR_ON_DEVICE = True
    client = client_for(learner().user_id)
    assert client.get(VOCAB).status_code == 200
    assert client.post(
        "/api/ar/cards/", {"item_id": ja_items["cat"].pk}, format="json"
    ).status_code in (200, 201)
    assert post_frame(client).status_code == 503  # the server detector itself stays off


def test_FR_AR_01_vocabulary_is_off_when_all_ar_is_off(ja_items, client_for, settings):
    settings.VISION_AR_ENABLED = False
    settings.AR_ON_DEVICE = False
    assert client_for(learner().user_id).get(VOCAB).status_code == 503


# Every class the on-device model (EfficientDet-Lite2, COCO labels.txt) can report; one per line.
MEDIAPIPE_LABELS = """person bicycle car motorcycle airplane bus train truck boat
traffic light,fire hydrant,stop sign,parking meter
bench bird cat dog horse sheep cow elephant bear zebra giraffe backpack umbrella handbag tie
suitcase frisbee skis snowboard
sports ball,kite,baseball bat,baseball glove,skateboard,surfboard,tennis racket,bottle,wine glass
cup fork knife spoon bowl banana apple sandwich orange broccoli carrot
hot dog,pizza,donut,cake,chair,couch,potted plant,bed,dining table,toilet,tv,laptop,mouse,remote
keyboard,cell phone,microwave,oven,toaster,sink,refrigerator,book,clock,vase,scissors,teddy bear
hair drier,toothbrush"""


def _labels():
    for line in MEDIAPIPE_LABELS.splitlines():
        yield from (line.split(",") if "," in line else line.split())


def test_FR_AR_01_every_on_device_label_has_a_concept():
    labels = list(_labels())
    assert len(labels) == 80 == len(set(labels))
    aliases = {
        services._alias(n)
        for c in content.concepts().values()
        if "coco" in c
        for n in [c["id"], c.get("en", ""), *c.get("names", [])]
    }
    assert [label for label in labels if label not in aliases] == []

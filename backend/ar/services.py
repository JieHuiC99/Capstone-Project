"""Camera AR: Look & label, What's this?, Lotl's hunt, Say it (FR-AR-01..04; ADR-016, ADR-017).

Everything is computed from the caller's own rows. A camera frame is passed to the detector
and then dropped: it is never written to disk, the database, the cache or a log (NFR-PRIV-02).
The only thing remembered is which concepts were seen, and when (for 30 s), so a hunt "found"
can be checked against what the camera actually saw.
"""

import time
from dataclasses import dataclass
from datetime import datetime

import fsrs
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from accounts.models import Profile
from core import languages
from learning.models import Card, Item, ReviewLog
from learning.scheduling import apply_rating, scheduler_for, to_fsrs
from voice import engines as voice_engines
from voice.models import VoiceAttempt
from voice.services import _models_used, _recognise

from . import engines, mapping
from .models import ArFrame

KNOWN_STABILITY_DAYS = 21  # Anki's "mature" interval: a card this stable counts as known
HUNT_SIZE = 5
CANDIDATES = 3  # "What's this?" shows the best match plus two "or maybe" alternatives

# Hunt outcome -> FSRS rating (developer's mapping, 23 Nov). Skip records no review: the
# detector may simply have missed an object that was there (bad light, odd angle).
OUTCOMES = {
    "found": fsrs.Rating.Good,
    "found_after_hint": fsrs.Rating.Hard,
    "gave_up": fsrs.Rating.Again,
    "skip": None,
}


class NotSeen(Exception):
    """A hunt target was reported found, but the camera has not seen it recently."""


class LanguageUnsupported(Exception):
    """Say it is not offered for this language (no speech input for it yet, L-27)."""


def status_of(card: Card | None) -> str:
    """new (no card) / learning / known, for a tag's chip (FR-AR-01)."""
    if card is None:
        return "new"
    if card.state == Card.State.REVIEW and card.stability >= KNOWN_STABILITY_DAYS:
        return "known"
    return "learning"


def item_json(item: Item, concept: str | None = None) -> dict:
    """The word as the app shows it: word, reading, meaning, the English term for the object,
    the language, and whether it is an exam-course word or an "Around me" extra (FR-AR-01)."""
    code = languages.language_of_level(item.level)
    if concept is None:
        concept = item.content.get("concept") or min(mapping.concepts_of(code, item), default=None)
    return {
        "id": item.pk,
        "expression": item.content.get("expression", ""),
        "reading": item.content.get("reading", ""),
        "meaning": item.content.get("meaning", ""),
        "english": mapping.english(concept) if concept else "",
        "concept": concept or "",
        "language": languages.get(code).name,
        "level": item.level,
        "source": "around_me" if item.kind == Item.Kind.OBJECT else "course",
    }


def _seen_key(user_id) -> str:
    return f"ar:seen:{user_id}"


def remember_seen(user_id, concepts: set[str], now: float | None = None) -> None:
    """Remember for AR_SEEN_SECONDS which concepts this learner's camera just saw."""
    now = now if now is not None else time.time()
    window = settings.AR_SEEN_SECONDS
    seen = {c: t for c, t in (cache.get(_seen_key(user_id)) or {}).items() if now - t <= window}
    seen.update(dict.fromkeys(concepts, now))
    cache.set(_seen_key(user_id), seen, timeout=window)


def seen_recently(user_id, concepts: set[str], now: float | None = None) -> bool:
    now = now if now is not None else time.time()
    seen = cache.get(_seen_key(user_id)) or {}
    return any(now - seen.get(c, -1e12) <= settings.AR_SEEN_SECONDS for c in concepts)


def recognition_cards(profile: Profile, items) -> dict[int, Card]:
    """The caller's own recognition card per item id (only their rows, ADR-001)."""
    cards = Card.objects.filter(
        user=profile, item__in=list(items), template=Card.Template.RECOGNITION
    )
    return {card.item_id: card for card in cards}


def report_previous(profile: Profile, frame_id: int | None, client_ms: int | None) -> None:
    """Store the phone's round trip for its previous frame (only the caller's own row)."""
    if frame_id and client_ms is not None:
        ArFrame.objects.filter(pk=frame_id, user=profile, client_total_ms__isnull=True).update(
            client_total_ms=client_ms
        )


def _timings(result: dict, started: float) -> dict:
    timings = {k: int(v) for k, v in result.get("timings", {}).items() if k.endswith("_ms")}
    timings["server_ms"] = round((time.perf_counter() - started) * 1000)
    return timings


def _record(profile, kind: str, result: dict, timings: dict, count: int, device) -> ArFrame:
    """Timings only (NFR-PERF-04); nothing derived from the picture is stored (NFR-PRIV-02)."""
    return ArFrame.objects.create(
        user=profile,
        kind=kind,
        decode_ms=timings.get("decode_ms"),
        infer_ms=timings.get("infer_ms"),
        server_ms=timings["server_ms"],
        tag_count=count,
        model=str(result.get("model", ""))[:80],
        device=device or {},
    )


def detect(profile: Profile, frame: bytes, device: dict | None = None) -> dict:
    """Detect objects in one frame and return tags for the mapped ones (FR-AR-01)."""
    started = time.perf_counter()
    result = engines.detector().detect(frame)  # the frame is not kept after this (NFR-PRIV-02)
    # A detection names a COCO class (laptop detector) or a concept (vision model, any of the
    # course's objects); both become a concept with the course's word for it.
    by_concept = mapping.items_by_concept(profile.target_language)
    concept_of = mapping.coco_concepts()
    hits = []
    for d in result.get("detections", []):
        concept = d.get("concept") or concept_of.get(d.get("class_id"))
        if d.get("score", 0) >= settings.AR_MIN_SCORE and concept in by_concept:
            hits.append((d, concept))
    cards = recognition_cards(profile, {by_concept[c] for _, c in hits})
    remember_seen(profile.user_id, {c for _, c in hits})
    tags = []
    for d, concept in hits:
        item = by_concept[concept]
        card = cards.get(item.pk)
        tags.append(
            {
                "class_id": d.get("class_id", -1),
                "concept": concept,
                "english": mapping.english(concept),
                "score": round(float(d["score"]), 3),
                "box": [int(v) for v in d["box"]],
                "item": item_json(item, concept),
                "status": status_of(card),
                "card_id": card.pk if card else None,
            }
        )
    timings = _timings(result, started)
    record = _record(profile, ArFrame.Kind.DETECT, result, timings, len(tags), device)
    return {
        "frame_id": record.pk,
        "width": result.get("width"),
        "height": result.get("height"),
        "model": result.get("model", ""),
        "tags": tags,
        "timings": timings,
    }


def _alias(name: str) -> str:
    return " ".join(name.lower().replace("_", " ").split())


def vocabulary(profile: Profile) -> dict:
    """Every object the on-device detector can name, with its word for this learner (ADR-030).

    The browser detects objects itself (no frame leaves the device); this list turns a detected
    class into the word, its card status and the names the detector may use for it. People are
    left out: the live view never labels them (busy rooms, privacy).
    """
    from core.languages import content

    by_class = mapping.items_by_class(profile.target_language)
    concept_of = mapping.coco_concepts()
    cards = recognition_cards(profile, set(by_class.values()))
    concepts = content.concepts()
    words = []
    for class_id, item in sorted(by_class.items()):
        concept = concept_of[class_id]
        if concept == "person":
            continue
        meta = concepts.get(concept, {})
        names = {_alias(n) for n in [concept, meta.get("en", ""), *meta.get("names", [])] if n}
        card = cards.get(item.pk)
        words.append(
            {
                "class_id": class_id,
                "concept": concept,
                "english": mapping.english(concept),
                "names": sorted(names),
                "item": item_json(item, concept),
                "status": status_of(card),
                "card_id": card.pk if card else None,
            }
        )
    return {"language": profile.target_language, "words": words}


def identify(profile: Profile, frame: bytes, crop: dict | None, device: dict | None = None) -> dict:
    """What's this? (FR-AR-04): the best matching words for the chosen spot.

    The vision service ranks every concept with CLIP; concepts with no word in the learner's
    language are dropped and the top CANDIDATES come back with the caller's own card states.
    The frame is not kept (NFR-PRIV-02); only the timings are stored (ArFrame kind identify).
    """
    started = time.perf_counter()
    result = engines.detector().identify(frame, crop)
    by_concept = mapping.items_by_concept(profile.target_language)
    ranked = [c for c in result.get("concepts", []) if c.get("id") in by_concept][:CANDIDATES]
    cards = recognition_cards(profile, {by_concept[c["id"]] for c in ranked})
    if ranked:
        remember_seen(profile.user_id, {ranked[0]["id"]})  # the best match counts for the hunt
    candidates = []
    for c in ranked:
        item = by_concept[c["id"]]
        card = cards.get(item.pk)
        candidates.append(
            {
                "concept": c["id"],
                "english": mapping.english(c["id"]),
                "score": round(float(c["score"]), 3),
                "loose": mapping.is_loose(profile.target_language, c["id"]),
                "item": item_json(item, c["id"]),
                "status": status_of(card),
                "card_id": card.pk if card else None,
            }
        )
    timings = _timings(result, started)
    record = _record(profile, ArFrame.Kind.IDENTIFY, result, timings, len(candidates), device)
    return {
        "frame_id": record.pk,
        "model": result.get("model", ""),
        "candidates": candidates,
        "timings": timings,
    }


def mapped_item(profile: Profile, item_id: int) -> Item:
    """The item if it is one of this language's AR words; else Item.DoesNotExist (404)."""
    for item in mapping.items_by_concept(profile.target_language).values():
        if item.pk == item_id:
            return item
    raise Item.DoesNotExist


@dataclass(frozen=True)
class Target:
    card: Card
    reason: str  # "due" or "at_risk"
    recall: float | None


def hunt_targets(profile: Profile, now: datetime | None = None, size: int = HUNT_SIZE):
    """Objects for Lotl's hunt: the caller's due, then least-remembered, AR words (FR-AR-02)."""
    now = now or timezone.now()
    items = {item.pk: item for item in mapping.items_by_concept(profile.target_language).values()}
    cards = [
        card
        for card in recognition_cards(profile, items.values()).values()
        if not card.suspended and not (card.buried_until and card.buried_until > now)
    ]
    scheduler = scheduler_for(profile)

    def recall(card: Card) -> float | None:
        if not card.last_review:
            return None
        return scheduler.get_card_retrievability(to_fsrs(card), now)

    due = sorted((c for c in cards if c.due <= now), key=lambda c: c.due)
    rest = [(recall(c), c) for c in cards if c.due > now and c.last_review]
    at_risk = [c for _, c in sorted(rest, key=lambda x: x[0])]
    targets = [Target(c, "due", recall(c)) for c in due]
    targets += [Target(c, "at_risk", recall(c)) for c in at_risk]
    return targets[:size]


def hunt_result(
    profile: Profile, card_id: int, outcome: str, client_review_id=None, now=None
) -> ReviewLog | None:
    """Apply a hunt outcome as one FSRS review with source "ar" (FR-AR-02).

    Raises Card.DoesNotExist (404) for another learner's card or a card that is not an AR
    word in this language, and NotSeen (409) when "found" was reported but the camera (live
    tags or What's this?) has not seen the object in the last AR_SEEN_SECONDS. "skip" changes
    nothing.
    """
    card = Card.objects.select_related("item").get(
        pk=card_id, user=profile, template=Card.Template.RECOGNITION
    )
    try:
        mapped_item(profile, card.item_id)
    except Item.DoesNotExist:
        raise Card.DoesNotExist from None
    rating = OUTCOMES[outcome]
    if rating is None:
        return None
    if client_review_id:  # a resent result returns the earlier log (FR-FSRS-05)
        done = ReviewLog.objects.filter(user=profile, client_review_id=client_review_id).first()
        if done:
            return done
    if outcome != "gave_up":
        concepts = mapping.concepts_of(profile.target_language, card.item)
        if not seen_recently(profile.user_id, concepts):
            raise NotSeen
    _, log = apply_rating(
        user_id=profile.user_id,
        card_id=card.pk,
        rating=int(rating),
        now=now,
        client_review_id=client_review_id,
        source=ReviewLog.Source.AR,
    )
    return log


def say(profile: Profile, item: Item, data: bytes, device: dict):
    """Score the learner saying a hidden AR word (FR-AR-03), like FR-VOICE-03.

    Uses the pack's own scoring (kana CER for Japanese, toneless-pinyin CER for Chinese) and
    stores a voice attempt of kind "ar"; "Delete voice data" removes it (FR-PRIV-01).
    """
    language = languages.language_of_level(item.level)
    if language not in settings.AR_SAY_LANGUAGES:
        raise LanguageUnsupported
    started = time.perf_counter()
    reference = item.content.get("expression", "")
    transcript, timings = _recognise(data, voice_engines.asr_language(item.level))
    result = languages.for_level(item.level).feedback(reference, transcript)
    attempt = VoiceAttempt.objects.create(
        user=profile,
        kind=VoiceAttempt.Kind.AR,
        reference_text=reference,
        transcript=transcript,
        cer=round(result.cer, 4),
        score=result.score,
        server_ms=round((time.perf_counter() - started) * 1000),
        model_versions=_models_used(),
        device=device,
        **timings,
    )
    return attempt, result

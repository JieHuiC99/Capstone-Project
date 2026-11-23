"""Content of the extra language packs, read from ``backend/content/<code>/`` (ADR-011).

Japanese content keeps its original places (``learning/data``, ``cert/data`` ...). Every
other language keeps all of its content in one folder, so adding a language is adding a
folder plus a pack module:

* ``meta.json``         source and licence for the vocabulary (FR-CONT-01 provenance)
* ``vocab.csv``         expression, reading (romanisation), meaning, pos, level
* ``alphabet.json``     letters for the alphabet lessons (same shape as kana.json)
* ``lessons.json``      alphabet lessons (same shape as kana_lessons.json)
* ``sentences.json``    voice-practice sentences
* ``questions.json``    mock-test grammar and free-text questions
* ``scenarios/*.json``  roleplay scripts (validated like the Japanese ones)
* ``ar_objects.json``   camera AR: detector class -> vocabulary item key (ADR-016; also ja)
"""

import csv
import json
from functools import cache
from pathlib import Path

from django.conf import settings

ROOT = Path(settings.BASE_DIR) / "content"


def folder(code: str) -> Path:
    return ROOT / code


def codes() -> list[str]:
    """Languages that have a content folder."""
    return sorted(p.name for p in ROOT.iterdir() if p.is_dir()) if ROOT.exists() else []


def _json(code: str, name: str) -> dict | None:
    path = folder(code) / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def meta(code: str) -> dict:
    return _json(code, "meta.json") or {"source": "", "licence": ""}


def vocabulary(code: str) -> list[dict]:
    path = folder(code) / "vocab.csv"
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def alphabet(code: str) -> dict | None:
    return _json(code, "alphabet.json")


def ar_objects(code: str) -> dict:
    """Camera-AR mapping {class_id: {key, loose?}} for a language (FR-AR-01); {} if none."""
    data = _json(code, "ar_objects.json") or {}
    return {int(k): v for k, v in data.get("map", {}).items()}


def sentences(code: str) -> dict | None:
    return _json(code, "sentences.json")


def scenarios(code: str) -> list[dict]:
    directory = folder(code) / "scenarios"
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(directory.glob("*.json"))]


@cache
def questions() -> dict[str, list[dict]]:
    """Mock-test questions of every content pack, merged by kind."""
    out: dict[str, list[dict]] = {"grammar": [], "free_text": []}
    for code in codes():
        data = _json(code, "questions.json") or {}
        for kind in out:
            out[kind] += data.get(kind, [])
    return out


@cache
def lessons() -> list[dict]:
    """Alphabet lessons of every content pack, each tagged with its language."""
    out = []
    for code in codes():
        data = _json(code, "lessons.json") or {"lessons": []}
        out += [{**lesson, "language": code} for lesson in data["lessons"]]
    return out

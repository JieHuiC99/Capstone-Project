"""Build the curriculum word lists (FR-CHAT-06) from downloaded community lists.

Writes ``backend/content/<code>/curriculum/<level>.json`` and ``beyond.json`` for Japanese
(JLPT), Mandarin (HSK 3.0, 2026 syllabus) and English (CEFR-J). The hand-written part of
each curriculum (grammar points, allow-list, fallback lines) lives in ``rules.json`` and is
never touched by this script. Sources and licences: ``curriculum/SOURCES.md``.

Download the sources into an empty folder first (they are data, not code):

    elzup/jlpt-word-list   src/n1.csv .. src/n5.csv          (MIT; data CC BY, J. Waller)
    drkameleon/complete-hsk-vocabulary  complete.json         (MIT)
    openlanguageprofiles/olp-en-cefrj   cefrj-vocabulary-profile-1.5.csv  (CEFR-J terms)

Usage (no Django needed):
    python -I scripts/build_curriculum.py --elzup DIR --hsk complete.json --cefrj vocab.csv
"""

import argparse
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "backend" / "content"

# Markers in the JLPT lists: "～円", "結婚 / けっこん (する)", "しまった (かん)".
PAREN = re.compile(r"\s*[(（][^)）]*[)）]\s*")


def _alternatives(value: str) -> list[str]:
    out = []
    for part in value.split(";"):
        part = PAREN.sub("", part).replace("～", "").replace("~", "").strip()
        if part and part not in out:
            out.append(part)
    return out


def _write(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # One word per line: small files and readable diffs when a source is updated.
    words = data.get("vocabulary")
    head = {k: v for k, v in data.items() if k != "vocabulary"}
    text = json.dumps(head, ensure_ascii=False, indent=1)
    if words is not None:
        lines = ",\n".join("  " + json.dumps(w, ensure_ascii=False) for w in words)
        text = text[:-2] + ',\n "vocabulary": [\n' + lines + "\n ]\n}"
    json.loads(text)  # the hand-made layout must still be valid JSON
    path.write_text(text + "\n", encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)} ({len(data.get('vocabulary', []))} words)")


def build_ja(folder: Path, retrieved: str) -> None:
    def rows(name: str) -> list[dict]:
        with (folder / f"{name}.csv").open(encoding="utf-8") as f:
            return [
                {
                    "expression": _alternatives(r["expression"]),
                    "reading": _alternatives(r["reading"]),
                    "meaning": r["meaning"].strip(),
                }
                for r in csv.DictReader(f)
            ]

    source = {
        "id": "elzup-jlpt-word-list",
        "retrieved": retrieved,
        "url": "https://github.com/elzup/jlpt-word-list",
    }
    out = CONTENT / "ja" / "curriculum"
    _write(
        out / "N5.json",
        {
            "certificate": "JLPT",
            "level": "N5",
            "includes": [],
            "source": source,
            # The flashcard list is the N5 inventory; it is not copied (FR-CONT-01).
            "vocabulary_file": "learning/data/n5_vocab.csv",
        },
    )
    _write(
        out / "N4.json",
        {
            "certificate": "JLPT",
            "level": "N4",
            "includes": ["N5"],
            "source": source,
            "vocabulary": rows("n4"),
        },
    )
    beyond = [{**w, "level": level} for level in ("N3", "N2", "N1") for w in rows(level.lower())]
    _write(out / "beyond.json", {"certificate": "JLPT", "source": source, "vocabulary": beyond})


def build_zh(path: Path, retrieved: str) -> None:
    data = json.loads(path.read_text(encoding="utf-8"))
    # "newest-N" = HSK 3.0 levels in the 2026 exam syllabus (first exam 13 Dec 2026).
    # Meanings are left out: they come from CC-CEDICT (CC BY-SA), which this project does not
    # redistribute. Words and pinyin only.
    levels = {f"newest-{n}": f"H{n}" for n in range(1, 8)}
    by_level: dict[str, list[dict]] = {code: [] for code in levels.values()}
    for entry in data:
        found = [levels[x] for x in entry["level"] if x in levels]
        if not found:
            continue
        pinyin = entry["forms"][0]["transcriptions"]["pinyin"] if entry["forms"] else ""
        by_level[min(found)].append(
            {"expression": [entry["simplified"]], "reading": [pinyin] if pinyin else []}
        )
    source = {
        "id": "complete-hsk-vocabulary",
        "retrieved": retrieved,
        "url": "https://github.com/drkameleon/complete-hsk-vocabulary",
        "levels_used": "newest-1 .. newest-7 (HSK 3.0, 2026 syllabus)",
    }
    out = CONTENT / "zh" / "curriculum"
    _write(
        out / "H1.json",
        {
            "certificate": "HSK",
            "level": "H1",
            "includes": [],
            "source": source,
            "vocabulary": by_level["H1"],
        },
    )
    _write(
        out / "H2.json",
        {
            "certificate": "HSK",
            "level": "H2",
            "includes": ["H1"],
            "source": source,
            "vocabulary": by_level["H2"],
        },
    )
    beyond = [{**w, "level": f"H{n}"} for n in range(3, 8) for w in by_level[f"H{n}"]]
    _write(out / "beyond.json", {"certificate": "HSK", "source": source, "vocabulary": beyond})


def build_en(path: Path, retrieved: str) -> None:
    by_level: dict[str, list[dict]] = {"A1": [], "A2": [], "B1": [], "B2": []}
    with path.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            words = [w.strip().lower() for w in r["headword"].split("/") if w.strip()]
            if r["CEFR"] in by_level and words:
                by_level[r["CEFR"]].append({"expression": words, "pos": r["pos"]})
    source = {
        "id": "cefr-j-wordlist-1.5",
        "retrieved": retrieved,
        "url": "https://github.com/openlanguageprofiles/olp-en-cefrj",
    }
    out = CONTENT / "en" / "curriculum"
    _write(
        out / "A1.json",
        {
            "certificate": "CEFR (Cambridge A2 Key)",
            "level": "A1",
            "includes": [],
            "source": source,
            "vocabulary": by_level["A1"],
        },
    )
    _write(
        out / "A2.json",
        {
            "certificate": "CEFR (Cambridge A2 Key)",
            "level": "A2",
            "includes": ["A1"],
            "source": source,
            "vocabulary": by_level["A2"],
        },
    )
    beyond = [{**w, "level": lv} for lv in ("B1", "B2") for w in by_level[lv]]
    _write(out / "beyond.json", {"certificate": "CEFR", "source": source, "vocabulary": beyond})


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--elzup", type=Path, help="folder with n1.csv .. n5.csv")
    parser.add_argument("--hsk", type=Path, help="complete.json")
    parser.add_argument("--cefrj", type=Path, help="cefrj-vocabulary-profile-1.5.csv")
    parser.add_argument("--retrieved", required=True, help="download date, YYYY-MM-DD")
    args = parser.parse_args()
    if args.elzup:
        build_ja(args.elzup, args.retrieved)
    if args.hsk:
        build_zh(args.hsk, args.retrieved)
    if args.cefrj:
        build_en(args.cefrj, args.retrieved)


if __name__ == "__main__":
    main()

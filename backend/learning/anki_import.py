"""Import Anki decks (.apkg) and CSV files as the learner's own cards (FR-FSRS-12, ADR-013).

Pure standard library (Smart App Control, ADR-006): an .apkg is a zip holding an SQLite
collection (``collection.anki21`` or ``collection.anki2``); each note's fields are joined by
the unit separator (0x1F). Field 1 becomes the expression, field 2 the meaning and an optional
field 3 the reading. HTML is stripped; media and scheduling history are not imported (the
cards start fresh in FSRS). The newer zstd-compressed format (``collection.anki21b``) is not
supported, and the learner is told so.
"""

import csv
import io
import re
import sqlite3
import tempfile
import zipfile
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path

MAX_BYTES = 5 * 1024 * 1024
MAX_NOTES = 2000
FIELD_SEPARATOR = "\x1f"


class ImportProblem(ValueError):
    """The file can't be imported; the message is shown to the learner."""


@dataclass(frozen=True)
class Note:
    guid: str
    expression: str
    meaning: str
    reading: str = ""


class _TextOnly(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        if tag in ("br", "div", "p"):
            self.parts.append(" ")


def plain(html: str) -> str:
    parser = _TextOnly()
    parser.feed(html or "")
    text = "".join(parser.parts)
    text = re.sub(r"\[sound:[^\]]*\]", "", text)  # Anki audio references
    return re.sub(r"\s+", " ", text).strip()


def _note(guid: str, fields: list[str]) -> Note | None:
    cleaned = [plain(f) for f in fields]
    if len(cleaned) < 2 or not cleaned[0] or not cleaned[1]:
        return None
    return Note(
        guid=str(guid)[:60],
        expression=cleaned[0][:60],
        meaning=cleaned[1][:200],
        reading=(cleaned[2][:60] if len(cleaned) > 2 else ""),
    )


def read_apkg(data: bytes) -> list[Note]:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise ImportProblem("This is not an Anki package (.apkg).") from exc
    names = set(archive.namelist())
    name = next((n for n in ("collection.anki21", "collection.anki2") if n in names), None)
    if name is None:
        if "collection.anki21b" in names:
            raise ImportProblem(
                "This deck uses Anki's newer compressed format. In Anki, export it with "
                '"Support older Anki versions" ticked, or export as plain text (CSV).'
            )
        raise ImportProblem("No Anki collection found in this file.")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "collection.sqlite"
        path.write_bytes(archive.read(name))
        connection = sqlite3.connect(path)
        try:
            rows = connection.execute("SELECT guid, flds FROM notes LIMIT ?", (MAX_NOTES + 1,))
            notes = [_note(guid, flds.split(FIELD_SEPARATOR)) for guid, flds in rows]
        except sqlite3.DatabaseError as exc:
            raise ImportProblem("The Anki collection could not be read.") from exc
        finally:
            connection.close()
    return _checked(notes)


def read_csv(data: bytes) -> list[Note]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ImportProblem("Save the CSV as UTF-8 and try again.") from exc
    sample = text[:2048]
    delimiter = "\t" if sample.count("\t") > sample.count(",") else ","
    notes = []
    for number, row in enumerate(csv.reader(io.StringIO(text), delimiter=delimiter)):
        if not row or row[0].startswith("#"):
            continue  # Anki's text export starts with "#separator:..." lines
        notes.append(_note(f"csv-{number}", row))
        if len(notes) > MAX_NOTES:
            break
    return _checked(notes)


def _checked(notes: list[Note | None]) -> list[Note]:
    kept = [n for n in notes if n is not None]
    if len(kept) > MAX_NOTES:
        raise ImportProblem(f"At most {MAX_NOTES} notes can be imported at once.")
    if not kept:
        raise ImportProblem("No notes with a front and a back were found.")
    return kept


def read_file(name: str, data: bytes) -> list[Note]:
    if len(data) > MAX_BYTES:
        raise ImportProblem("The file is larger than 5 MB.")
    lower = name.lower()
    if lower.endswith((".apkg", ".colpkg")):
        return read_apkg(data)
    if lower.endswith((".csv", ".txt", ".tsv")):
        return read_csv(data)
    raise ImportProblem("Choose an Anki .apkg file or a .csv/.txt file.")

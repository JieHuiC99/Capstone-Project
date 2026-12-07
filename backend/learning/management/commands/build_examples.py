"""Pick one example sentence per vocabulary word from Tatoeba (FR-CONT-04, 5 Dec feedback).

    python manage.py build_examples ja ko zh en

Developer-only: reads the Tatoeba per-language exports downloaded into ``data/tatoeba/``
(git-ignored, CC BY 2.0 FR) and writes only the chosen sentences, with their Tatoeba ids for
attribution, to ``content/<code>/examples.json``. ``seed_examples`` then puts them on the cards.

A sentence qualifies for a word when it
- contains the word itself (a token or its dictionary form, not just the characters), and
- stays within the word's level by the runtime level checker (Japanese, Chinese, English);
  Korean has no licensed TOPIK list (L-51), so its sentences are only kept short.
Among those, preferred in order: one with an English translation; one in the polite style
the app teaches (です/ます, 해요체/합니다체); a whole sentence rather than a fragment such as
私も。; then the shortest.
"""

import bz2
import csv
import json
import re
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from core import languages
from core.languages import content
from dialogue import level

DATA = Path(settings.BASE_DIR) / "data" / "tatoeba"
TATOEBA = {"ja": "jpn", "ko": "kor", "zh": "cmn", "en": "eng"}
MAX_CHARS = {"ja": 24, "ko": 22, "zh": 16, "en": 50}
# Shorter than this (without the end punctuation) is a fragment, used only if nothing else fits.
MIN_CHARS = {"ja": 6, "ko": 5, "zh": 5, "en": 16}
POLITE = {
    "ja": (
        "です",
        "ます",
        "ました",
        "ません",
        "でした",
        "ましょう",
        "ください",
        "ですか",
        "ますか",
    ),
    "ko": ("요", "니다", "니까"),
}
END_PUNCTUATION = "。．！？!?.、 "
N5_VOCAB = Path(settings.BASE_DIR) / "learning" / "data" / "n5_vocab.csv"


def read_sentences(path: Path) -> dict[int, str]:
    out = {}
    with bz2.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 3:
                out[int(parts[0])] = parts[2]
    return out


def read_links(path: Path) -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    with bz2.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            a, b = line.split("\t")[:2]
            out.setdefault(int(a), []).append(int(b))
    return out


def vocabulary(code: str) -> list[dict]:
    if code == "ja":
        from learning.management.commands import seed_n4

        with N5_VOCAB.open(encoding="utf-8") as f:
            rows = [{**row, "level": "N5"} for row in csv.DictReader(f)]
        n5 = {row["expression"] for row in rows}
        for entry in seed_n4.load():  # the same N4 words seed_n4 makes into cards
            expression = entry["expression"][0]
            if expression not in n5:
                reading = (entry["reading"] or [expression])[0]
                rows.append({"expression": expression, "reading": reading, "level": "N4"})
        return rows
    return content.vocabulary(code)


def words_of(code: str, text: str) -> set[str]:
    """The forms of every word in a sentence that a vocabulary entry may match."""
    if code == "ja":
        from core import japanese

        tokens = japanese.tokenize(text)
        return {t.base for t in tokens} | {t.surface for t in tokens}
    if code == "zh":
        from core.languages import zh

        return set(zh.segment(text))
    if code == "ko":
        from core.languages import ko

        out = set()
        for word, _ in ko.eojeols(text):
            stem, _ = ko.split_particle(word)
            out |= {word, stem}
        return out
    return {w.lower() for w in re.findall(r"[A-Za-z']+", text)}


def preference(text: str, code: str, translated: bool) -> tuple:
    """Sort key: smaller is better (see the module docstring)."""
    body = text.rstrip(END_PUNCTUATION)
    polite = code not in POLITE or body.endswith(POLITE[code])
    return (not translated, not polite, len(body) < MIN_CHARS[code], len(text))


def matches(code: str, row: dict, words: set[str], text: str) -> bool:
    expression = row["expression"]
    if code == "ko" and expression.endswith("다") and len(expression) > 1:
        stem = expression[:-1]  # 가다 -> 가요, 갔어요: any word that starts with the stem
        return any(w.startswith(stem) for w in words)
    if code == "en":
        return expression.lower() in words
    return expression in words


class Command(BaseCommand):
    help = "Choose example sentences from the downloaded Tatoeba exports (developer only)."

    def add_arguments(self, parser):
        parser.add_argument("codes", nargs="+", choices=sorted(TATOEBA))

    def handle(self, *args, codes, **options):
        english = None
        for code in codes:
            name = TATOEBA[code]
            sentences_file = DATA / f"{name}_sentences.tsv.bz2"
            if not sentences_file.exists():
                raise CommandError(f"Download {sentences_file.name} into {DATA} first.")
            sentences = read_sentences(sentences_file)
            translations: dict[int, list[int]] = {}
            if code != "en":
                translations = read_links(DATA / f"{name}-eng_links.tsv.bz2")
                if english is None:
                    english = read_sentences(DATA / "eng_sentences.tsv.bz2")
            chosen = self.choose(code, sentences, translations, english or {})
            out = content.folder(code) / "examples.json"
            out.write_text(
                json.dumps(
                    {
                        "source": "Tatoeba (https://tatoeba.org), sentences and translations "
                        "by Tatoeba contributors; each example keeps its sentence id",
                        "licence": "CC BY 2.0 FR",
                        "examples": chosen,
                    },
                    ensure_ascii=False,
                    indent=1,
                )
                + "\n",
                encoding="utf-8",
            )
            total = len(vocabulary(code))
            self.stdout.write(f"{code}: examples for {len(chosen)} of {total} words -> {out}")

    def choose(self, code, sentences, translations, english) -> dict[str, dict]:
        pack = languages.get(code)
        limit = MAX_CHARS[code]

        def translated(sid: int) -> bool:
            return not translations or any(t in english for t in translations.get(sid, []))

        short = sorted(
            ((sid, text) for sid, text in sentences.items() if len(text) <= limit),
            key=lambda pair: (preference(pair[1], code, translated(pair[0])), pair[0]),
        )
        analysed = [(sid, text, words_of(code, text)) for sid, text in short]
        # word form -> positions in `analysed` (already in preference order)
        index: dict[str, list[int]] = {}
        for i, (_, _, words) in enumerate(analysed):
            for word in words:
                index.setdefault(word, []).append(i)
        chosen = {}
        for row in vocabulary(code):
            expression = row["expression"]
            if code == "ko" and expression.endswith("다") and len(expression) > 1:
                candidates = range(len(analysed))  # verb stems: Korean is small, scan it all
            else:
                key = expression.lower() if code == "en" else expression
                candidates = index.get(key, [])
            for i in candidates:
                sid, text, words = analysed[i]
                if not matches(code, row, words, text):
                    continue
                if code != "ko" and not level.check(text, row["level"], pack).ok:
                    continue
                entry = {"text": text, "id": sid}
                en_id = next((t for t in translations.get(sid, []) if t in english), None)
                if en_id is not None:
                    entry |= {"en": english[en_id], "en_id": en_id}
                chosen[f"{row['expression']}|{row['reading']}"] = entry
                break
        return chosen

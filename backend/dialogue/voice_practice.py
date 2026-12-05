"""Speaking practice as a spoken conversation (FR-VOICE-07, 5 Dec feedback).

Lotl speaks first with a short authored question at the learner's level, then every spoken
reply goes through the normal chat turn (speech recognition, grammar feedback, level-checked
reply). The openers are authored rather than generated so the first line is instant and never
out of level; the Japanese, Chinese and English ones are checked against the lowest level's
word list in the tests (Korean has no licensed TOPIK list, L-51).
"""

import random

from django.utils import timezone

from core import languages

# (opener, English) per language; every line uses only beginner vocabulary.
OPENERS: dict[str, list[tuple[str, str]]] = {
    "ja": [
        ("こんにちは！今日は何をしましたか。", "Hello! What did you do today?"),
        ("こんにちは！好きな食べ物は何ですか。", "Hello! What food do you like?"),
        ("こんにちは！日曜日は何をしますか。", "Hello! What do you do on Sundays?"),
        ("こんにちは！家族は何人ですか。", "Hello! How many people are in your family?"),
    ],
    "ko": [
        ("안녕하세요! 오늘 뭐 했어요?", "Hello! What did you do today?"),
        ("안녕하세요! 좋아하는 음식이 뭐예요?", "Hello! What food do you like?"),
        ("안녕하세요! 주말에 보통 뭐 해요?", "Hello! What do you usually do at the weekend?"),
        ("안녕하세요! 가족이 몇 명이에요?", "Hello! How many people are in your family?"),
    ],
    "zh": [
        ("你好！你今天做了什么？", "Hello! What did you do today?"),
        ("你好！你喜欢吃什么？", "Hello! What do you like to eat?"),
        ("你好！你家有几口人？", "Hello! How many people are in your family?"),
        ("你好！你叫什么名字？", "Hello! What is your name?"),
    ],
    "en": [
        ("Hi! What did you do today?", "Hai! Apa yang anda buat hari ini?"),
        ("Hi! What is your favourite food?", "Hai! Apakah makanan kegemaran anda?"),
        (
            "Hi! What do you like to do at the weekend?",
            "Hai! Apa yang anda suka buat pada hujung minggu?",
        ),
        ("Hi! Tell me about your family.", "Hai! Ceritakan tentang keluarga anda."),
    ],
}


def opening_entry(language: str, rng: random.Random | None = None) -> dict:
    """Lotl's first line of a spoken practice conversation, as a transcript entry."""
    code = language if language in OPENERS else languages.DEFAULT
    text, translation = (rng or random).choice(OPENERS[code])
    pack = languages.get(code)
    return {
        "role": "assistant",
        "text": text,
        "translation": translation,
        "model": "authored",
        "latency_ms": 0,
        "filter": "authored",
        "rejected": [],
        "tokens": pack.tokens(text),
        "created_at": timezone.now().isoformat(),
    }

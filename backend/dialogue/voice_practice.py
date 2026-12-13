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

# 13 Dec: ten topics, so Lotl does not open with the same question every time. Each line is
# (opener, translation) per language; every line uses only beginner vocabulary.
TOPICS = [
    "today",
    "food",
    "weekend",
    "family",
    "hobby",
    "shopping",
    "weather",
    "travel",
    "school_work",
    "drinks",
]

TOPIC_LINES: dict[str, dict[str, tuple[str, str]]] = {
    "ja": {
        "today": ("こんにちは！今日は何をしましたか。", "Hello! What did you do today?"),
        "food": ("好きな食べ物は何ですか。", "What food do you like?"),
        "weekend": ("日曜日は何をしますか。", "What do you do on Sundays?"),
        "family": ("家族は何人ですか。", "How many people are in your family?"),
        "hobby": ("好きなスポーツは何ですか。", "What sport do you like?"),
        "shopping": ("昨日、何を買いましたか。", "What did you buy yesterday?"),
        "weather": ("今日の天気はどうですか。", "How is the weather today?"),
        "travel": ("どこへ行きたいですか。", "Where do you want to go?"),
        "school_work": ("毎日、学校か会社へ行きますか。", "Do you go to school or work every day?"),
        "drinks": ("好きな飲み物は何ですか。", "What drink do you like?"),
    },
    "ko": {
        "today": ("안녕하세요! 오늘 뭐 했어요?", "Hello! What did you do today?"),
        "food": ("좋아하는 음식이 뭐예요?", "What food do you like?"),
        "weekend": ("주말에 보통 뭐 해요?", "What do you usually do at the weekend?"),
        "family": ("가족이 몇 명이에요?", "How many people are in your family?"),
        "hobby": ("좋아하는 운동이 뭐예요?", "What sport do you like?"),
        "shopping": ("어제 뭐 샀어요?", "What did you buy yesterday?"),
        "weather": ("오늘 날씨가 어때요?", "How is the weather today?"),
        "travel": ("어디에 가고 싶어요?", "Where do you want to go?"),
        "school_work": ("학교에 다녀요, 회사에 다녀요?", "Do you go to school or to work?"),
        "drinks": ("뭐 마시는 거 좋아해요?", "What do you like to drink?"),
    },
    "zh": {
        "today": ("你好！你今天做了什么？", "Hello! What did you do today?"),
        "food": ("你喜欢吃什么？", "What do you like to eat?"),
        "weekend": ("你星期天做什么？", "What do you do on Sundays?"),
        "family": ("你家有几口人？", "How many people are in your family?"),
        "hobby": ("你喜欢看电影吗？", "Do you like watching films?"),
        "shopping": ("你昨天买了什么？", "What did you buy yesterday?"),
        "weather": ("今天天气怎么样？", "How is the weather today?"),
        "travel": ("你想去哪儿？", "Where do you want to go?"),
        "school_work": ("你在哪儿工作？", "Where do you work?"),
        "drinks": ("你喜欢喝什么？", "What do you like to drink?"),
    },
    "en": {
        "today": ("Hi! What did you do today?", "Hai! Apa yang anda buat hari ini?"),
        "food": ("What is your favourite food?", "Apakah makanan kegemaran anda?"),
        "weekend": (
            "What do you like to do at the weekend?",
            "Apa yang anda suka buat pada hujung minggu?",
        ),
        "family": ("Tell me about your family.", "Ceritakan tentang keluarga anda."),
        "hobby": ("What sport do you like?", "Sukan apa yang anda suka?"),
        "shopping": ("What did you buy yesterday?", "Apa yang anda beli semalam?"),
        "weather": ("How is the weather today?", "Bagaimana cuaca hari ini?"),
        "travel": ("Where do you want to go?", "Ke mana anda mahu pergi?"),
        "school_work": (
            "Do you go to school or to work?",
            "Adakah anda pergi ke sekolah atau ke tempat kerja?",
        ),
        "drinks": ("What do you like to drink?", "Apa yang anda suka minum?"),
    },
}

# Kept for callers that only need the lines.
OPENERS: dict[str, list[tuple[str, str]]] = {
    code: [lines[t] for t in TOPICS] for code, lines in TOPIC_LINES.items()
}


def next_topic(recent: list[str], rng: random.Random | None = None) -> str:
    """A topic the learner has not had recently: never-used ones first, else the oldest."""
    unused = [t for t in TOPICS if t not in recent]
    if unused:
        return (rng or random).choice(unused)
    # ``recent`` is newest first: the last one in it is the oldest.
    return max(TOPICS, key=lambda t: recent.index(t))


def opening_entry(
    language: str, rng: random.Random | None = None, topic: str | None = None
) -> dict:
    """Lotl's first line of a spoken practice conversation, as a transcript entry."""
    code = language if language in TOPIC_LINES else languages.DEFAULT
    if topic not in TOPICS:
        topic = (rng or random).choice(TOPICS)
    text, translation = TOPIC_LINES[code][topic]
    pack = languages.get(code)
    return {
        "role": "assistant",
        "topic": topic,
        "text": text,
        "translation": translation,
        "model": "authored",
        "latency_ms": 0,
        "filter": "authored",
        "rejected": [],
        "tokens": pack.tokens(text),
        "created_at": timezone.now().isoformat(),
    }

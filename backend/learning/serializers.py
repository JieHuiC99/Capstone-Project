import re

from rest_framework import serializers

from .models import Card, Item, ReviewLog

MAX_REVIEW_DURATION_MS = 10 * 60 * 1000  # longer than 10 minutes is not a real answer time


class CardSerializer(serializers.ModelSerializer):
    expression = serializers.CharField(source="item.content.expression", read_only=True)
    reading = serializers.CharField(source="item.content.reading", read_only=True)
    meaning = serializers.CharField(source="item.content.meaning", read_only=True)
    level = serializers.CharField(source="item.level", read_only=True)
    # FR-CONT-02: kana cards carry the script and an example word for the review card.
    kind = serializers.CharField(source="item.kind", read_only=True)
    kana = serializers.SerializerMethodField()
    # FR-FSRS-06: "Fix the sentence" cards made from the learner's own errors.
    mistake = serializers.SerializerMethodField()
    # FR-FSRS-08: when each rating would bring the card back (only in the review queue).
    preview = serializers.SerializerMethodField()
    # FR-FSRS-13 / FR-READ-01: the context sentence of a mined word (cloze cards).
    sentence = serializers.CharField(source="item.content.sentence", read_only=True, default="")
    # FR-CONT-04: an example sentence from Tatoeba with its English (seed_examples).
    # Letter cards keep an example *word* object under the same key, so only text counts.
    example = serializers.SerializerMethodField()
    example_en = serializers.SerializerMethodField()
    # FR-FSRS-15: the learner's own notes, the deck (0 = course deck) and whether it is editable.
    notes = serializers.CharField(source="item.content.notes", read_only=True, default="")
    deck = serializers.SerializerMethodField()
    own = serializers.SerializerMethodField()

    class Meta:
        model = Card
        fields = [
            "id", "expression", "reading", "meaning", "level", "kind", "kana", "mistake",
            "state", "due", "last_review", "preview", "tags", "lapses", "suspended",
            "template", "sentence", "example", "example_en", "notes", "deck", "own",
        ]  # fmt: skip
        read_only_fields = fields

    def get_example(self, card: Card) -> str:
        value = card.item.content.get("example")
        return value if isinstance(value, str) else ""

    def get_example_en(self, card: Card) -> str:
        if not isinstance(card.item.content.get("example"), str):
            return ""
        return card.item.content.get("example_en") or ""

    def get_deck(self, card: Card) -> int:
        return card.deck_id or 0

    def get_own(self, card: Card) -> bool:
        return card.item.added_by_id is not None and card.item.added_by_id == card.user_id

    def get_mistake(self, card: Card) -> dict | None:
        return _mistake(card)

    def get_kana(self, card: Card) -> dict | None:
        if card.item.kind != Item.Kind.KANA:
            return None
        content = card.item.content
        return {key: content.get(key) for key in ("script", "romaji", "row", "group", "example")}

    def get_preview(self, card: Card) -> dict | None:
        return self.context.get("previews", {}).get(card.id)


def _mistake(card: Card) -> dict | None:
    if card.item.kind != Item.Kind.GRAMMAR or card.item.added_by_id is None:
        return None
    c = card.item.content
    return {k: c.get(k) for k in ("rule", "category", "span", "fix", "start", "end", "origin")}


class ReviewInputSerializer(serializers.Serializer):
    card_id = serializers.IntegerField(min_value=1)
    rating = serializers.ChoiceField(choices=ReviewLog.Rating.choices)
    # Answer time is evaluation data, never a reason to refuse a rating: a card left on screen
    # for over 10 minutes (or a bad clock) is stored as "unknown" (None), see validate_duration_ms.
    duration_ms = serializers.IntegerField(required=False, allow_null=True)

    def validate_duration_ms(self, value: int | None) -> int | None:
        if value is None or value < 0 or value > MAX_REVIEW_DURATION_MS:
            return None
        return value

    # Offline review (FR-FSRS-05): a client-generated id makes a re-sent rating a no-op,
    # and reviewed_at is when the learner actually rated the card while offline.
    client_review_id = serializers.UUIDField(required=False, allow_null=True)
    reviewed_at = serializers.DateTimeField(required=False, allow_null=True)


# The script a word must contain, per language (ADR-011): kana/kanji, Hangul, Han, Latin.
WORD_SCRIPT = {
    "ja": re.compile(r"[぀-ヿ一-鿿]"),
    "ko": re.compile(r"[가-힯ᄀ-ᇿ㄰-㆏]"),
    "zh": re.compile(r"[㐀-䶿一-鿿]"),
    "en": re.compile(r"^[A-Za-z][A-Za-z' -]*$"),
}
KANA_READING = re.compile(r"^[぀-ヿー]*$")


class AddWordSerializer(serializers.Serializer):
    """A word tapped in a conversation or a text (FR-CHAT-03, FR-LANG-05).

    The word must be written in the script of the language being learnt, passed in the
    serializer context as ``language``. Japanese readings are kana.
    """

    expression = serializers.CharField(max_length=60)
    reading = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    meaning = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        language = self.context.get("language", "ja")
        expression = attrs["expression"].strip()
        if not WORD_SCRIPT.get(language, WORD_SCRIPT["ja"]).search(expression):
            raise serializers.ValidationError(
                {"expression": "This word is not in the language you are learning."}
            )
        if language == "ja" and not KANA_READING.match(attrs.get("reading", "")):
            raise serializers.ValidationError({"reading": "Write the reading in kana."})
        attrs["expression"] = expression
        return attrs

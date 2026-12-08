"""Learning content and FSRS revision state (docs/data-model.md, ADR-002)."""

from django.db import models

from accounts.models import Profile


def not_course_kinds() -> list[str]:
    """Item kinds that are not exam-course content: kana are taught by lessons (FR-CONT-03) and
    camera-AR objects are extra words (ADR-017). Neither enters the daily new-card queue or the
    coverage figures."""
    return [Item.Kind.KANA, Item.Kind.OBJECT]


class Item(models.Model):
    """One unit of certification-aligned content, e.g. an N5 vocabulary word."""

    class Kind(models.TextChoices):
        VOCAB = "vocab", "Vocabulary"
        KANJI = "kanji", "Kanji"
        GRAMMAR = "grammar", "Grammar point"
        KANA = "kana", "Kana (hiragana/katakana)"  # FR-CONT-02, beginners
        # Camera AR "Around me" word, beyond the exam list (FR-AR-01/04, ADR-017).
        OBJECT = "object", "Everyday object (camera AR)"

    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.VOCAB)
    level = models.CharField(max_length=2, choices=Profile.Level.choices)
    # Stable natural key used for idempotent seeding, e.g. "会う|あう".
    key = models.CharField(max_length=120)
    # {"expression": "会う", "reading": "あう", "meaning": "to meet, to see"}
    content = models.JSONField()
    # Order in which new cards are introduced (lower first).
    sequence = models.PositiveIntegerField(default=0)
    # Provenance is mandatory: JLPT lists are community-compiled (FR-CONT-01).
    source = models.CharField(max_length=300)
    licence = models.CharField(max_length=200)
    # Set when a learner added a word that is not in the content bank (FR-CHAT-03).
    # Such items belong to that learner only and never enter anyone's new-card queue.
    added_by = models.ForeignKey(
        Profile,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        db_column="added_by",
        related_name="added_items",
    )

    class Meta:
        db_table = "items"
        constraints = [
            models.UniqueConstraint(
                fields=["kind", "level", "key"],
                condition=models.Q(added_by__isnull=True),
                name="items_unique_key",
            ),
            models.UniqueConstraint(
                fields=["added_by", "kind", "key"],
                condition=models.Q(added_by__isnull=False),
                name="items_unique_learner_key",
            ),
        ]
        indexes = [models.Index(fields=["level", "sequence"], name="items_level_sequence_idx")]

    def __str__(self) -> str:
        return f"{self.level} {self.key}"


class Deck(models.Model):
    """A learner's own flashcard deck (FR-FSRS-14, ADR-029), like an Anki deck.

    Cards without a deck belong to the built-in course deck (the certification word list), which
    the API shows as deck 0. Scheduling still uses the language's DeckSettings.
    """

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="user_decks"
    )
    name = models.CharField(max_length=80)
    description = models.CharField(max_length=300, blank=True)
    language = models.CharField(max_length=2, choices=Profile.Language.choices)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "decks"
        constraints = [
            models.UniqueConstraint(fields=["user", "name"], name="decks_unique_user_name"),
        ]
        ordering = ["name"]

    def __str__(self) -> str:
        return f"Deck {self.pk} {self.name}"


class Card(models.Model):
    """The current FSRS memory state of one item for one learner.

    The fields mirror py-fsrs's Card. The full history lives in ReviewLog;
    this row is the current state, kept consistent by rating each card in one
    transaction (learning/scheduling.py).
    """

    class State(models.IntegerChoices):  # values match fsrs.State
        LEARNING = 1, "Learning"
        REVIEW = 2, "Review"
        RELEARNING = 3, "Relearning"

    class Template(models.TextChoices):
        """What the card asks (FR-FSRS-13). One note (Item) can have several cards."""

        RECOGNITION = "recognition", "Word → meaning"
        REVERSE = "reverse", "Meaning → word"
        LISTENING = "listening", "Audio → word"
        CLOZE = "cloze", "Sentence with a gap"

    class Scheduler(models.TextChoices):
        """Which policy sets the due date (NFR-EVAL-02, ADR-010). FSRS is the product;
        Leitner is the baseline arm of the controlled retention study, off by default."""

        FSRS = "fsrs", "FSRS"
        LEITNER = "leitner", "Leitner baseline"

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="cards"
    )
    item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name="cards")
    state = models.PositiveSmallIntegerField(choices=State.choices, default=State.LEARNING)
    step = models.PositiveSmallIntegerField(null=True, blank=True)
    stability = models.FloatField(null=True, blank=True)  # None until first review
    difficulty = models.FloatField(null=True, blank=True)
    due = models.DateTimeField()
    last_review = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # NFR-EVAL-02: the study arm, fixed when the card is created. Leitner cards keep an
    # FSRS memory state too (so both arms have predictions); only their due date differs.
    scheduler = models.CharField(max_length=8, choices=Scheduler.choices, default=Scheduler.FSRS)
    leitner_box = models.PositiveSmallIntegerField(null=True, blank=True)
    # Anki-style card management (FR-FSRS-09/10, ADR-013).
    suspended = models.BooleanField(default=False)  # never shown until unsuspended
    buried_until = models.DateTimeField(null=True, blank=True)  # hidden until the next day
    lapses = models.PositiveIntegerField(default=0)  # times forgotten after reaching Review
    tags = models.JSONField(default=list, blank=True)  # e.g. ["leech", "import:deck.apkg"]
    template = models.CharField(
        max_length=12, choices=Template.choices, default=Template.RECOGNITION
    )
    # FR-FSRS-14: the learner's own deck; null = the built-in course deck.
    deck = models.ForeignKey(
        Deck, on_delete=models.SET_NULL, null=True, blank=True, related_name="cards"
    )

    class Meta:
        db_table = "cards"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "item", "template"], name="cards_unique_user_item_template"
            ),
        ]
        indexes = [models.Index(fields=["user", "due"], name="cards_user_due_idx")]

    def __str__(self) -> str:
        return f"Card {self.pk} ({self.item.key})"


class ReviewLog(models.Model):
    """Append-only history of every rating (evaluation data for NFR-EVAL-01)."""

    class Rating(models.IntegerChoices):  # values match fsrs.Rating
        AGAIN = 1, "Again"
        HARD = 2, "Hard"
        GOOD = 3, "Good"
        EASY = 4, "Easy"

    class Source(models.TextChoices):
        REVIEW = "review", "Review session"
        AR = "ar", "Camera AR hunt"  # FR-AR-02, ADR-016
        LIVE = "live", "Live room"  # FR-LIVE-03 (reserved; Phase 2 rates no cards)
        WORLD = "world", "Lotl's world"  # Workstream D

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="review_logs"
    )
    card = models.ForeignKey(Card, on_delete=models.CASCADE, related_name="review_logs")
    rating = models.PositiveSmallIntegerField(choices=Rating.choices)
    reviewed_at = models.DateTimeField()
    review_duration_ms = models.PositiveIntegerField(null=True, blank=True)
    # Probability of recall the scheduler predicted just before this review;
    # compared with the actual rating to evaluate FSRS (ADR-002).
    retrievability_before = models.FloatField(null=True, blank=True)
    # The card's state when it was rated. Measured retention counts only reviews of
    # cards that were in the Review state (NFR-EVAL-01, FR-DASH-01).
    state_before = models.PositiveSmallIntegerField(
        choices=Card.State.choices, null=True, blank=True
    )
    state_after = models.PositiveSmallIntegerField(choices=Card.State.choices)
    stability_after = models.FloatField()
    difficulty_after = models.FloatField()
    due_after = models.DateTimeField()
    scheduler_version = models.CharField(max_length=40)
    # The arm that set due_after (NFR-EVAL-02); "fsrs" for every card outside the study.
    scheduler = models.CharField(
        max_length=8, choices=Card.Scheduler.choices, default=Card.Scheduler.FSRS
    )
    # Set by the app for every rating; makes re-sent offline ratings idempotent (FR-FSRS-05).
    client_review_id = models.UUIDField(null=True, blank=True)
    # Where the rating came from: a review session, or finding the object in camera AR.
    source = models.CharField(max_length=8, choices=Source.choices, default=Source.REVIEW)

    class Meta:
        db_table = "review_logs"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "client_review_id"],
                condition=models.Q(client_review_id__isnull=False),
                name="review_logs_unique_client_id",
            )
        ]
        indexes = [
            models.Index(fields=["user", "reviewed_at"], name="review_logs_user_time_idx"),
        ]

    def __str__(self) -> str:
        return f"Review {self.pk}: card {self.card_id} rated {self.rating}"


class DeckSettings(models.Model):
    """One learner's study options for one language, like an Anki deck preset (FR-FSRS-07).

    Missing rows mean the defaults below; ``desired_retention`` falls back to the Profile.
    """

    class NewOrder(models.TextChoices):
        SEQUENCE = "sequence", "In course order"
        RANDOM = "random", "Random"

    user = models.ForeignKey(
        Profile, on_delete=models.CASCADE, db_column="user_id", related_name="decks"
    )
    language = models.CharField(max_length=2, choices=Profile.Language.choices)
    new_per_day = models.PositiveSmallIntegerField(default=10)
    max_reviews_per_day = models.PositiveSmallIntegerField(default=200)
    learning_steps = models.JSONField(default=list)  # minutes; [] means FSRS defaults
    relearning_steps = models.JSONField(default=list)  # minutes
    desired_retention = models.FloatField(null=True, blank=True)  # None: Profile's value
    maximum_interval_days = models.PositiveIntegerField(default=36500)
    leech_threshold = models.PositiveSmallIntegerField(default=8)  # 0 turns leeches off
    new_order = models.CharField(max_length=8, choices=NewOrder.choices, default=NewOrder.SEQUENCE)
    exam_date = models.DateField(null=True, blank=True)  # FR-CERT-04 planner
    card_types = models.JSONField(default=list)  # extra templates for new words (FR-FSRS-13)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "deck_settings"
        constraints = [
            models.UniqueConstraint(fields=["user", "language"], name="deck_settings_unique"),
        ]

    def __str__(self) -> str:
        return f"Deck {self.user_id} {self.language}"

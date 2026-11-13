"""Reading and sentence mining (FR-READ-01, ADR-013).

The learner pastes a text (or opens a graded sample); the language pack splits it into words
and marks the ones they already have cards for. Tapping an unknown word makes a *mined* note
with its context sentence, which gives a recognition card and a cloze card (the word blanked
out of the sentence), so new words are learnt in the context they were met.
"""

import json
import re

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Profile
from core import languages
from core.languages import content

from .decks import deck_for
from .models import Card, Item
from .serializers import WORD_SCRIPT, CardSerializer
from .templates import add_extra_cards

MAX_TEXT = 2000
SENTENCE_END = re.compile(r"(?<=[。！？!?.])\s*")


def sample_texts(language: str) -> list[dict]:
    path = content.folder(language) / "texts.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))["texts"]


def known_words(profile: Profile, language: str) -> set[str]:
    rows = Card.objects.filter(
        user=profile, item__level__in=languages.levels_of(language)
    ).values_list("item__content__expression", flat=True)
    return {r.lower() for r in rows if r}


def sentence_around(text: str, word: str) -> str:
    """The sentence of ``text`` that contains ``word`` (for the cloze card)."""
    for sentence in SENTENCE_END.split(text):
        if word in sentence:
            return sentence.strip()[:200]
    return text.strip()[:200]


class TextsView(APIView):
    """GET the graded sample texts for the current language."""

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        return Response({"texts": sample_texts(profile.target_language)})


class TokensInput(serializers.Serializer):
    text = serializers.CharField(max_length=MAX_TEXT)


class TokensView(APIView):
    """POST a text: its words (tokens), each marked known if the caller has a card for it."""

    def post(self, request):
        form = TokensInput(data=request.data)
        form.is_valid(raise_exception=True)
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        language = profile.target_language
        pack = languages.get(language)
        known = known_words(profile, language)
        lines = []
        for line in form.validated_data["text"].splitlines():
            tokens = pack.tokens(line) if line.strip() else []
            for token in tokens:
                token["known"] = bool(token.get("addable")) and (
                    token["base"].lower() in known or token["surface"].lower() in known
                )
            lines.append(tokens)
        unknown = {t["base"] for line in lines for t in line if t.get("addable") and not t["known"]}
        return Response({"language": language, "lines": lines, "unknown": len(unknown)})


class MineInput(serializers.Serializer):
    expression = serializers.CharField(max_length=60)
    reading = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    meaning = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    sentence = serializers.CharField(max_length=MAX_TEXT)

    def validate(self, attrs):
        language = self.context["language"]
        expression = attrs["expression"].strip()
        if not WORD_SCRIPT.get(language, WORD_SCRIPT["ja"]).search(expression):
            raise serializers.ValidationError(
                {"expression": "This word is not in the language you are learning."}
            )
        if expression not in attrs["sentence"]:
            raise serializers.ValidationError({"sentence": "The sentence must contain the word."})
        attrs["expression"] = expression
        attrs["sentence"] = sentence_around(attrs["sentence"], expression)
        return attrs


class MineView(APIView):
    """POST a word with its sentence: a mined note with a recognition and a cloze card."""

    def post(self, request):
        profile, _ = Profile.objects.get_or_create(user_id=request.user.id)
        form = MineInput(data=request.data, context={"language": profile.target_language})
        form.is_valid(raise_exception=True)
        data = form.validated_data
        level = profile.level or languages.levels_of(profile.target_language)[0]
        key = f"mined:{data['expression']}|{data['reading']}"[:120]
        try:
            with transaction.atomic():
                item, _ = Item.objects.get_or_create(
                    added_by=profile,
                    kind=Item.Kind.VOCAB,
                    key=key,
                    defaults={
                        "level": level,
                        "content": {
                            "expression": data["expression"],
                            "reading": data["reading"],
                            "meaning": data["meaning"],
                            "sentence": data["sentence"],
                            "tags": ["mined"],
                        },
                        "source": "Mined by learner from a text (FR-READ-01)",
                        "licence": "Learner's own text",
                    },
                )
        except IntegrityError:
            item = Item.objects.get(added_by=profile, kind=Item.Kind.VOCAB, key=key)
        now = timezone.now()
        card, card_created = Card.objects.get_or_create(
            user=profile, item=item, template=Card.Template.RECOGNITION,
            defaults={"state": Card.State.LEARNING, "step": 0, "due": now, "tags": ["mined"]},
        )  # fmt: skip
        # Mined words always get their cloze card, plus any extra types the deck asks for.
        wanted = sorted({Card.Template.CLOZE, *(deck_for(profile).card_types or [])})
        add_extra_cards(profile, [item], now, wanted=wanted)
        cards = Card.objects.filter(user=profile, item=item).select_related("item")
        return Response(
            {"created": card_created, "cards": CardSerializer(cards, many=True).data},
            status=201 if card_created else 200,
        )

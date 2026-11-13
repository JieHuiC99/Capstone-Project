"""My weak points (FR-FSRS-06): the learner's recurring errors, from existing data.

Grammar: rule-based errors in the learner's own chat and roleplay messages (current
language), grouped by category, with the latest example and how the matching mistake
cards are doing in review. Words: words most often marked wrong in speaking and
listening, recomputed from stored attempts with the language pack's own feedback.
"""

from collections import Counter, defaultdict

from accounts.models import Profile
from core import languages
from dialogue.models import Conversation
from voice.models import VoiceAttempt

from .models import Card, Item

RECENT_ATTEMPTS = 100


def weak_points(user_id) -> dict:
    profile = Profile.objects.filter(user_id=user_id).first()
    language = profile.target_language if profile else Profile.Language.JAPANESE
    pack = languages.get(language)
    levels = languages.levels_of(language)

    groups: dict[str, dict] = {}
    for transcript in Conversation.objects.filter(user_id=user_id, language=language).values_list(
        "transcript", flat=True
    ):
        for entry in transcript or []:
            if entry.get("role") != "user":
                continue
            for f in entry.get("feedback") or []:
                if f.get("source") != "rule" or f.get("severity") != "error":
                    continue
                group = groups.setdefault(
                    f["rule"], {"rule": f["rule"], "category": f.get("category", ""), "count": 0}
                )
                group["count"] += 1
                group["example"] = {
                    "text": entry["text"],
                    "span": f["span"],
                    "fix": f["fix"],
                    "explain": f.get("explain", ""),
                    "at": entry.get("created_at"),
                }

    states = defaultdict(list)
    for rule, state in Card.objects.filter(
        user_id=user_id, item__kind=Item.Kind.GRAMMAR, item__added_by__isnull=False,
        item__level__in=levels,
    ).values_list("item__content__rule", "state"):  # fmt: skip
        states[rule].append(state)
    for rule, group in groups.items():
        cards = states.get(rule, [])
        group["cards"] = len(cards)
        group["in_review"] = sum(1 for s in cards if s == Card.State.REVIEW)

    missed = Counter()
    attempts = VoiceAttempt.objects.filter(
        user_id=user_id, kind__in=[
            VoiceAttempt.Kind.PRACTICE,
            VoiceAttempt.Kind.LISTENING,
            VoiceAttempt.Kind.SHADOWING,
        ],
        sentence__level__in=levels,
    ).exclude(transcript="").order_by("-created_at")[:RECENT_ATTEMPTS]  # fmt: skip
    for attempt in attempts:
        result = pack.feedback(attempt.reference_text, attempt.transcript)
        for word in getattr(result, "words", []) or []:
            if not word.get("ok", True):
                missed[word["surface"]] += 1

    return {
        "language": language,
        "grammar": sorted(groups.values(), key=lambda g: -g["count"]),
        "words": [{"surface": w, "misses": n} for w, n in missed.most_common(10)],
    }

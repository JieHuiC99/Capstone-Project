"""A summary of one conversation for the learner (FR-CHAT-10).

Built only from what the conversation already stored (feedback, level checks, mistake cards)
and the learner's "Say it again" attempts, so it costs no model call. It ends with one
suggested next step, so the learner knows what to do after the conversation (H9, H6).
"""

from collections import Counter

from voice.models import VoiceAttempt

from .models import Conversation

MAX_ITEMS = 5


def _round(value: float | None) -> int | None:
    return None if value is None else round(value)


def build(conversation: Conversation) -> dict:
    learner = [
        m for m in conversation.transcript if m.get("role") == "user" and not m.get("deleted")
    ]
    partner = [m for m in conversation.transcript if m.get("role") == "assistant"]

    errors = [f for m in learner for f in m.get("feedback", []) if f.get("severity") == "error"]
    by_category = Counter((f.get("category") or f.get("rule") or "other") for f in errors)
    examples = {}
    for f in errors:
        examples.setdefault(f.get("category") or f.get("rule") or "other", f)
    grammar = [
        {
            "category": category,
            "count": count,
            "example": {k: examples[category].get(k, "") for k in ("span", "fix", "explain")},
        }
        for category, count in by_category.most_common(MAX_ITEMS)
    ]

    phrasings = [{"text": m["text"], "natural": m["natural"]} for m in learner if m.get("natural")]
    stretch, seen = [], set()
    for m in learner:
        for w in m.get("words", []):
            if w.get("stretch") and w["surface"] not in seen:
                seen.add(w["surface"])
                stretch.append(w)
    met, seen = [], set()
    for m in partner:
        for item in m.get("out_of_level", []):
            if item.get("kind") == "word" and item["surface"] not in seen:
                seen.add(item["surface"])
                met.append({k: item[k] for k in ("surface", "level", "gloss") if k in item})

    attempts = VoiceAttempt.objects.filter(
        conversation=conversation, kind=VoiceAttempt.Kind.REPEAT, score__isnull=False
    ).values_list("score", flat=True)
    scores = list(attempts)

    cards = sum(m.get("mistake_cards", 0) for m in learner)
    simplified = sum(1 for m in partner if m.get("level_check") in ("fallback", "retried"))
    top = grammar[0] if grammar else None
    if cards:
        next_step = {
            "kind": "review_mistakes",
            "text": f"Review the {cards} card{'s' if cards != 1 else ''} made from your mistakes.",
        }
    elif top:
        next_step = {
            "kind": "weak_points",
            "text": f"Look at your weak points: {top['category']} came up {top['count']}×.",
        }
    elif learner:
        next_step = {"kind": "chat", "text": "No grammar errors found. Try a role-play next."}
    else:
        next_step = {"kind": "chat", "text": "Say something to Lotl to get your first feedback."}

    return {
        "id": conversation.pk,
        "mode": conversation.mode,
        "language": conversation.language,
        "turns": len(learner),
        "spoken": sum(1 for m in learner if m.get("via") == "voice"),
        "grammar_errors": len(errors),
        "grammar": grammar,
        "rules_only_turns": sum(1 for m in learner if m.get("checked_by") == "rules"),
        "phrasings": phrasings[-MAX_ITEMS:],
        "stretch_words": stretch[: MAX_ITEMS * 2],
        "words_met": met[: MAX_ITEMS * 2],
        "mistake_cards": cards,
        "simplified_replies": simplified,
        "pronunciation": {
            "attempts": len(scores),
            "average": _round(sum(scores) / len(scores)) if scores else None,
            "best": _round(max(scores)) if scores else None,
        },
        "next_step": next_step,
    }

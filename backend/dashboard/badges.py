"""Badges (FR-UI-05, Could, DRAFT): milestones computed from the existing tables.

No badge is stored: each one is a query over review logs, conversations, voice attempts,
mock tests and kana lessons, so a badge can never disagree with what the learner did.
Streak badges use the longest streak ever, so a badge is not lost when a streak ends.
"""

from datetime import timedelta, tzinfo

from cert.models import CertAttempt
from dialogue.models import Conversation
from learning import kana_lessons
from learning.models import ReviewLog
from voice.models import VoiceAttempt


def longest_streak(user_id, tz: tzinfo) -> int:
    days = sorted(
        {
            t.astimezone(tz).date()
            for t in ReviewLog.objects.filter(user_id=user_id).values_list("reviewed_at", flat=True)
        }
    )
    best = run = 0
    previous = None
    for day in days:
        run = run + 1 if previous and day - previous == timedelta(days=1) else 1
        best = max(best, run)
        previous = day
    return best


def _chat_turns(user_id) -> int:
    total = 0
    for transcript in Conversation.objects.filter(user_id=user_id).values_list(
        "transcript", flat=True
    ):
        total += sum(1 for entry in transcript or [] if entry.get("role") == "user")
    return total


def badges(user_id, tz: tzinfo) -> list[dict]:
    reviews = ReviewLog.objects.filter(user_id=user_id).count()
    streak = longest_streak(user_id, tz)
    turns = _chat_turns(user_id)
    cafe = Conversation.objects.filter(
        user_id=user_id, scenario__slug="cafe-order", completed_at__isnull=False
    ).exists()
    speaking = VoiceAttempt.objects.filter(user_id=user_id, kind=VoiceAttempt.Kind.PRACTICE).count()
    good_ears = VoiceAttempt.objects.filter(
        user_id=user_id, kind=VoiceAttempt.Kind.LISTENING, score__gte=80
    ).exists()
    mocks = CertAttempt.objects.filter(user_id=user_id, submitted_at__isnull=False).count()
    lessons = kana_lessons.lesson_statuses(user_id)

    def lessons_done(script):
        mine = [x for x in lessons if x["script"] == script]
        return sum(x["status"] == "completed" for x in mine), len(mine)

    hira_done, hira_total = lessons_done("hiragana")
    kata_done, kata_total = lessons_done("katakana")

    def badge(id_, title, description, icon, progress, target):
        return {
            "id": id_,
            "title": title,
            "description": description,
            "icon": icon,
            "progress": min(progress, target),
            "target": target,
            "earned": progress >= target,
        }

    all_badges = [
        badge(
            "first-steps", "First steps", "Review 10 flashcards.", "footsteps-outline", reviews, 10
        ),
        badge("on-a-roll", "On a roll", "Review on 3 days in a row.", "flame-outline", streak, 3),
        badge(
            "one-week",
            "One whole week",
            "Review on 7 days in a row.",
            "calendar-outline",
            streak,
            7,
        ),
        badge(
            "chatterbox",
            "Chatterbox",
            "Send 20 messages in conversations.",
            "chatbubbles-outline",
            turns,
            20,
        ),
        badge(
            "cafe-regular",
            "Café regular",
            "Finish the café roleplay.",
            "cafe-outline",
            int(cafe),
            1,
        ),
        badge(
            "brave-speaker",
            "Brave speaker",
            "Try speaking practice once.",
            "mic-outline",
            speaking,
            1,
        ),
        badge(
            "good-ears",
            "Good ears",
            "Score 80 or more in listening.",
            "ear-outline",
            int(good_ears),
            1,
        ),
        badge(
            "hiragana-hero",
            "Hiragana hero",
            "Finish every hiragana lesson.",
            "text-outline",
            hira_done,
            hira_total,
        ),
        badge(
            "katakana-hero",
            "Katakana hero",
            "Finish every katakana lesson.",
            "language-outline",
            kata_done,
            kata_total,
        ),
        badge(
            "test-taker", "Test taker", "Complete a mock test.", "document-text-outline", mocks, 1
        ),
    ]
    # A goal with nothing to count (no hiragana lessons in the Korean course) is left out:
    # 0 of 0 must not count as earned.
    return [b for b in all_badges if b["target"] > 0]

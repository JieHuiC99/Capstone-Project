"""The learner's current language and its levels (ADR-011)."""

from accounts.models import Profile

from . import levels_of


def learner_language(user_id) -> str:
    profile = Profile.objects.filter(user_id=user_id).only("target_language").first()
    return profile.target_language if profile else Profile.Language.JAPANESE


def learner_levels(user_id) -> list[str]:
    """Level codes of the language the learner is studying now (filters shared content)."""
    return levels_of(learner_language(user_id))

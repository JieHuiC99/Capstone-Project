from django.conf import settings
from rest_framework import serializers

from core import languages

from .models import Profile

ROMANIZED = ("ja", "ko", "zh")  # romaji, romaja and pinyin; English needs none


class ProfileSerializer(serializers.ModelSerializer):
    # The email comes from the verified token; Supabase Auth owns it (ADR-001).
    email = serializers.SerializerMethodField()
    # Once chosen, the level can be changed but not cleared.
    level = serializers.ChoiceField(choices=Profile.Level.choices, required=False)
    consent_required = serializers.SerializerMethodField()
    # FR-LANG-05: the languages this learner studies, in the order they were added.
    studied_languages = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = [
            "user_id",
            "email",
            "display_name",
            "target_cert",
            "target_language",
            "level",
            "studied_languages",
            "desired_retention",
            "show_furigana",
            "show_translation",
            "romanization",
            "reminder_enabled",
            "reminder_time",
            "study_kana",
            "mistakes_to_reviews",
            "role",
            "consent_version",
            "consented_at",
            "retention_study",
            "consent_required",
            "created_at",
            "updated_at",
        ]
        # Consent changes only through POST /api/me/consent/.
        read_only_fields = [
            "user_id",
            "consent_version",
            "consented_at",
            "retention_study",
            "created_at",
            "updated_at",
        ]

    def validate_romanization(self, value):
        """Only the courses with a romanization, each switched on or off (FR-UI-01)."""
        if not isinstance(value, dict) or not all(
            key in ROMANIZED and isinstance(on, bool) for key, on in value.items()
        ):
            raise serializers.ValidationError(
                'Use {"ja": true/false, "ko": true/false, "zh": true/false}.'
            )
        merged = dict(getattr(self.instance, "romanization", None) or {})
        merged.update(value)
        return merged

    def validate(self, attrs):
        """A level must belong to the target language (ADR-011).

        Switching language without a level restores the level last chosen for that language
        (FR-LANG-05); for a language never studied it clears the level, so the app asks for one
        (the onboarding step) instead of keeping, say, JLPT N5 for Korean.
        """
        language = attrs.get("target_language", getattr(self.instance, "target_language", "ja"))
        if "target_language" in attrs and not languages.is_available(language):
            raise serializers.ValidationError(
                {"target_language": "This language is not available yet."}
            )
        if "target_language" in attrs and "level" not in attrs and self.instance is not None:
            remembered = (self.instance.levels or {}).get(language, "")
            if remembered and languages.language_of_level(remembered) == language:
                attrs["level"] = remembered
        level = attrs.get("level", getattr(self.instance, "level", ""))
        if level and languages.language_of_level(level) != language:
            if "level" in attrs:
                raise serializers.ValidationError(
                    {"level": f"{level} is not a level of the language you are learning."}
                )
            attrs["level"] = ""
        return attrs

    def update(self, instance: Profile, validated_data):
        profile = super().update(instance, validated_data)
        if profile.level:  # remember this language and its level (FR-LANG-05)
            levels = dict(profile.levels or {})
            if levels.get(profile.target_language) != profile.level:
                levels[profile.target_language] = profile.level
                profile.levels = levels
                profile.save(update_fields=["levels", "updated_at"])
        return profile

    def get_studied_languages(self, obj: Profile) -> list[str]:
        studied = list((obj.levels or {}).keys())
        if obj.target_language not in studied:
            studied.append(obj.target_language)
        return studied

    def get_consent_required(self, obj: Profile) -> bool:
        current = settings.STUDY_CONSENT_VERSION
        return current > 0 and (obj.consent_version or 0) < current

    def get_email(self, obj: Profile) -> str | None:
        # A guest (anonymous Supabase account) has no email: report None, not "".
        return getattr(self.context["request"].user, "email", None) or None


class ConsentSerializer(serializers.Serializer):
    """The consent the learner agreed to in the app (NFR-PRIV-01)."""

    version = serializers.IntegerField(min_value=1)
    agree = serializers.BooleanField()
    retention_study = serializers.BooleanField(default=False)

    def validate_version(self, value: int) -> int:
        if value != settings.STUDY_CONSENT_VERSION:
            raise serializers.ValidationError("This is not the current consent text.")
        return value

    def validate_agree(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError("Consent must be given to take part.")
        return value

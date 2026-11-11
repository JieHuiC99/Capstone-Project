from django.conf import settings
from rest_framework import serializers

from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):
    # The email comes from the verified token; Supabase Auth owns it (ADR-001).
    email = serializers.SerializerMethodField()
    # Once chosen, the level can be changed but not cleared.
    level = serializers.ChoiceField(choices=Profile.Level.choices, required=False)
    consent_required = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = [
            "user_id",
            "email",
            "display_name",
            "target_cert",
            "level",
            "desired_retention",
            "show_furigana",
            "reminder_enabled",
            "reminder_time",
            "study_kana",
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

    def get_consent_required(self, obj: Profile) -> bool:
        current = settings.STUDY_CONSENT_VERSION
        return current > 0 and (obj.consent_version or 0) < current

    def get_email(self, obj: Profile) -> str | None:
        return getattr(self.context["request"].user, "email", None)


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

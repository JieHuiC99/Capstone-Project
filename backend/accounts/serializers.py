from rest_framework import serializers

from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):
    # The email comes from the verified token; Supabase Auth owns it (ADR-001).
    email = serializers.SerializerMethodField()
    # Once chosen, the level can be changed but not cleared.
    level = serializers.ChoiceField(choices=Profile.Level.choices, required=False)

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
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["user_id", "created_at", "updated_at"]

    def get_email(self, obj: Profile) -> str | None:
        return getattr(self.context["request"].user, "email", None)

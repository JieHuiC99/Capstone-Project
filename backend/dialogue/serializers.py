from rest_framework import serializers

from dialogue.voice_practice import TOPICS

from .models import Conversation, Scenario

MAX_MESSAGE_CHARS = 300


class ScenarioSerializer(serializers.ModelSerializer):
    description = serializers.CharField(source="script.description", read_only=True)

    class Meta:
        model = Scenario
        fields = ["id", "slug", "title", "level", "description", "version"]
        read_only_fields = fields


class ConversationSerializer(serializers.ModelSerializer):
    scenario = ScenarioSerializer(read_only=True)

    class Meta:
        model = Conversation
        fields = [
            "id",
            "mode",
            "scenario",
            "state",
            "completed_at",
            "transcript",
            "language",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


TITLE_CHARS = 60


class ConversationSummarySerializer(serializers.ModelSerializer):
    last_message = serializers.SerializerMethodField()
    title = serializers.SerializerMethodField()
    message_count = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = [
            "id",
            "mode",
            "language",
            "scenario_id",
            "completed_at",
            "updated_at",
            "last_message",
            "title",
            "message_count",
        ]
        read_only_fields = fields

    def get_last_message(self, conversation) -> str:
        return conversation.transcript[-1]["text"] if conversation.transcript else ""

    def get_message_count(self, conversation) -> int:
        """How many things the learner said (their messages, typed or spoken)."""
        return sum(1 for m in conversation.transcript if m.get("role") == "user")

    def get_title(self, conversation) -> str:
        """What the chat is about, for the saved-chats list: the learner's first message, else
        Lotl's opening line."""
        for role in ("user", "assistant"):
            for message in conversation.transcript:
                text = (message.get("text") or "").strip()
                if message.get("role") == role and text:
                    return text if len(text) <= TITLE_CHARS else text[: TITLE_CHARS - 1] + "…"
        return "New chat"


class ConversationCreateSerializer(serializers.Serializer):
    # voice: Speaking practice (FR-VOICE-07), Lotl speaks first and the learner answers aloud.
    mode = serializers.ChoiceField(
        choices=[Conversation.Mode.CHAT, Conversation.Mode.VOICE], default=Conversation.Mode.CHAT
    )
    # True: return the learner's latest free chat instead of starting a new one.
    resume = serializers.BooleanField(default=False)
    # Voice only: what Lotl opens with (13 Dec); omitted, the least recently used topic.
    topic = serializers.ChoiceField(choices=TOPICS, required=False)


class MessageInputSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=MAX_MESSAGE_CHARS, trim_whitespace=True)
    # The app's id for this send; a retry with the same id returns the saved turn.
    turn_id = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")


class ReportInputSerializer(serializers.Serializer):
    message_index = serializers.IntegerField(min_value=0)
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")

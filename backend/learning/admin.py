from django.contrib import admin

from .models import Card, Item, ReviewLog


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ["key", "kind", "level", "sequence", "source"]
    list_filter = ["kind", "level"]
    search_fields = ["key"]


@admin.register(Card)
class CardAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "item", "state", "due", "last_review"]
    list_filter = ["state"]


@admin.register(ReviewLog)
class ReviewLogAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "card", "rating", "reviewed_at", "retrievability_before"]
    list_filter = ["rating"]

class UserScopedQuerysetMixin:
    """Restrict a view's queryset to rows owned by the authenticated caller.

    This is the primary access control (docs/adr/001): every view over
    user-owned data inherits it, so no endpoint can forget the filter.
    A row owned by someone else is simply not found (HTTP 404), which does not
    reveal that it exists.
    """

    owner_field = "user_id"

    def get_queryset(self):
        return super().get_queryset().filter(**{self.owner_field: self.request.user.id})

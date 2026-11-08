"""Delete a learner's account and all of their data (FR-PRIV-01).

Order matters:

1. The Supabase Auth user is deleted first through the Auth Admin API, using
   the backend-only secret key (sent in the ``apikey`` header, as Supabase
   requires for ``sb_secret_`` keys). If that fails, nothing local is touched,
   so the learner can simply retry.
2. All of the learner's rows are deleted in one transaction, and a tombstone
   is recorded so that the old access token is rejected from now on.
"""

import logging
from uuid import UUID

import requests
from django.conf import settings
from django.db import transaction

from .models import DeletedAccount, Profile

logger = logging.getLogger(__name__)
TIMEOUT_SECONDS = 10


class AccountDeletionError(Exception):
    """The Supabase Auth user could not be deleted; nothing was changed."""


def delete_auth_user(user_id: UUID) -> None:
    if not settings.SUPABASE_SECRET_KEY:
        raise AccountDeletionError("SUPABASE_SECRET_KEY is not configured on the server.")
    url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/admin/users/{user_id}"
    try:
        response = requests.delete(
            url, headers={"apikey": settings.SUPABASE_SECRET_KEY}, timeout=TIMEOUT_SECONDS
        )
    except requests.RequestException as exc:
        raise AccountDeletionError("Could not reach Supabase Auth.") from exc
    # 404: the Auth user is already gone (e.g. an earlier attempt half-finished).
    if response.status_code not in (200, 204, 404):
        logger.warning("Supabase Auth user deletion failed: HTTP %s", response.status_code)
        raise AccountDeletionError(f"Supabase Auth returned HTTP {response.status_code}.")


def delete_account(user_id: UUID) -> None:
    from learning.models import Card
    from voice.services import delete_voice_data

    delete_auth_user(user_id)
    delete_voice_data(user_id)  # removes reply audio files as well as rows
    with transaction.atomic():
        # Cards reference items with PROTECT; remove them before the learner's own items.
        Card.objects.filter(user_id=user_id).delete()
        Profile.objects.filter(user_id=user_id).delete()  # cascades to every other table
        DeletedAccount.objects.get_or_create(user_id=user_id)

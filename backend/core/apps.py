from django.apps import AppConfig
from django.db import DEFAULT_DB_ALIAS, connections
from django.db.models.signals import post_migrate


def _harden_after_migrate(sender, using=DEFAULT_DB_ALIAS, **kwargs):
    from .security import harden_public_schema

    harden_public_schema(connections[using])


class CoreConfig(AppConfig):
    name = "core"
    verbose_name = "Core platform"

    def ready(self):
        from . import checks  # noqa: F401  (registers system checks)

        # Runs after every `migrate`, so tables added later are hardened too.
        post_migrate.connect(_harden_after_migrate, dispatch_uid="core.harden_public_schema")

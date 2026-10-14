from django.core.management.base import BaseCommand, CommandError
from django.db import connection

from core.security import tables_granted_to_data_api, tables_without_rls


class Command(BaseCommand):
    help = (
        "Verify NFR-SEC-03: every public table has row-level security enabled and "
        "the Supabase Data API roles hold no privileges on them."
    )

    def handle(self, *args, **options):
        if connection.vendor != "postgresql":
            self.stdout.write("Skipped: row-level security exists only on PostgreSQL.")
            return

        missing_rls = tables_without_rls(connection)
        granted = tables_granted_to_data_api(connection)
        if missing_rls or granted:
            problems = []
            if missing_rls:
                problems.append("tables without RLS: " + ", ".join(missing_rls))
            if granted:
                problems.append("tables still granted to anon/authenticated: " + ", ".join(granted))
            raise CommandError("; ".join(problems) + ". Run `manage.py migrate` to re-harden.")

        self.stdout.write(
            self.style.SUCCESS(
                "OK: all public tables have RLS enabled and no Data API role holds privileges."
            )
        )

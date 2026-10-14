"""Smoke tests: the project boots under the test settings and passes Django's checks."""

from django.conf import settings
from django.core.management import call_command


def test_NFR_MAINT_01_django_system_check_passes():
    # Raises SystemCheckError if Django detects any configuration problem.
    call_command("check", fail_level="WARNING")


def test_NFR_MAINT_01_tests_use_isolated_database():
    # The suite must run on a disposable database, never the Supabase one.
    host = str(settings.DATABASES["default"].get("HOST", ""))
    assert "supabase" not in host

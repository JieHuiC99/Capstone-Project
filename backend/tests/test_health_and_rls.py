"""Health endpoint (NFR-MAINT-01) and database hardening (NFR-SEC-03)."""

import pytest
from django.core.management import call_command
from django.db import connection

from core.security import harden_public_schema, tables_without_rls

pytestmark = pytest.mark.django_db

requires_postgres = pytest.mark.skipif(
    connection.vendor != "postgresql",
    reason="Row-level security exists only on PostgreSQL (runs in CI).",
)


def test_NFR_MAINT_01_health_endpoint_is_public(api_client):
    response = api_client.get("/api/health/")
    assert response.status_code == 200
    assert response.data == {"status": "ok", "database": "ok"}


@requires_postgres
def test_NFR_SEC_03_rls_enabled_on_all_public_tables():
    # The post_migrate hook ran while the test database was being migrated.
    assert tables_without_rls(connection) == []


@requires_postgres
def test_NFR_SEC_03_hardening_is_idempotent():
    assert harden_public_schema(connection) == []  # nothing left to change
    call_command("check_rls")  # raises CommandError if any table is exposed

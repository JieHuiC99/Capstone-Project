"""Database hardening for Supabase (docs/adr/001, NFR-SEC-03).

Django connects as the table owner, which bypasses row-level security (RLS),
so Django's own per-user query scoping is the primary access control. The
Supabase Data API, however, can be reached with the publishable key that
ships inside the mobile app. To make sure no table is reachable that way:

* RLS is enabled on every table in the ``public`` schema. With RLS on and no
  policies, the Data API roles see no rows.
* On Supabase (where the ``anon`` and ``authenticated`` roles exist), all of
  their privileges on public tables and sequences are revoked, including the
  default privileges for tables created in future.

Everything here is idempotent and does nothing on non-PostgreSQL databases.
"""

DATA_API_ROLES = ("anon", "authenticated")

_TABLES_WITHOUT_RLS_SQL = """
    SELECT c.relname
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
    ORDER BY c.relname
"""

_DATA_API_GRANTS_SQL = """
    SELECT DISTINCT table_name
    FROM information_schema.role_table_grants
    WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')
    ORDER BY table_name
"""


def tables_without_rls(connection) -> list[str]:
    """Names of public tables that do not have row-level security enabled."""
    with connection.cursor() as cursor:
        cursor.execute(_TABLES_WITHOUT_RLS_SQL)
        return [row[0] for row in cursor.fetchall()]


def data_api_roles_exist(connection) -> bool:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_roles WHERE rolname = ANY(%s)", [list(DATA_API_ROLES)]
        )
        return cursor.fetchone()[0] == len(DATA_API_ROLES)


def tables_granted_to_data_api(connection) -> list[str]:
    """Public tables on which the Data API roles still hold any privilege."""
    if not data_api_roles_exist(connection):
        return []
    with connection.cursor() as cursor:
        cursor.execute(_DATA_API_GRANTS_SQL)
        return [row[0] for row in cursor.fetchall()]


def harden_public_schema(connection) -> list[str]:
    """Enable RLS on all public tables and remove Data API grants.

    Returns the tables on which RLS was newly enabled.
    """
    if connection.vendor != "postgresql":
        return []

    newly_protected = tables_without_rls(connection)
    roles = ", ".join(DATA_API_ROLES)
    with connection.cursor() as cursor:
        for table in newly_protected:
            cursor.execute(
                f"ALTER TABLE public.{connection.ops.quote_name(table)} ENABLE ROW LEVEL SECURITY"
            )
        if data_api_roles_exist(connection):
            cursor.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {roles}")
            cursor.execute(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {roles}")
            cursor.execute(
                f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM {roles}"
            )
            cursor.execute(
                f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM {roles}"
            )
    return newly_protected

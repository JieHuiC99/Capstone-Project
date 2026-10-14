"""Settings for the test suite.

Tests must never touch the Supabase database. The database is always rebuilt
from TEST_DATABASE_URL: a disposable PostgreSQL service in CI, and in-memory
SQLite locally when the variable is unset.
"""

import os

from django.core.exceptions import ImproperlyConfigured

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-insecure-key")

from .settings import *  # noqa: E402
from .settings import env  # noqa: E402

DATABASES = {"default": env.db("TEST_DATABASE_URL", default="sqlite://:memory:")}

if "supabase" in str(DATABASES["default"].get("HOST", "")):
    raise ImproperlyConfigured("Tests must not run against the Supabase database.")

# Fast hashing for any test that creates Django admin users.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

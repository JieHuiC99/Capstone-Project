#!/usr/bin/env bash
# Bring the hosted Supabase database up to date (ADR-031). Run by the "Migrate hosted database"
# GitHub workflow, never by the Vercel function: migrations and the course content load once,
# not on every cold start. Every seed command is idempotent; a failing one does not stop the rest.
set -euo pipefail
cd "$(dirname "$0")/../../backend"
python manage.py migrate --noinput
python manage.py check --deploy --fail-level ERROR || true

run() { python manage.py "$@" || echo "::warning::$* failed"; }

if ! python manage.py shell -c "from learning.models import Item; import sys; sys.exit(0 if Item.objects.exists() else 1)"; then
  echo "Loading course content into the empty database..."
  for seed in seed_n5 seed_kana seed_scenarios seed_practice_sentences seed_ar_words; do run "$seed"; done
fi
# The other language packs, each only while missing; camera words (kind object) never count.
missing="$(python manage.py shell -v0 -c "
from core.languages import levels_of
from learning.models import Item
course = Item.objects.filter(added_by__isnull=True).exclude(kind=Item.Kind.OBJECT)
print(' '.join(c for c in ('ko', 'zh', 'en') if not course.filter(level__in=levels_of(c)).exists()))
")"
for code in $missing; do echo "Loading the $code language pack..."; run seed_language "$code"; done
if [ -n "$missing" ]; then run seed_ar_words; fi
# Both skip what is already there.
run seed_n4
run seed_examples
echo "Database is up to date."

#!/usr/bin/env bash
# Applique toutes les migrations sur une base Postgres vierge puis exécute les tests SQL.
# Usage : PGHOST=... PGPORT=... PGUSER=postgres scripts/db-test.sh
set -euo pipefail
DB="${TEST_DB:-quantro_test}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PGOPTIONS="${PGOPTIONS:--c client_min_messages=warning}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS ${DB}" -c "CREATE DATABASE ${DB}"
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/00_supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "migration: $(basename "$f")"
  "${PSQL[@]}" -d "$DB" -f "$f"
done
for f in "$ROOT"/supabase/tests/[1-9]*.sql; do
  echo "test: $(basename "$f")"
  "${PSQL[@]}" -d "$DB" -o /dev/null -f "$f"
done
echo "Tous les tests SQL sont passés."

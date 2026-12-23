#!/usr/bin/env bash
# Needs: PostgreSQL 15+ binaries (PGBIN) and a PostgREST binary (POSTGREST). Run as a non-root user.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${PGBIN:?set PGBIN}" "${POSTGREST:?set POSTGREST}"
D=$(mktemp -d); SECRET=local-test-secret-at-least-32-characters
"$PGBIN/initdb" -U postgres -A trust -D "$D/db" >/dev/null
"$PGBIN/pg_ctl" -D "$D/db" -o "-k $D -p 5545" -l "$D/log" start >/dev/null
trap 'kill ${P:-0} 2>/dev/null || true; "$PGBIN/pg_ctl" -D "$D/db" stop >/dev/null' EXIT
psql -h "$D" -p 5545 -U postgres -q -v ON_ERROR_STOP=1 -f tests/integration/supabase-stub.sql \
  -f supabase/migrations/0001_init.sql -f tests/integration/phase1-data.sql -f supabase/migrations/0002_automation.sql postgres
PGRST_DB_URI="postgres://postgres@/postgres?host=$D&port=5545" PGRST_DB_SCHEMAS=public PGRST_JWT_SECRET=$SECRET \
  PGRST_DB_ANON_ROLE=anon PGRST_SERVER_PORT=3999 "$POSTGREST" >"$D/rest.log" 2>&1 & P=$!
sleep 3
INTEGRATION_SECRET=$SECRET npx vitest run tests/integration --no-cache

#!/usr/bin/env bash
# Test d'intégration du hors ligne (Lot 9) avec le VRAI service PowerSync (Docker) :
# réplication depuis la base de test, puis vérification de ce que chaque compte reçoit.
# Prérequis : Postgres avec wal_level=logical (PGHOST/PGPORT/PGUSER), Docker, Node.
# Usage : PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres scripts/powersync-test.sh
# KEEP=1 laisse le service tourner (port PS_PORT) pour scripts/offline-e2e.mjs.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${TEST_DB:-quantro_test}"
PS_PORT="${PS_PORT:-8089}"
PS_IMAGE="${PS_IMAGE:-journeyapps/powersync-service:1.31.1}"
SECRET="${PS_TEST_SECRET:-quantro-powersync-test-secret-0123456789}"
WORK="$(mktemp -d)"
chmod 755 "$WORK"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

cleanup() {
  if [ "${KEEP:-0}" = "1" ]; then echo "Service PowerSync laissé actif sur le port ${PS_PORT}."; return; fi
  docker rm -f quantro-powersync-test >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# 1. Base de test : migrations + jeu de données (scripts/db-test.sh), option hors ligne pour la PME A
TEST_DB="$DB" "$ROOT/scripts/db-test.sh" >/dev/null
"${PSQL[@]}" -d "$DB" <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'powersync_role') THEN
    CREATE ROLE powersync_role WITH REPLICATION BYPASSRLS LOGIN PASSWORD 'powersync_test';
  END IF;
END $$;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO powersync_role;
UPDATE public.organizations SET offline_enabled = true WHERE id = 'aaaaaaaa-0000-0000-0000-000000000000';
SQL
"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS powersync_storage" -c "CREATE DATABASE powersync_storage"
"${PSQL[@]}" -d postgres <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'powersync_storage') THEN
    CREATE ROLE powersync_storage LOGIN PASSWORD 'storage_test';
  END IF;
END $$;
ALTER DATABASE powersync_storage OWNER TO powersync_storage;
SQL

# 2. Configuration du service : mêmes flux que la production, clé HS256 de test
K="$(node -e "console.log(Buffer.from(process.argv[1]).toString('base64url'))" "$SECRET")"
cp "$ROOT/powersync/sync-config.yaml" "$WORK/sync-config.yaml"
cat > "$WORK/service.yaml" <<YAML
replication:
  connections:
    - type: postgresql
      uri: postgresql://powersync_role:powersync_test@${PGHOST:-127.0.0.1}:${PGPORT:-5432}/${DB}
      sslmode: disable
storage:
  type: postgresql
  uri: postgresql://powersync_storage:storage_test@${PGHOST:-127.0.0.1}:${PGPORT:-5432}/powersync_storage
  sslmode: disable
port: ${PS_PORT}
sync_config:
  path: /config/sync-config.yaml
client_auth:
  jwks:
    keys:
      - { kty: oct, alg: HS256, kid: test, k: "${K}" }
  audience: [authenticated]
healthcheck:
  probes:
    use_http: true
telemetry:
  disable_telemetry_sharing: true
YAML
chmod 644 "$WORK"/*.yaml

docker rm -f quantro-powersync-test >/dev/null 2>&1 || true
docker run -d --name quantro-powersync-test --network host \
  -e POWERSYNC_CONFIG_PATH=/config/service.yaml -v "$WORK:/config:ro" "$PS_IMAGE" start >/dev/null

for _ in $(seq 1 60); do
  curl -fs "http://127.0.0.1:${PS_PORT}/probes/liveness" >/dev/null 2>&1 && break
  sleep 2
done

# 3. Assertions par compte
PS_URL="http://127.0.0.1:${PS_PORT}" PS_TEST_SECRET="$SECRET" node "$ROOT/scripts/powersync-assert.mjs" || {
  docker logs quantro-powersync-test 2>&1 | tail -40
  exit 1
}

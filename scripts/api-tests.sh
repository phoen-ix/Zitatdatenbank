#!/usr/bin/env bash
# The API's pytest suite (backend/tests) as CI runs it: inside the api image's test stage (its Python,
# its mariadb-dump for the backup round trips, never skipped with CI=1, pytest from
# backend/requirements-dev.lock) against the in-memory test MariaDB of scripts/test-db.sh, which it
# starts and removes again. As root: the checkout mounted over /app belongs to the caller, not the
# image's uid 1000; bytecode and coverage data stay inside the container.
#
#   scripts/api-tests.sh [pytest args]        e.g. -k backup, -x
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

scripts/test-db.sh up
trap 'scripts/test-db.sh down' EXIT
docker build -q --target test -t zitatdatenbank-api-under-test backend >/dev/null
docker run --rm -u 0 --network container:zitatdatenbank_test-db -v "$PWD/backend":/app -w /app \
  -e CI=1 -e PYTHONDONTWRITEBYTECODE=1 -e COVERAGE_FILE=/tmp/.coverage \
  -e TEST_DATABASE_URL='mysql+pymysql://zitate:test-db-not-a-secret@127.0.0.1:3306/zitatdatenbank?charset=utf8mb4' \
  --entrypoint python zitatdatenbank-api-under-test -m pytest -p no:cacheprovider "$@"

#!/usr/bin/env bash
# The MariaDB that pytest (backend/tests) and a local dev server use: in memory, on
# 127.0.0.1:25610, compose project zitatdatenbank_test (docker-compose.test.yml).
#
#   scripts/test-db.sh up      start it and wait until it accepts connections
#   scripts/test-db.sh down    remove it
#
# Its credentials are test-only and fixed: backend/tests/conftest.py knows them.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
export DB_ROOT_PASSWORD=test-root-not-a-secret DB_PASSWORD=test-db-not-a-secret
# docker-compose.yml is read whole: the services not started here still want their variables.
export SECRET_KEY=unused ADMIN_PASSWORD=unused
compose() {
  docker compose -p zitatdatenbank_test --env-file /dev/null -f docker-compose.yml -f docker-compose.test.yml "$@"
}

case "${1:-up}" in
  up) compose up -d --wait db ;;
  down) compose down -v --remove-orphans ;;
  *) echo "usage: scripts/test-db.sh up|down" >&2; exit 1 ;;
esac

#!/usr/bin/env bash
# Kjører ALLE Supabase-migrasjonene i sortert rekkefølge mot en Postgres-database, og
# verifiserer resultatet. Fanger SQL-feil, skjema-drift, manglende roller/extensions og feil
# migrasjonsrekkefølge.
#
# Brukes i CI mot en ephemeral Postgres (se .github/workflows/ci.yml), og kan kjøres lokalt
# mot en wegwerf-database. Ingen ekte Supabase, ingen secrets.
#
# Tilkobling styres av standard libpq-miljøvariabler: PGHOST, PGPORT, PGUSER, PGPASSWORD,
# PGDATABASE. Lokalt eksempel:
#   docker run --rm -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=etisk_mat_test -p 5432:5432 -d postgres:16
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE=etisk_mat_test \
#     bash supabase/test/run-migrations.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="$HERE/../migrations"

# ON_ERROR_STOP=1: enhver SQL-feil avbryter med exit-kode != 0 (feiler CI).
psql_run() { psql -v ON_ERROR_STOP=1 --no-psqlrc --quiet "$@"; }

echo "==> psql: $(psql --version)"

echo "==> Forbereder testdatabase (roller + extensions)"
psql_run -f "$HERE/prepare.sql"

echo "==> Kjører migrasjoner i sortert rekkefølge"
shopt -s nullglob
migrations=("$MIGRATIONS_DIR"/*.sql)
if [ ${#migrations[@]} -eq 0 ]; then
  echo "FEIL: fant ingen migrasjoner i $MIGRATIONS_DIR" >&2
  exit 1
fi
# Bash sorterer glob-treff leksikografisk; tidsstemplede filnavn gir riktig rekkefølge.
for f in "${migrations[@]}"; do
  echo "    - $(basename "$f")"
  psql_run -f "$f"
done

echo "==> Verifiserer skjema, RPC-funksjoner, EXECUTE-policy og RLS"
psql_run -f "$HERE/verify.sql"

echo "==> OK: ${#migrations[@]} migrasjoner kjørt og verifisert."

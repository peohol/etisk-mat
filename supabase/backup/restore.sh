#!/usr/bin/env bash
# Gjenoppretter en sikkerhetskopi (laget av .github/workflows/backup-supabase-dev.yml) til en TOM
# Supabase-database. Alt skjer i én transaksjon: feiler noe, blir måldatabasen stående urørt.
#
# Bruk:  bash supabase/backup/restore.sh <mål-database-url> <backup-mappe>
#   <backup-mappe> inneholder db/roles.sql, db/schema.sql og db/data.sql.
#
# ADVARSEL: Kjør ALDRI mot databasen kopien ble tatt fra. Målet skal være et nytt, tomt prosjekt
# (eller den lokale testdatabasen i backup-workflowen). Se docs/runbooks/sikkerhetskopi-og-gjenoppretting.md.
set -euo pipefail

TARGET_URL="${1:?Oppgi mål-database-url}"
BACKUP_DIR="${2:?Oppgi backup-mappe}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

for f in roles schema data; do
  test -s "$BACKUP_DIR/db/$f.sql" || { echo "FEIL: mangler $BACKUP_DIR/db/$f.sql" >&2; exit 1; }
done

# Sperre: målet må være tomt (ingen egne tabeller i public), ellers kan vi overskrive data.
existing="$(psql "$TARGET_URL" -Atc "select count(*) from pg_tables where schemaname = 'public'")"
if [ "$existing" != "0" ]; then
  echo "FEIL: måldatabasen har allerede $existing tabeller i public. Gjenoppretting krever en tom database." >&2
  exit 1
fi

# Feilmeldinger fra Postgres kan gjengi hele rader, og loggen i GitHub kan leses av andre.
# Derfor vises bare filnavn, linje og feilkode. Lokalt: PSQL_VERBOSITY=verbose gir hele meldingen.
# session_replication_role=replica slår av triggere under datainnlasting (Supabase-anbefaling).
psql "$TARGET_URL" --single-transaction --no-psqlrc --quiet -v ON_ERROR_STOP=1 \
  -v VERBOSITY="${PSQL_VERBOSITY:-sqlstate}" \
  --file "$HERE/pre-restore.sql" \
  --file "$BACKUP_DIR/db/roles.sql" \
  --file "$BACKUP_DIR/db/schema.sql" \
  --command 'SET session_replication_role = replica' \
  --file "$BACKUP_DIR/db/data.sql" >/dev/null

echo "Gjenoppretting fullført."

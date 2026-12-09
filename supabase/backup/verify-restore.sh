#!/usr/bin/env bash
# Kontrollerer at en gjenopprettet database er en tro kopi av sikkerhetskopien:
#   1. Skjemaet (tabeller, funksjoner, rettigheter, RLS) er identisk med db/schema.sql.
#   2. Hver tabell i db/data.sql har nøyaktig like mange rader i måldatabasen.
#   3. Hvis storage/manifest.tsv finnes: antall filer og bytes stemmer med storage.objects.
# Kun lesing mot måldatabasen. Krever psql og Supabase CLI (for skjemadump).
#
# Bruk:  bash supabase/backup/verify-restore.sh <mål-database-url> <backup-mappe>
set -euo pipefail
export LC_ALL=C

TARGET_URL="${1:?Oppgi mål-database-url}"
BACKUP_DIR="${2:?Oppgi backup-mappe}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
status=0

echo "==> 1/3 Skjema"
supabase db dump --db-url "$TARGET_URL" -f "$WORK/schema.sql" >/dev/null 2>&1
if diff -q "$BACKUP_DIR/db/schema.sql" "$WORK/schema.sql" >/dev/null; then
  echo "    Skjemaet er identisk."
else
  echo "::error::Skjemaet i den gjenopprettede databasen avviker fra sikkerhetskopien:"
  diff "$BACKUP_DIR/db/schema.sql" "$WORK/schema.sql" | head -40
  status=1
fi

echo "==> 2/3 Rader per tabell"
awk -f "$HERE/count-dump-rows.awk" "$BACKUP_DIR/db/data.sql" | sort -t'|' -k1,1 > "$WORK/expected.txt"
psql "$TARGET_URL" -At --no-psqlrc -f "$HERE/row-counts.sql" | sort -t'|' -k1,1 > "$WORK/restored.txt"
join -t'|' -a1 -e MANGLER -o 0,1.2,2.2 "$WORK/expected.txt" "$WORK/restored.txt" \
  | awk -F'|' '$2 != $3' > "$WORK/mismatch.txt"
tables="$(wc -l < "$WORK/expected.txt")"
rows="$(awk -F'|' '{s += $2} END {print s + 0}' "$WORK/expected.txt")"
if [ -s "$WORK/mismatch.txt" ]; then
  echo "::error::Radtall avviker (tabell|i kopien|gjenopprettet):"
  cat "$WORK/mismatch.txt"
  status=1
else
  echo "    Alle $tables tabeller stemmer ($rows rader)."
fi

echo "==> 3/3 Filer (Storage)"
manifest="$BACKUP_DIR/storage/manifest.tsv"
if [ -f "$manifest" ]; then
  files="$(grep -c . "$manifest" || true)"
  bytes="$(awk -F'\t' '{s += $3} END {print s + 0}' "$manifest")"
  db="$(psql "$TARGET_URL" -At --no-psqlrc -c \
    "select count(*) || '|' || coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects")"
  if [ "$db" = "$files|$bytes" ]; then
    echo "    $files filer ($bytes bytes) stemmer med storage.objects."
  else
    echo "::error::Filene stemmer ikke: nedlastet $files|$bytes, storage.objects $db (antall|bytes)."
    status=1
  fi
else
  echo "    Ingen fil-manifest i kopien; hopper over."
fi

exit "$status"

#!/usr/bin/env bash
# Kontrollerer at en gjenopprettet database er en tro kopi av sikkerhetskopien:
#   1. Skjemaet (tabeller, funksjoner, rettigheter, RLS) er identisk med db/schema.sql.
#   2. Hver tabell i db/data.sql har nøyaktig like mange rader i måldatabasen.
#   3. Hvis storage/manifest.tsv finnes: hver fil (bøtte, sti, størrelse) stemmer med storage.objects.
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
  # Hver fil sammenlignes for seg (bøtte, sti, størrelse), ikke bare totalsummer: et bilde som ble
  # byttet mens kopien ble tatt, gir ny sti og skal få kontrollen til å feile.
  cut -f1-3 "$manifest" | sort > "$WORK/files-backup.tsv"
  psql "$TARGET_URL" -At --no-psqlrc -F $'\t' -c \
    "select bucket_id, name, coalesce(metadata->>'size', '?') from storage.objects" \
    | sort > "$WORK/files-db.tsv"
  files="$(grep -c . "$WORK/files-backup.tsv" || true)"
  bytes="$(awk -F'\t' '{s += $3} END {print s + 0}' "$WORK/files-backup.tsv")"
  if diff -q "$WORK/files-backup.tsv" "$WORK/files-db.tsv" >/dev/null; then
    echo "    Alle $files filer ($bytes bytes) stemmer fil for fil med storage.objects."
  else
    # Bare antall per bøtte: filstiene hører ikke hjemme i en logg andre kan lese.
    echo "::error::Filene stemmer ikke med storage.objects (antall, < bare i kopien, > bare i databasen, bøtte):"
    (diff "$WORK/files-backup.tsv" "$WORK/files-db.tsv" || true) | grep '^[<>]' | cut -f1 | sort | uniq -c
    echo "Skjedde det en bildeendring mens kopien ble tatt? Kjør kopien på nytt."
    status=1
  fi
else
  echo "    Ingen fil-manifest i kopien; hopper over."
fi

exit "$status"

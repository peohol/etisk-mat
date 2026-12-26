#!/usr/bin/env bash
# Pakker en mappe og krypterer den i samme strøm, så det aldri finnes et ukryptert arkiv på disk.
# Låses med den offentlige nøkkelen i mottaker.txt. Den kan bare låse, ikke åpne; den hemmelige nøkkelen
# finnes aldri i repoet eller i GitHub (docs/runbooks/sikkerhetskopi-og-gjenoppretting.md).
#
# Bruk:  bash scripts/kryptering/krypter.sh <mappe> <utfil.tar.gz.age> [ekstra-mottaker]
#   [ekstra-mottaker] er en offentlig engangsnøkkel, brukt til å prøveåpne fila i samme kjøring.
set -euo pipefail
umask 077

SOURCE="${1:?Oppgi mappen som skal krypteres}"
OUT="${2:?Oppgi utfil (.tar.gz.age)}"
EXTRA="${3:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

test -d "$SOURCE" || { echo "FEIL: finner ikke mappen $SOURCE" >&2; exit 1; }
case "$OUT" in *.tar.gz.age) ;; *) echo "FEIL: utfila må hete noe på .tar.gz.age" >&2; exit 1 ;; esac

# En halvferdig fil skal aldri bli liggende og bli lagret som om den var hel.
trap 'rm -f "$OUT"' ERR

tar -czf - -C "$(dirname "$SOURCE")" "$(basename "$SOURCE")" \
  | age --encrypt -R "$HERE/mottaker.txt" ${EXTRA:+-r "$EXTRA"} -o "$OUT"

[ "$(head -c 21 "$OUT")" = "age-encryption.org/v1" ]
echo "Kryptert: $(basename "$OUT") ($(stat -c %s "$OUT") bytes)"

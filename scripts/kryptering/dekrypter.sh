#!/usr/bin/env bash
# Åpner en fil laget av krypter.sh og pakker den ut i en mappe.
#
# Bruk:  bash scripts/kryptering/dekrypter.sh <fil.tar.gz.age> <nøkkelfil> <målmappe>
set -euo pipefail
umask 077

FILE="${1:?Oppgi kryptert fil}"
KEY="${2:?Oppgi fila med den hemmelige nøkkelen}"
TARGET="${3:?Oppgi målmappe}"

mkdir -p "$TARGET"
age --decrypt -i "$KEY" "$FILE" | tar -xzf - -C "$TARGET"
echo "Pakket ut i $TARGET."

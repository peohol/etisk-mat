#!/usr/bin/env bash
# Installerer krypteringsverktøyet age (https://github.com/FiloSottile/age) på en GitHub-runner, med låst
# versjon og kontrollsum. Gjør ingenting hvis age alt finnes.
set -euo pipefail

VERSION="1.3.2"
SHA256="cbe24006683f8eb669266162894b9a522a1af52f2665fbc63a4bb032ed26ac10" # age-v1.3.2-linux-amd64.tar.gz

if command -v age >/dev/null && command -v age-keygen >/dev/null; then exit 0; fi

target="${RUNNER_TEMP:?Kjøres på en GitHub-runner}/age-$VERSION"
mkdir -p "$target"
curl -fsSL --retry 3 -o "$target/age.tar.gz" \
  "https://github.com/FiloSottile/age/releases/download/v$VERSION/age-v$VERSION-linux-amd64.tar.gz"
echo "$SHA256  $target/age.tar.gz" | sha256sum --check --quiet
tar -xzf "$target/age.tar.gz" -C "$target"
echo "$target/age" >> "$GITHUB_PATH"
echo "age $VERSION er installert."

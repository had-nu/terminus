#!/usr/bin/env bash
# Exact offline packages for the optional forensic profile.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CACHE="$ROOT/runtime/packages"
LOCK="$ROOT/scripts/forge-packages.sha256"
mkdir -p "$CACHE"
# Stage exactly the locked package names; never trust unsigned additional files.
STAGE="$CACHE/locked"
rm -rf "$STAGE"; mkdir -p "$STAGE"
while read -r hash filename; do
  [[ "$hash" =~ ^[0-9a-f]{64}$ && "$filename" =~ ^[A-Za-z0-9._+-]+\.apk$ ]] || exit 1
  if [ ! -f "$CACHE/$filename" ]; then
    curl -fsSL --max-time 120 "https://dl-cdn.alpinelinux.org/alpine/v3.22/main/x86/$filename" -o "$CACHE/$filename.part"
    mv "$CACHE/$filename.part" "$CACHE/$filename"
  fi
  printf '%s  %s\n' "$hash" "$CACHE/$filename" | sha256sum -c -
  cp "$CACHE/$filename" "$STAGE/$filename"
done < "$LOCK"

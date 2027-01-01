#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/runtime/terminal"; mkdir -p "$OUT"
VERSION=6.0.0
ARCHIVE="$OUT/xterm-$VERSION.tgz"
PIN="4d0c037501adc300edfb67202832e7d0845a4b162ed6d4948e029aad20e450cd193624915c5a63c44b2f73f66073992ae68989f95d1af3f908336583dec30e62"
if [ ! -f "$ARCHIVE" ]; then
  curl -fsSL --max-time 120 "https://registry.npmjs.org/@xterm/xterm/-/xterm-$VERSION.tgz" -o "$ARCHIVE.part"
  mv "$ARCHIVE.part" "$ARCHIVE"
fi
echo "$PIN  $ARCHIVE" | sha512sum -c -
tar -xOzf "$ARCHIVE" package/lib/xterm.js > "$OUT/xterm.js"
tar -xOzf "$ARCHIVE" package/css/xterm.css > "$OUT/xterm.css"
tar -xOzf "$ARCHIVE" package/LICENSE > "$OUT/LICENSE.xterm"

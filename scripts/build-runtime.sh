#!/usr/bin/env bash
# Build the WASM runtime layer (SPEC §5.1 runtime, D-001).
#
# v86 (BSDL-2, copy.sh) published on npm: pins libv86.js + v86.wasm + BIOS.
# Outputs (gitignored):
#   runtime/wasm/{libv86.js,v86.wasm,v86.d.ts,LICENSE.v86}
#   runtime/wasm/src/          (TypeScript wrapper, lands P1)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WASM="$ROOT/runtime/wasm"
BIOS="$ROOT/runtime/alpine/bios"
mkdir -p "$WASM" "$BIOS"

V86_VERSION="0.5.553"
V86_RAW="https://raw.githubusercontent.com/copy/v86/b8a39b11dd2076870699e6cac053556271b9bfab/bios"

PIN_SEABIOS="73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98"
PIN_VGABIOS="a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880"
verify() { echo "$1  $2" | sha256sum -c -; }
fetch() {
  [ -f "$2" ] && return
  curl -fsSL --max-time 120 "$1" -o "$2.part" && mv "$2.part" "$2"
}

# BIOS
fetch "$V86_RAW/seabios.bin" "$BIOS/seabios.bin"
verify "$PIN_SEABIOS" "$BIOS/seabios.bin"
fetch "$V86_RAW/vgabios.bin" "$BIOS/vgabios.bin"
verify "$PIN_VGABIOS" "$BIOS/vgabios.bin"

# Pin the actual registry archive, not only its mutable registry metadata.
PIN_V86_SHA512="1ecdb786d447ed336eb462f5f1dd7b0f9c07d296cef5abee2aa77df1c1b2f8f34145f0c927a4b1597b928da88c0aeb74cd0d2fe7d8b97fa163a50a7b4f23f95b"
ARCHIVE="$WASM/v86-$V86_VERSION.tgz"
fetch "https://registry.npmjs.org/v86/-/v86-$V86_VERSION.tgz" "$ARCHIVE"
echo "$PIN_V86_SHA512  $ARCHIVE" | sha512sum -c -
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
tar -xzf "$ARCHIVE" -C "$TMP"
cp "$TMP/package/build/libv86.js" "$WASM/libv86.js"
cp "$TMP/package/build/v86.wasm"   "$WASM/v86.wasm"
cp "$TMP/package/v86.d.ts"         "$WASM/v86.d.ts"
cp "$TMP/package/LICENSE"          "$WASM/LICENSE.v86"
cp "$TMP/package/build/libv86.mjs" "$WASM/libv86.mjs"

echo "✓ v86 runtime vendored: $(du -sh "$WASM" | cut -f1)"
echo "  $WASM (libv86.js, v86.wasm, LICENSE.v86)"

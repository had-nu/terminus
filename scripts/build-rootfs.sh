#!/usr/bin/env bash
# Build the terminus session rootfs (SPEC §9 filesystem model seed).
#
# Steps:
#   1. Fetch + sha256-verify pinned Alpine x86 artifacts (SPEC §10.5, D-001 OQ-003:
#      v86 emulates 32-bit x86 only, so use the Alpine `x86` port).
#   2. Assemble an initramfs: Alpine minirootfs 3.22.8 + terminus /init
#      that drops to /bin/sh on the serial console (console=ttyS0).
#
# Outputs (gitignored):
#   runtime/alpine/out/vmlinuz-lts
#   runtime/alpine/out/alpine-minirootfs-3.22.8-x86.tar.gz
#   runtime/alpine/out/initramfs-p0.cpio.gz
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/runtime/alpine/out"
BIOS="$ROOT/runtime/alpine/bios"
mkdir -p "$OUT" "$BIOS"

# --- Pins -------------------------------------------------------------------
ALPINE_MIRROR="https://dl-cdn.alpinelinux.org/alpine/v3.22/releases/x86"
ALPINE_VERSION="3.22.8"

PIN_VMLINUZ="a52cd5b52a0a41cd2683d5b9cc9c71dde69c69fa16b91c437808ab844be5ae69"
PIN_MINIROOTFS="8e30123124a53fde96125d4c45818f1c20adfcc32c7de7bfb0e3bc7c1b4d8f6e"

verify() { echo "$1  $2" | sha256sum -c -; }
fetch() {
  [ -f "$2" ] && return
  curl -fsSL --max-time 120 "$1" -o "$2.part" && mv "$2.part" "$2"
}

fetch "$ALPINE_MIRROR/netboot-$ALPINE_VERSION/vmlinuz-lts" "$OUT/vmlinuz-lts"
verify "$PIN_VMLINUZ" "$OUT/vmlinuz-lts"

fetch "$ALPINE_MIRROR/alpine-minirootfs-$ALPINE_VERSION-x86.tar.gz" \
      "$OUT/alpine-minirootfs-$ALPINE_VERSION-x86.tar.gz"
verify "$PIN_MINIROOTFS" "$OUT/alpine-minirootfs-$ALPINE_VERSION-x86.tar.gz"

# --- Assemble initramfs, preserving ownership and modes from verified tar ----
INIT="$OUT/terminus-init"
# Minimal init: mount virtual filesystems, drop to a login shell on console.
# console=ttyS0 (kernel cmdline) makes this the serial console. The kernel
# already wired console fds to PID 1, so no settings/cttyhack is required.
cat > "$INIT" <<'EOF'
#!/bin/sh
# terminus P0 init - drop to /bin/sh on serial console
mount -t proc proc /proc 2>/dev/null
mount -t sysfs sysfs /sys 2>/dev/null
mount -t devtmpfs devtmpfs /dev 2>/dev/null || mount -t tmpfs tmpfs /dev
mkdir -p /dev/pts /dev/shm /tmp /run
mount -t devpts devpts /dev/pts 2>/dev/null
mount -t tmpfs tmpfs /dev/shm 2>/dev/null
mount -t tmpfs tmpfs /tmp 2>/dev/null
mount -t tmpfs tmpfs /run 2>/dev/null
hostname terminus
mkdir -p /work/inbox /work/outbox
echo ""
echo "terminus v0.2.0 Forge - Alpine Linux $(cat /etc/alpine-release 2>/dev/null || echo '?') (x86)"
echo "browser -> runtime -> Alpine -> /bin/sh"
if [ -d /opt/forge/packages ]; then
  echo "Verifying and installing offline Alpine packages..."
  # The guest is deliberately ephemeral. This option only permits local APKs;
  # it does not disable package signature verification.
  if apk verify /opt/forge/packages/*.apk && apk add --force-non-repository --no-network --no-cache --repositories-file /dev/null --no-scripts /opt/forge/packages/*.apk; then
    echo "Forensic profile ready: file, nano, jq, openssl"
  else
    echo "Forensic profile installation failed; base shell remains available."
  fi
fi
export TERM=xterm
stty rows 24 cols 80 clocal <&0 2>/dev/null || true
# Keep PID 1 alive and create a real controlling terminal for foreground jobs.
while true; do
  setsid /bin/sh -c 'exec /bin/sh -l </dev/ttyS0 >/dev/ttyS0 2>&1'
  echo "Session shell exited. Starting a new shell."
  sleep 1
done
EOF
python3 "$ROOT/scripts/make-initramfs.py" \
  "$OUT/alpine-minirootfs-$ALPINE_VERSION-x86.tar.gz" "$INIT" "$OUT/initramfs-p0.cpio.gz" "$ROOT/scripts/guest/forge"
bash "$ROOT/scripts/build-forge-packages.sh"
python3 "$ROOT/scripts/make-initramfs.py" \
  "$OUT/alpine-minirootfs-$ALPINE_VERSION-x86.tar.gz" "$INIT" "$OUT/initramfs-forge-tools.cpio.gz" "$ROOT/scripts/guest/forge" "$ROOT/runtime/packages/locked"
echo "✓ rootfs + initramfs built (tiny shell at $(du -h "$OUT/initramfs-p0.cpio.gz" | cut -f1))"
echo "  $OUT/initramfs-p0.cpio.gz"

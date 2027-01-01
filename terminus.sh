#!/usr/bin/env bash
# terminus - One-command launcher
# Usage: ./terminus.sh [build|dev|test|package|clean]

set -euo pipefail

# Require a checked-out script; never execute a remote pipe as a launcher.
if [[ "${BASH_SOURCE[0]:-}" != "$0" || ! -f "${BASH_SOURCE[0]:-}" ]]; then
    echo "Clone the repository and run ./terminus.sh locally." >&2
    exit 1
fi
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log() { echo -e "${BLUE}[terminus]${NC} $*"; }
ok() { echo -e "${GREEN}[✓]${NC} $*"; }
warn() { echo -e "${YELLOW}[!]${NC} $*"; }
err() { echo -e "${RED}[✗]${NC} $*"; }

check_deps() {
    local missing=()
    for cmd in curl sha256sum sha512sum tar python3; do
        command -v "$cmd" >/dev/null || missing+=("$cmd")
    done
    if [ ${#missing[@]} -gt 0 ]; then
        err "Missing dependencies: ${missing[*]}"
        echo "Install with: sudo apt-get install curl coreutils tar python3"
        exit 1
    fi
}

build_runtime() {
    log "Building WASM runtime (v86 + BIOS)..."
    bash scripts/build-runtime.sh
    ok "Runtime built"
}

build_rootfs() {
    log "Building Alpine rootfs + initramfs..."
    bash scripts/build-rootfs.sh
    ok "Rootfs built"
}

build_all() {
    log "Building terminus (runtime + rootfs)..."
    build_runtime
    build_rootfs
    bash scripts/build-terminal.sh
    sha256sum runtime/wasm/libv86.js runtime/wasm/v86.wasm \
        runtime/alpine/bios/seabios.bin runtime/alpine/bios/vgabios.bin \
        runtime/alpine/out/vmlinuz-lts runtime/alpine/out/initramfs-p0.cpio.gz \
        runtime/terminal/xterm.js runtime/terminal/xterm.css \
        runtime/alpine/out/initramfs-forge-tools.cpio.gz > runtime/assets.sha256
    ok "Build complete"
}

ensure_build() {
    if [ ! -f runtime/assets.sha256 ]; then
        warn "Verified build manifest missing; building first."
        build_all
    else
        sha256sum -c runtime/assets.sha256 || {
            err "Build artifacts changed. Run ./terminus.sh clean then build."
            exit 1
        }
    fi
}

start_dev() {
    exec bash scripts/dev.sh 5173
}

run_tests() {
    python3 scripts/test-browser.py
}

clean_all() {
    log "Cleaning build artifacts..."
    rm -rf runtime/terminal runtime/packages runtime/assets.sha256 runtime/alpine/out runtime/alpine/rootfs runtime/alpine/bios runtime/wasm/*.js runtime/wasm/*.wasm runtime/wasm/*.d.ts runtime/wasm/LICENSE.v86 runtime/wasm/src runtime/wasm/*.tgz
    ok "Cleaned"
}

case "${1:-dev}" in
    build)
        check_deps
        build_all
        ;;
    dev)
        check_deps
        ensure_build
        start_dev
        ;;
    test)
        check_deps
        ensure_build
        run_tests
        ;;
    package)
        check_deps
        ensure_build
        python3 scripts/package-static.py
        ;;
    clean)
        clean_all
        ;;
    *)
        echo "terminus - Disposable Alpine Linux in the browser"
        echo ""
        echo "Usage: $0 {build|dev|test|package|clean}"
        echo ""
        echo "Commands:"
        echo "  build    - Build runtime + rootfs (reproducible, sha256 verified)"
        echo "  dev      - Build if needed, then start dev server (default)"
        echo "  test     - Build if needed, run prompt tests"
        echo "  package  - Prepare static hosting archive"
        echo "  clean    - Remove all build artifacts"
        echo ""
        exit 1
        ;;
esac

# Reproducibility

SPEC §10.5: artifacts MUST be version-pinned and sha256-verified. CI builds
reproducibly from source scripts; nothing generated is committed to the repo.

## Reproducible build

```bash
bash scripts/build-rootfs.sh    # fetch + verify + assemble rootfs/initramfs
bash scripts/build-runtime.sh   # vendor v86 runtime + BIOS (registry tarball, SHA-512 pin)
npm run build:p0                # both, sequentially
```

Both scripts verify SHA-256 or SHA-512 pins and fail on mismatch
(SPEC §7.1 supply-chain).

## Current pins

| Artifact | Version/ref | sha256 (verified in CI) |
|---|---|---|
| Alpine `vmlinuz-lts` (x86) | 3.22.6 (kernel 6.12.110-0-lts) | `67656fdd…d54de` |
| Alpine `minirootfs` (x86) | 3.22.6 | `664ff599…c18ae8` |
| SeaBIOS / VGA BIOS | copy/v86 commit b8a39b11dd2076870699e6cac053556271b9bfab | `73e3f359…444d98` / `a4bc0d80…7607880` |
| v86 runtime | npm `v86@0.5.462` (packed; unmodified) | fixed SHA-512 of registry tarball in build script |
| c2w (used only for spike comparison, not shipped) | v0.8.4 linux-amd64 | `1142ab95…00f31` |

Pins live at the top of `scripts/build-rootfs.sh` / `scripts/build-runtime.sh`
as `PIN_*` variables — single source of truth.

## Reproducibility observations

- **Initramfs** rebuilt by `build-rootfs.sh` is byte-stable for identical
  rootfs + `/init` (Python newc writer preserving archive mode/uid/gid, sorted entries, zero timestamps, gzip mtime=0; verified twice on 2027-01-01: SHA-256 `f1ee0a41bb32ec85cd94b6b726e6f1ae5cb25eb0c3f5157e623fc8e6442e8d37`).
- **v86 runtime** comes from the published npm package, unpacked verbatim;
  no patching (MIT/BSD-2-Clause preserved, LICENSE vendored).
- **c2w was NOT vendored** into the product — it was spike-only tooling; its
  output was not reproducible within the spike (release-pipeline defects —
  see `docs/spike-p0.md`).
The kernel uses the release-specific `netboot-3.22.6/` directory, not the moving `netboot/` alias. The BIOS files are fetched at a full Git commit. All original SHA-256 pins still match. Run `./terminus.sh build` to generate the runtime asset manifest; `dev` and `test` verify it before serving. This detects accidental cached corruption, not compromise of the trusted checkout.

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
| Alpine `vmlinuz-lts` (x86) | 3.22.8 | `a52cd5b5…be5ae69` |
| Alpine `minirootfs` (x86) | 3.22.8 | `8e301231…4d8f6e` |
| SeaBIOS / VGA BIOS | copy/v86 commit b8a39b11dd2076870699e6cac053556271b9bfab | `73e3f359…444d98` / `a4bc0d80…7607880` |
| v86 runtime | npm `v86@0.5.553` (packed; unmodified) | fixed SHA-512 of registry tarball in build script |
| c2w (used only for spike comparison, not shipped) | v0.8.4 linux-amd64 | `1142ab95…00f31` |

Pins live at the top of `scripts/build-rootfs.sh` / `scripts/build-runtime.sh`
as `PIN_*` variables — single source of truth.

## Reproducibility observations

- **Initramfs** rebuilt by `build-rootfs.sh` is byte-stable for identical
  rootfs + `/init` (Python newc writer preserving archive mode/uid/gid, sorted entries, zero timestamps, gzip mtime=0; verified twice with Alpine 3.22.8 on 2027-01-01: SHA-256 `6788933d1c7a473c0a870ec935bd212878ddb3b5040e81e70f47055787c94eee`).
- **v86 runtime** comes from the published npm package, unpacked verbatim;
  no patching (MIT/BSD-2-Clause preserved, LICENSE vendored).
- **c2w was NOT vendored** into the product — it was spike-only tooling; its
  output was not reproducible within the spike (release-pipeline defects —
  see `docs/spike-p0.md`).
The kernel uses the release-specific `netboot-3.22.8/` directory, not the moving `netboot/` alias. The BIOS files are fetched at a full Git commit. The upgrade is pinned to the exact new release bytes. The kernel matches boot/vmlinuz-lts extracted from the official netboot release archive, whose published SHA-256 was verified; the minirootfs also matches the publisher checksum. The npm tarball matches the registry SHA-512. This does not claim independent signature verification. Run `./terminus.sh build` to generate the runtime asset manifest; `dev` and `test` verify it before serving. This detects accidental cached corruption, not compromise of the trusted checkout.

Upgrade artifact verification, 2027-01-01: minirootfs SHA-256 `8e30123124a53fde96125d4c45818f1c20adfcc32c7de7bfb0e3bc7c1b4d8f6e`; official netboot archive SHA-256 `025a2fedb1ec2df55e7c86ac80c9ab1e138aae23ea1f06db59e9a11993c87f79`; v86 tarball SHA-512 `1ecdb786d447ed336eb462f5f1dd7b0f9c07d296cef5abee2aa77df1c1b2f8f34145f0c927a4b1597b928da88c0aeb74cd0d2fe7d8b97fa163a50a7b4f23f95b`.

Forge adds xterm.js 6.0.0 (SHA-512 pinned in scripts/build-terminal.sh) and an optional profile built from ten SHA-256-pinned Alpine x86 APKs (scripts/forge-packages.sha256). APK signatures are verified by the guest before installation with network disabled and no package scripts. Historical P0 initramfs hashes above apply to their earlier build; use runtime/assets.sha256 for the current version.

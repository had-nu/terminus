# Security and performance review — 2027-01-01

Baseline: develop ddbf9ffef087a7b9b2865509fd33db81e81012eb.

## Findings and changes

| Priority | Observed condition | Change |
|---|---|---|
| P0 | Both kernel and SeaBIOS downloads failed their original SHA-256 checks because upstream URLs were mutable. | Release-specific Alpine path and immutable v86 commit; existing hashes match. Pin v86 npm tarball SHA-512 explicitly. |
| P0 | Local web server served the entire checkout, including repository metadata; launcher used an unpinned npx package and advertised pipe-to-shell. | Loopback-only Python server with exact asset allowlist; remove remote pipe installer. |
| P0 | Destroy was disabled during boot and relied on a delayed callback; an error could leave the interface unable to retry. | Immediate termination from the UI; cancel during boot, 120-second boot timeout, stale-worker rejection, error recovery. Clear input and transcript on destroy. |
| P1 | Unbounded transcript and serial buffer; repeated DOM text concatenation, multiple flush timers, and UTF-8 split handling. | Bounded buffer and transcript, one batch in flight with acknowledgements, streaming decoder, bounded input. Output may be omitted under load, explicitly marked. |
| P1 | The page began a full VM automatically and reported readiness when a boot banner happened to fall inside a chunk. | Explicit Boot; check actual shell prompt across chunk boundaries; quiet kernel logging. Keep 256 MiB guest allocation pending workload measurements. |
| P1 | Claimed deterministic initramfs but host uid/mtime and cpio ordering could vary. CI did not boot a real VM; test launcher referred to a missing temporary path. | Deterministic newc writer preserves verified tar ownership/modes and fixed timestamps; two builds compared. Add real Chromium smoke/regression tests. |
| P1 | README promised operational recipes, package management, network and zero traces, not supported by source. | Describe current verified functionality and distinguish guest state from host/browser caches. |

## Boundaries

The guest intentionally has no network relay, host filesystem bridge, or stored
session. The local server's response headers restrict the page and dedicated
Worker to first-party assets. The Worker additionally permits blob workers for
the pinned v86 timer implementation. A browser worker is not itself a security
sandbox distinct from its origin; the emulation/runtime/browser remain trusted.
No promise of secure deletion, absence of browser caches or swap, or containment
of arbitrary malware is made. Do not deploy on the portfolio's origin or enable
guest egress simply to install packages. Public static hosting must enforce
equivalent response headers on the Worker as well as the page; a page's meta
CSP alone does not provide that protection.

Remaining work: independent runtime dependency/CVE review and upgrade policy,
dedicated origin with enforced headers, file transfer with strict byte limits
and integrity manifests, guest CPU/process quotas and session lifetime,
prebuilt offline forensic recipe with package provenance, cross-browser and
mobile benchmarks. Keep the existing P0 UI lightweight until evidence justifies
xterm.js or other dependencies.

## Dependency status

This pass restores and validates the original dependency pins; it does not
claim those versions are current or vulnerability-free. The official Alpine
release directory lists 3.22.8 and the official npm registry lists v86
0.5.553 on 2027-01-01. The baseline uses Alpine 3.22.6 and v86 0.5.462.
A subsequent change pins these new versions and repeats the browser tests. See deployment.md. This still does not establish a complete dependency vulnerability audit.

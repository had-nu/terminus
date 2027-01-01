# Forge — v0.2.0

## First user journey

1. Open the public application in a Chromium-family browser and choose
   Linux Essentials (minimal) or Digital Forensics (additional tools).
2. Select 128 MiB light or 256 MiB standard and Boot.
3. For file import choose a file and Stage import. Run `forge import`;
   the guest verifies the browser's SHA-256 and copies it to /work/inbox.
4. Choose Interactive terminal for full-screen vi or, in the optional
   profile, nano. The plain command input remains available.
5. For export choose Arm export, run `forge export FILE` and inspect the
   reported filename, length and SHA-256. Click Download file.
6. Destroy Session after downloads have completed.

## Security model

No backend, network relay, host filesystem mount, shared filesystem,
persistent session storage, auto-executed import or automatic download.
The user selects or arms each transfer explicitly. A second virtual UART
carries a bounded protocol separately from the interactive shell. ASCII
metadata capped at 180 characters; safe basename; maximum one transfer,
1 MiB of bytes and 180 s; SHA-256 verifies transport integrity. The browser
ignores unarmed unsolicited transfer requests. Imported bytes are copied
without overwriting an existing inbox file, marked 0444 in the guest.
Guest root can still modify its own copies; the host original is not
shared. A guest can lie about provenance: a matching digest verifies the
bytes received, not their origin or truth. Downloaded files remain untrusted.

The main plain terminal inserts output as text. Interactive mode is
lazily loaded from pinned xterm.js. OSC, DCS and other string controls
are filtered before reaching xterm; only bounded VT cursor, screen and
formatting sequences are passed. Its scrollback is bounded; terminal
output has acknowledgements and transcript limits. Ctrl+C is delivered
to the guest TTY, not the host. The page's CSP permits dynamically
generated style elements for xterm geometry but does not permit inline
script, JS eval or arbitrary network destinations. The dedicated Worker
has its original stricter policy and the required local blob timer.
The static host is a different origin from the portfolio.

1 MiB is intentional for the first local UART bridge; large disk images,
host folders, network access, package mirrors and running malware remain
out of scope. Failed or cancelled transfers may leave a guest helper
waiting for its bounded timeout; destroy/reboot if necessary.
Ephemeral application state is not a guarantee of secure erasure on a
shared host. Never treat this as a malware sandbox or forensic write blocker.

## Profile and performance

Linux Essentials uses the verified Alpine minirootfs and BusyBox
including vi, xxd, strings, sha256sum, hexdump, base64, grep, awk, cmp,
stat, tar/unzip and shell tools. Digital Forensics downloads a separate
initramfs embedding ten Alpine x86 APKs (file, nano, jq, OpenSSL and
required libraries). Each is pinned in the build; the guest verifies
package signatures and installs from local files without network or
scripts. This is a practical starter profile, not a complete DFIR suite.

The default profile does not download the optional initramfs or xterm
until requested. 128 MiB and 256 MiB are guest allocations, not total
browser memory. Static package files under runtime/immutable/ are named
by SHA-256 and cacheable for one year; the page and Worker revalidate and
reference exact asset paths. No user files are cached by the application.
Measure actual boot times rather than assuming a speedup.

Run the browser regressions `scripts/test-forge.py`,
`scripts/test-interactive.py`, `scripts/test-profiles.py` and
`scripts/test-static.py` plus the original `scripts/test-browser.py`.

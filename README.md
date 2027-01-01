<p align="center">
  <img src="docs/assets/terminus-logo.svg" alt="terminus logo" width="200">
</p>

<h1 align="center">terminus</h1>

<p align="center">
  <strong>Disposable Alpine Linux virtual machines in your browser.</strong><br>
  open.boot.work.close.
</p>

<p align="center">
  <a href="https://app.terminus-bvm.workers.dev/">Try terminus</a> ·
  <a href="docs/forge.md">Current release</a> ·
  <a href="docs/deployment.md">Deployment</a> ·
  <a href="LICENSE">AGPL-3.0</a>
</p>

<p align="center">
  <a href="https://github.com/had-nu/terminus/actions/workflows/build.yml">
    <img src="https://github.com/had-nu/terminus/actions/workflows/build.yml/badge.svg?branch=develop" alt="Build status on develop">
  </a>
</p>

## Overview

terminus provides quick access to a Linux environment for testing commands, exploring tools and carrying out small tasks without preparing a conventional virtual machine. It runs Alpine Linux through v86 and WebAssembly within a dedicated Web Worker on the user's device.

The public application is hosted on Cloudflare as static assets only. There is no remote Linux server, account, guest network relay or persistent session storage. Each session is created on demand and can be destroyed when the work is finished.

## Current release: v0.2.0 Forge

| Feature | Available in Forge |
|---|---|
| Linux Essentials | BusyBox, `vi`, hashing, hexadecimal inspection and shell utilities |
| Digital Forensics | Optional profile with `file`, `nano`, `jq` and OpenSSL, installed from signed offline Alpine packages |
| Terminal | Plain command input or interactive xterm.js terminal with a guest TTY, Ctrl+C and session command history |
| File transfer | Explicit local import and export, up to 1 MiB per file, with SHA-256 integrity verification |
| Guest memory | 128 MiB (light) or 256 MiB (standard); these figures exclude browser and emulator overhead |
| Asset delivery | Optional components loaded only when selected; immutable runtime assets served from content-addressed paths |

## Getting started

Open <https://app.terminus-bvm.workers.dev/> in a Chromium-based browser. No installation or registration is required.

1. Select **Linux Essentials** or **Digital Forensics** and choose the guest memory allocation.
2. Select **Boot** to start a new Linux session.
3. Enter commands in the plain terminal, or select **Interactive terminal** to use an editor such as `vi` or `nano` (the latter requires the Digital Forensics profile).
4. Save any files you wish to keep, then select **Destroy Session**.

For example:

```sh
cat /etc/alpine-release
uname -m
cat /proc/meminfo
```

### Local file transfer

Open **Local file transfer**, choose a file and select **Stage import**. In the guest:

```sh
forge import
ls -l /work/inbox
sha256sum /work/inbox/example.txt
```

The imported file is a separate, read-only copy in the guest. The host original is not mounted or modified. Guest root can still modify its own copies, so this is not a forensic write blocker.

To edit the file, create a working copy or a new document:

```sh
cp /work/inbox/example.txt /work/outbox/example-copy.txt
vi /work/outbox/notes.txt
```

To export a file, select **Arm export** and run:

```sh
forge export /work/outbox/notes.txt
```

Check the displayed file size and SHA-256, then select **Download file**. Downloads are explicitly saved to the local device; complete them before destroying the session. See the [Forge documentation](docs/forge.md) for the transfer protocol and its limitations.

## Architecture

```text
                  User's browser
  +-------------------+     +-------------------------+
  | Main thread       |     | Dedicated Web Worker    |
  | HTML/CSS/JS       |<--->| v86 / WebAssembly       |
  | Optional xterm.js |     | Alpine Linux guest      |
  +-------------------+     | UART0: terminal         |
       postMessage          | UART1: local file I/O   |
                             +-------------------------+
```

The main thread handles the user interface and local file selection. The Web Worker runs the emulator and guest operating system. Terminal input and output use the first virtual serial port, while a separate, bounded byte protocol carries file transfers over the second port. The interface and worker communicate through `postMessage`.

The hosting service distributes static files; it does not execute guest commands. Boot images are fetched on demand and immutable runtime assets can be cached using their content hashes. A session is held in memory rather than retained in browser storage by the application.

## Privacy and security boundaries

- No application account, login, telemetry or persistent session storage.
- No command execution on a remote server and no guest network relay.
- Files remain on the device; transfers are explicit, bounded and checked with SHA-256.
- Destroying a session terminates the worker and clears the active VM state and application buffers. Exported files remain on the device.
- Static hosting may still record asset requests, and browser caches, swap or system logs are outside the application's control. Session destruction is not secure erasure.

The browser, emulator, guest images and hosting origin are part of the trust boundary. terminus is not a malware sandbox, an enterprise isolation boundary or a forensic write blocker. Do not execute malware or process sensitive evidence on an untrusted device. See [Forge](docs/forge.md) and the [security and performance review](docs/security-performance.md).

## Browser and device requirements

| Requirement | Current support |
|---|---|
| Browser | Chromium-based browsers have been tested; other browser engines remain unvalidated |
| WebAssembly and Web Workers | Required |
| Guest architecture | 32-bit x86 (i686), using the Alpine `x86` port |
| Guest memory | 128 or 256 MiB, plus browser overhead |
| Network | Required to retrieve static assets; no guest network access |
| Mobile | Plain terminal and local file transfer tested in an emulated 414 × 896 viewport; the interactive terminal still requires horizontal scrolling on narrow screens |

For the best experience with full-screen editors, use a desktop browser. Physical mobile devices and virtual keyboards have not yet been comprehensively tested.

## Building locally

The build requires Bash, Python 3, curl, tar and coreutils. Docker, npm, root privileges and a host VM are not required for the build.

```bash
git clone https://github.com/had-nu/terminus.git
cd terminus
git switch develop
./terminus.sh build
./terminus.sh dev
```

Open <http://127.0.0.1:5173/apps/web/index.html>. The local development server binds to loopback and serves an allowlist of application and runtime assets.

Available commands:

| Command | Purpose |
|---|---|
| `./terminus.sh build` | Fetch and verify dependencies, then assemble the runtime and both guest images |
| `./terminus.sh dev` | Build if needed and start the local static server |
| `./terminus.sh test` | Run the main Chromium browser regression suite |
| `./terminus.sh package` | Generate `dist/terminus-static.zip` for static hosting |
| `./terminus.sh clean` | Remove generated build artefacts |

Dependency versions and SHA-256/SHA-512 checksums are pinned. The build fails if an input does not match its expected hash. See [reproducibility](docs/reproducibility.md) and [Forge package provenance](docs/forge-packages.md).

### Testing

With Node.js, Python 3 and a Python virtual environment (where required), install the browser test dependencies:

```sh
python3 -m pip install playwright==1.62.0
python3 -m playwright install chromium
```

Run the maintained regression suites:

```sh
./terminus.sh test
node scripts/test-transfer-protocol.js
python3 scripts/test-forge.py
python3 scripts/test-interactive.py
python3 scripts/test-profiles.py
./terminus.sh package
python3 scripts/test-static.py
```

CI compares two builds, runs the browser tests and retains the static distribution as a build artefact. The earlier P0 test archive is preserved for reference, rather than treated as the current test suite.

## Project structure

```text
terminus/
├── apps/web/             Browser interface, worker and transfer protocol
├── scripts/              Build, packaging and maintained browser tests
├── scripts/guest/        Guest file-transfer helper
├── runtime/              Generated runtime assets (ignored by Git)
├── packages/             Reserved TypeScript interfaces and workspace packages
├── recipes/              Declarative proposals; not all are implemented
├── docs/                 Design records, evidence and release documentation
├── .github/workflows/    Build and browser-test automation
├── terminus.sh           Build, development and packaging launcher
└── LICENSE               GNU AGPL v3
```

## Roadmap

| Milestone | Status |
|---|---|
| P0: Alpine Linux boot in a browser worker | Implemented in Spike |
| P1: Interactive terminal | Implemented in Forge |
| P2: Immutable filesystem base with copy-on-write overlay | Planned |
| P3: Optional offline package profiles | Limited profile support in Forge |
| P4: Local file transfer with integrity checks | Implemented in Forge (1 MiB per file) |
| P5: Resource controls | Partially implemented; guest process and CPU quotas remain planned |
| P6: Further security review and threat modelling | Ongoing work; not an independent security audit |
| P7: Public preview and documentation | Public preview available |

Further work includes improving the mobile interactive terminal, testing other browsers and expanding the offline profiles within the existing local-execution model.

## Documentation

- [Forge release](docs/forge.md): current features, architecture and limits.
- [Package provenance](docs/forge-packages.md): optional offline tools and their sources.
- [Static deployment](docs/deployment.md): build, package and hosting instructions.
- [Reproducibility](docs/reproducibility.md): dependency pins and build verification.
- [Security and performance review](docs/security-performance.md): earlier review and hardening decisions.
- [Benchmarks](docs/benchmarks.md) and [P0 spike](docs/spike-p0.md): historical measurements and prototype evidence.
- [Original architecture](docs/architecture.md) and [design overview](docs/spec/README.md): historical design records; the Forge documentation describes the current implementation.

## Contributing

The `develop` branch is the integration branch, `main` is reserved for releases, and `feat/*` is used for individual features. Open pull requests against `develop`, use Conventional Commits and include the relevant test results. Keep changes consistent with the local-execution and privacy boundaries described above.

## Licence

terminus is licensed under the [GNU Affero General Public Licence v3 (AGPL-3.0)](LICENSE). Third-party components retain their respective licences. The static distribution includes the available licence notices and source references; see [Forge packages](docs/forge-packages.md) and [deployment](docs/deployment.md).

# Static distribution (preview)

This package is not a hosted Linux server. It serves only a web page, its
Worker, the pinned v86 runtime, and Alpine boot assets. Execution takes
place in the user's browser; no backend, accounts within Terminus, or
remote command execution.

## Build and validate

```sh
./terminus.sh clean
./terminus.sh build
./terminus.sh test
./terminus.sh package
python3 scripts/test-static.py
sha256sum dist/terminus-static.zip
```

The CI build performs the same repeatable build and tests and retains the
ZIP for 14 days. The ZIP is flat at extraction root; it contains the
runtime allowlist, `_headers`, entry page, 404 page, license notices and
asset checksums. No Git checkout, source archives, shell scripts, credentials
or build cache are served. Its largest asset is below 25 MiB.

## Hosting

Use a distinct origin from the portfolio (not another path on
had-nu.github.io). For example, a Cloudflare Pages project with static
assets and a unique pages.dev hostname, or a static-assets-only Worker on a
workers.dev hostname. Both support `_headers` and free static requests;
see the official [Pages headers](https://developers.cloudflare.com/pages/configuration/headers/),
[Pages direct upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
and [asset billing and limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).
Cloudflare currently recommends Workers Static Assets for new static projects.
Do not enable server-side functions, KV, network relays or analytics.
A provider account or existing deployment authorization is required.
For a Pages direct upload, upload the ZIP via the dashboard; if using
Workers Static Assets, unpack it and deploy its asset directory only.

After deployment, verify the *actual* response headers for both the page
and Worker (not only the HTML meta policy):

```sh
curl -fsSI https://YOUR-ISOLATED-HOST/apps/web/
curl -fsSI https://YOUR-ISOLATED-HOST/apps/web/p0-worker.js
curl -fsS https://YOUR-ISOLATED-HOST/SHA256SUMS
# Check the listed runtime/immutable/<sha256>/v86.wasm path for application/wasm.
```

The document CSP permits first-party workers only; the worker's policy also
allows its nested blob timer. The wasm MIME type must be application/wasm.
Boot, exercise synthetic shell commands, cancel boot, destroy, reset and
verify requests in browser devtools. Do not claim security until the actual
deployed headers and behavior have been checked. The public beta remains a
preview for benign use only; transfers are explicit and browser-local via a virtual serial port; no guest network relay or malware execution. Confirm all third-party binary redistribution and corresponding
source obligations before public release; upstream source pointers and
available licenses are in `licenses/`.

GitHub Pages under the portfolio's account shares host origin irrespective
of path and does not provide equivalent configurable Worker response CSP;
the existing feat/pages-deploy branch is not used.

Forge stores immutable runtime files under content-addressed paths with long-lived cache headers; HTML and interface scripts revalidate. The page alone permits xterm-generated inline style elements, while script CSP remains self-only plus WebAssembly. Verify the actual deployed CSP and Redirection behaviour.

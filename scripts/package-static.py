"""Package only runtime assets for an isolated static origin (no server code)."""
from pathlib import Path
import hashlib
import shutil
import zipfile
import sys
from serve import ASSETS, CSP

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist" / "terminus-static"
ZIP = ROOT / "dist" / "terminus-static.zip"
if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)
for path in sorted(ASSETS):
    source = ROOT / path.lstrip("/")
    if not source.is_file():
        raise FileNotFoundError(source)
    target = OUT / path.lstrip("/")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
    if target.stat().st_size >= 25 * 1024 * 1024:
        raise ValueError(f"Static asset exceeds provider limit: {path}")

(OUT / "index.html").write_text("""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>terminus</title><meta http-equiv="refresh" content="0;url=apps/web/"></head>
<body><p><a href="apps/web/">Open terminus</a></p></body></html>
""")
(OUT / "404.html").write_text("<!doctype html><meta charset=utf-8><title>Not found</title><p>Not found. <a href='/'>Return to terminus</a>.</p>\n")
# Exactly one CSP per path. Nested blob workers are permitted ONLY by the worker's policy.
headers = [
    "/*",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: no-referrer",
    "  X-Frame-Options: DENY",
    "  Cross-Origin-Resource-Policy: same-origin",
    "  Cross-Origin-Opener-Policy: same-origin",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "  Cache-Control: no-cache",
]
for path in ("/", "/index.html", "/apps/web", "/apps/web/", "/apps/web/index.html", "/404.html"):
    headers += ["", path, "  Content-Security-Policy: " + CSP]
headers += ["", "/apps/web/p0-worker.js", "  Content-Security-Policy: " + CSP.replace("worker-src 'self';", "worker-src 'self' blob:;")]
(OUT / "_headers").write_text("\n".join(headers) + "\n")
(OUT / "licenses").mkdir()
shutil.copyfile(ROOT / "LICENSE", OUT / "licenses" / "terminus-AGPL-3.0.txt")
shutil.copyfile(ROOT / "runtime/wasm/LICENSE.v86", OUT / "licenses" / "v86.txt")
(OUT / "licenses" / "sources.txt").write_text(
    "terminus source & build scripts: https://github.com/had-nu/terminus\n"
    "v86 source: https://github.com/copy/v86 (npm v86@0.5.553)\n"
    "Alpine Linux 3.22.8 x86: https://dl-cdn.alpinelinux.org/alpine/v3.22/releases/x86/\n"
    "Alpine package build sources: https://gitlab.alpinelinux.org/alpine/aports/-/tree/3.22-stable\n"
    "BIOS binary revision: https://github.com/copy/v86/tree/b8a39b11dd2076870699e6cac053556271b9bfab/bios\n"
    "SeaBIOS source: https://github.com/coreboot/seabios\n"
)
files = sorted(p for p in OUT.rglob("*") if p.is_file())
(OUT / "SHA256SUMS").write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(OUT)}\n" for p in files))
with zipfile.ZipFile(ZIP, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for source in sorted(p for p in OUT.rglob("*") if p.is_file()):
        # Stable file ordering and timestamps for a reproducible release bundle.
        info = zipfile.ZipInfo(source.relative_to(OUT).as_posix(), date_time=(1980,1,1,0,0,0))
        info.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(info, source.read_bytes())
print(f"Verified asset allowlist: {len(ASSETS)} runtime assets")
print(f"Static bundle: {ZIP} ({ZIP.stat().st_size} bytes)")

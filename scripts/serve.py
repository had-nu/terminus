"""Loopback-only static server; never expose the checkout or source archives."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import argparse
import mimetypes

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {
    "/apps/web/index.html", "/apps/web/p0.css", "/apps/web/p0-page.js",
    "/apps/web/p0-worker.js", "/apps/web/forge-transfer.js", "/runtime/terminal/xterm.js", "/runtime/terminal/xterm.css", "/runtime/wasm/libv86.js", "/runtime/wasm/v86.wasm",
    "/runtime/alpine/bios/seabios.bin", "/runtime/alpine/bios/vgabios.bin",
    "/runtime/alpine/out/vmlinuz-lts", "/runtime/alpine/out/initramfs-p0.cpio.gz", "/runtime/alpine/out/initramfs-forge-tools.cpio.gz",
}
CSP = ("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; "
       "style-src 'self'; worker-src 'self'; connect-src 'self'; "
       "base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'")

class Handler(BaseHTTPRequestHandler):
    def end_headers(self):
        policy = CSP
        if urlsplit(self.path).path == "/apps/web/index.html":
            policy = CSP.replace("style-src 'self';", "style-src 'self'; style-src-elem 'self' 'unsafe-inline';")
        if urlsplit(self.path).path == "/apps/web/p0-worker.js":
            # v86 uses a nested blob worker for timers. Main page stays self-only.
            policy = policy.replace("worker-src 'self';", "worker-src 'self' blob:;")
        self.send_header("Content-Security-Policy", policy)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def respond(self, send_body=True):
        path = urlsplit(self.path).path
        if path in ("/", "/apps/web/"):
            self.send_response(302)
            self.send_header("Location", "/apps/web/index.html")
            self.end_headers()
            return
        if path not in ASSETS:
            self.send_error(404)
            return
        file = ROOT / path.lstrip("/")
        if not file.is_file():
            self.send_error(404)
            return
        self.send_response(200)
        mime = mimetypes.guess_type(str(file))[0] or "application/octet-stream"
        if path.endswith(".wasm"):
            mime = "application/wasm"
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(file.stat().st_size))
        self.end_headers()
        if send_body:
            try:
                with file.open("rb") as source:
                    while chunk := source.read(65536):
                        self.wfile.write(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def do_GET(self): self.respond()
    def do_HEAD(self): self.respond(False)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("port", type=int, nargs="?", default=5173)
    args = parser.parse_args()
    print(f"terminus: http://127.0.0.1:{args.port}/apps/web/index.html", flush=True)
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()

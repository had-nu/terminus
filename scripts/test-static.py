"""Validate packaged static assets and their HTTP header policy in Chromium."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit
import hashlib, mimetypes, os, zipfile, tempfile, fnmatch
from playwright.sync_api import sync_playwright, expect
ROOT = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    site = Path(tmp)
    with zipfile.ZipFile(ROOT / "dist/terminus-static.zip") as archive:
        archive.extractall(site)
    for line in (site/"SHA256SUMS").read_text().splitlines():
        digest, name = line.split("  ",1)
        assert hashlib.sha256((site/name).read_bytes()).hexdigest() == digest
    rules = {}
    for line in (site/"_headers").read_text().splitlines():
        if line.startswith("/"):
            rules[line] = []
            key=line
        elif line.strip():
            header,val=line.strip().split(": ",1)
            rules[key].append((header,val))
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path=urlsplit(self.path).path
            if path=="/":
                file=site/"index.html"
            elif path=="/apps/web/":
                file=site/"apps/web/index.html"
            else:
                file=site/path.lstrip("/")
            if not file.resolve().is_relative_to(site) or not file.is_file() or file.name=="_headers":
                self.send_error(404);return
            body=file.read_bytes()
            self.send_response(200)
            for name,val in [pair for rule,values in rules.items() if fnmatch.fnmatch(path,rule) for pair in values]:
                self.send_header(name,val)
            self.send_header("Content-Type","application/wasm" if path.endswith(".wasm") else mimetypes.guess_type(str(file))[0] or "application/octet-stream")
            self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    Thread(target=server.serve_forever,daemon=True).start()
    url=f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        page=browser.new_page()
        requests=[];errors=[];console=[]
        page.on("request",lambda r: requests.append(r.url))
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("console",lambda m: console.append(m.text) if m.type=="error" else None)
        page.goto(url+"/");page.wait_for_url(url+"/apps/web/")
        assert page.request.get(url+"/.git/config").status==404
        assert page.request.get(url+"/runtime/wasm/v86-0.5.553.tgz").status==404
        document=page.request.get(url+"/apps/web/").headers
        worker=page.request.get(url+"/apps/web/p0-worker.js").headers
        assert "worker-src 'self';" in document["content-security-policy"]
        assert "worker-src 'self' blob:;" in worker["content-security-policy"]
        page.locator("#boot-btn").click()
        expect(page.locator("#status")).to_contain_text("environment ready",timeout=120000)
        page.locator("#input").fill("printf 'static_%s\\n' OK")
        page.locator("#input").press("Enter")
        expect(page.locator("#term")).to_contain_text("static_OK")
        page.locator("#toggle-terminal").click()
        expect(page.locator(".xterm-helper-textarea")).to_have_count(1)
        page.locator(".xterm-helper-textarea").focus()
        page.keyboard.type("printf 'interactive_%s\\n' OK",delay=12);page.keyboard.press("Enter")
        page.wait_for_timeout(600);page.locator("#toggle-terminal").click()
        expect(page.locator("#term")).to_contain_text("interactive_OK")
        assert any("/runtime/immutable/" in r and r.endswith("/xterm.js") for r in requests)
        assert not any("Content Security Policy" in e for e in console),console
        assert all(r.startswith((url+"/","blob:"+url+"/")) for r in requests)
        wasm_url=next(u for u in requests if u.endswith("/v86.wasm"))
        wasm_response=page.request.get(wasm_url)
        digest=hashlib.sha256(wasm_response.body()).hexdigest()
        assert "/runtime/immutable/"+digest+"/" in wasm_url
        assert "immutable" in wasm_response.headers["cache-control"]
        assert "no-cache" in document["cache-control"]
        assert not errors,errors
        print("PASS ZIP integrity, root navigation, separate worker CSP, asset allowlist, real shell, content-addressed cache and local-only requests",flush=True)
        page.locator("#destroy-btn").click()
        browser.close()
    server.shutdown()

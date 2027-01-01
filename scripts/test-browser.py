"""Real browser regression and boot benchmark. Requires playwright + Chromium."""
import os
import time
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from serve import Handler

server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
url = base + "/apps/web/index.html"
def command(p, cmd, result, timeout=15000):
    p.locator("#input").fill(cmd)
    p.locator("#input").press("Enter")
    expect(p.locator("#term")).to_contain_text(result, timeout=timeout)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    page = browser.new_page(viewport={"width": 960, "height": 720})
    errors, requests, sizes = [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.on("response", lambda r: sizes.append(int(r.headers.get("content-length", "0"))))
    page.goto(url)
    assert page.locator("#input").is_disabled()
    assert not any("/runtime/" in u for u in requests)
    print("PASS lazy runtime boot", flush=True)
    assert page.request.get(base+"/.git/config").status == 404
    assert page.request.get(base+"/runtime/wasm/v86-0.5.553.tgz").status == 404
    assert "worker-src 'self' blob:" in page.request.get(base+"/apps/web/p0-worker.js").headers["content-security-policy"]
    assert "worker-src 'self';" in page.request.get(url).headers["content-security-policy"]
    print("PASS static asset allowlist and separate CSP headers", flush=True)
    page.locator("#boot-btn").click()
    expect(page.locator("#destroy-btn")).to_be_enabled()
    page.locator("#destroy-btn").click()
    expect(page.locator("#status")).to_have_text("session destroyed")
    expect(page.locator("#boot-btn")).to_be_enabled()
    print("PASS cancel during boot", flush=True)
    requests.clear(); sizes.clear()
    t = time.monotonic(); page.locator("#boot-btn").click()
    expect(page.locator("#status")).to_contain_text("environment ready", timeout=120000)
    print("BOOT", page.locator("#status").inner_text(), "wall_s", round(time.monotonic()-t,3), "response_bytes", sum(sizes), flush=True)
    command(page, "printf 'terminus_%s\\n' OK", "terminus_OK")
    command(page, "test \"$(uname -m)\" = i686 && test \"$(cat /etc/alpine-release)\" = 3.22.8 && printf 'platform_%s\\n' OK", "platform_OK")
    # Transfer actual legacy command cases, testing unique markers and exit status rather than echoed input.
    for name, check in [
        ("shell", 'test -n "$0"'),
        ("cwd", 'test "$(pwd)" = /root || test "$(pwd)" = /'),
        ("directories", 'test -d /bin && test -d /etc && test -d /proc'),
        ("apk", 'apk --version >/dev/null'),
        ("processes", 'ps >/dev/null'),
        ("memory", 'grep -q "^MemTotal:" /proc/meminfo'),
        ("pipe", 'test "$(printf "one\\ntwo\\n" | grep one)" = one'),
        ("environment", 'test -n "$HOME" && test -n "$PATH"'),
        ("file", 'printf data >/tmp/testfile && test "$(cat /tmp/testfile)" = data'),
        ("and", 'true && true'),
        ("or", 'false || true'),
        ("subshell", '(test 1 = 1)'),
        ("substitution", 'test "$(echo 42)" = 42'),
        ("loop", 'test "$(for i in 1 2 3; do printf "%s" "$i"; done)" = 123'),
    ]:
        command(page, f"({check}) && printf '{name}_%s\\n' OK", f"{name}_OK")
    print("PASS 14 migrated legacy shell cases",flush=True)
    command(page, "printf 'secret' >/tmp/session_marker; printf 'created_%s\\n' OK", "created_OK")
    command(page, "printf '<script>%s</script>\\n' X", "<script>X</script>")
    assert not page.locator("#term script").count()
    command(page, "printf '\\033[31mcolor_%s\\033[0m\\n' OK", "\ncolor_OK\n")
    assert "\x1b" not in page.locator("#term").inner_text()
    print("PASS shell commands, ANSI filtering and literal output", flush=True)
    # Exercise transcript limit independently of the serial hardware speed.
    page.evaluate("append('x'.repeat(200000))")
    assert len(page.locator("#term").inner_text()) <= 65600
    assert "[Earlier output omitted]" in page.locator("#term").inner_text()
    for width in (320, 390, 960):
        page.set_viewport_size({"width":width,"height":720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("PASS transcript cap and responsive widths",flush=True)
    command(page, "test -z \"$(ip route | grep '^default')\" && printf 'network_%s\\n' isolated", "network_isolated")
    assert not any(not u.startswith((base+"/", "blob:"+base+"/")) for u in requests), requests
    before = len(requests)
    # Finite, benign output stress, followed by immediate destroy.
    page.locator("#input").fill("yes x | head -n 90000")
    page.locator("#input").press("Enter")
    page.wait_for_timeout(1500)
    assert len(page.locator("#term").inner_text()) <= 65600
    t = time.monotonic(); page.locator("#destroy-btn").click()
    expect(page.locator("#status")).to_have_text("session destroyed")
    assert not page.locator("#term").inner_text()
    assert len(requests) == before
    print("PASS output bounded, destroy_s",round(time.monotonic()-t,3),flush=True)
    page.locator("#boot-btn").click()
    expect(page.locator("#status")).to_contain_text("environment ready",timeout=120000)
    command(page, "test ! -e /tmp/session_marker && printf 'reset_%s\\n' OK", "reset_OK")
    print("PASS session reset",flush=True)
    page.locator("#destroy-btn").click()
    assert not errors, errors
    browser.close()
server.shutdown()

"""Real controlling TTY, line editor and interruption in browser."""
import os,time
from playwright.sync_api import sync_playwright,expect
from http.server import ThreadingHTTPServer
from threading import Thread
from serve import Handler
s=ThreadingHTTPServer(("127.0.0.1",0),Handler)
Thread(target=s.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{s.server_port}"
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
 p=b.new_page(viewport={"width":1000,"height":800})
 errors=[];console=[];requests=[]
 p.on("pageerror",lambda e: errors.append(str(e)))
 p.on("console",lambda m: console.append(m.text) if m.type=="error" else None)
 p.on("request",lambda r:requests.append(r.url))
 p.goto(base+"/apps/web/index.html");p.locator("#boot-btn").click()
 expect(p.locator("#status")).to_contain_text("environment ready",timeout=120000)
 print("BOOT",p.locator("#status").inner_text(),flush=True)
 def run(c,expected):
  p.locator("#input").fill(c);p.locator("#input").press("Enter");expect(p.locator("#term")).to_contain_text(expected,timeout=15000)
 run("tty; printf 'tty_%s\\n' OK","tty_OK")
 assert "/dev/ttyS0" in p.locator("#term").inner_text()
 print("PASS controlling tty",flush=True)
 p.locator("#toggle-terminal").click()
 expect(p.locator(".xterm-helper-textarea")).to_have_count(1)
 expect(p.locator("#interactive-shell")).to_be_visible()
 p.locator(".xterm-helper-textarea").focus()
 p.keyboard.type("vi /work/note.txt",delay=10);p.keyboard.press("Enter")
 p.wait_for_timeout(500);p.keyboard.press("i");p.keyboard.type("Forge document",delay=12);p.keyboard.press("Escape");p.wait_for_timeout(600);p.keyboard.type(":wq",delay=80);p.keyboard.press("Enter")
 p.wait_for_timeout(1500)
 p.screenshot(path="/tmp/forge-interactive.png")
 p.locator("#toggle-terminal").click()
 run("cat /work/note.txt; printf 'editor_%s\\n' OK","editor_OK")
 assert "Forge document" in p.locator("#term").inner_text()
 print("PASS vi creates and saves document",flush=True)
 p.locator("#files-panel summary").click()
 p.locator("#arm-export").click()
 p.locator("#input").fill("forge export /work/note.txt");p.locator("#input").press("Enter")
 expect(p.locator("#transfer-status")).to_contain_text("Verified",timeout=30000)
 with p.expect_download(timeout=10000) as d:p.locator("#download-export").click()
 assert b"Forge document" in d.value.path().read_bytes()
 p.locator("#cancel-transfer").click();p.locator("#files-panel summary").click()
 print("PASS edited document exported to host",flush=True)
 p.locator("#input").fill("sleep 30");p.locator("#input").press("Enter");p.wait_for_timeout(500);p.locator("#interrupt-btn").click()
 run("printf 'interrupt_%s\\n' OK","interrupt_OK")
 print("PASS Ctrl+C interrupts guest foreground job",flush=True)
 p.locator("#input").press("ArrowUp");assert p.locator("#input").input_value()=="printf 'interrupt_%s\\n' OK"
 print("PASS session history",flush=True)
 p.locator("#destroy-btn").click()
 assert not errors,errors;print("CONSOLE",console[:4],flush=True)
 assert not any("Content Security Policy" in c for c in console),console
 assert all(u.startswith((base+"/","blob:"+base+"/")) for u in requests),requests
 b.close()
s.shutdown()

"""Measure memory presets and validate optional signed offline tools."""
import os,time,re
from playwright.sync_api import sync_playwright,expect
from http.server import ThreadingHTTPServer
from threading import Thread
from serve import Handler
s=ThreadingHTTPServer(("127.0.0.1",0),Handler)
Thread(target=s.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{s.server_port}"
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
 for profile,mem in [("base","128"),("tools","256"),("tools","128")]:
  p=b.new_page(viewport={"width":960,"height":800})
  requests=[];errors=[];p.on("request",lambda r:requests.append(r.url));p.on("pageerror",lambda e: errors.append(str(e)))
  p.goto(base+"/apps/web/index.html");p.locator("#profile").select_option(profile);p.locator("#memory").select_option(mem);p.locator("#boot-btn").click()
  expect(p.locator("#status")).to_contain_text("environment ready",timeout=120000)
  print(profile,mem,p.locator("#status").inner_text(),flush=True)
  def cmd(c,expected):
   p.locator("#input").fill(c);p.locator("#input").press("Enter");expect(p.locator("#term")).to_contain_text(expected,timeout=20000)
  cmd("grep '^MemTotal:' /proc/meminfo; printf 'memory_%s\\n' OK","memory_OK")
  raw=p.locator("#term").inner_text();m=int(re.search(r"MemTotal:\s+(\d+) kB",raw).group(1));assert (mem=="128" and m<130000) or (mem=="256" and m>200000),raw
  print("Guest MemTotal",m,"kB",flush=True)
  if profile=="tools":
   assert "Forensic profile ready:" in raw,raw
   cmd("printf 'abc' >/work/demo; file /work/demo; printf '{\"a\":2}' | jq -r .a; openssl version; nano --version | head -1; printf 'tools_%s\\n' OK","tools_OK")
   raw=p.locator("#term").inner_text()
   assert "ASCII text" in raw and "OpenSSL 3.5.10" in raw and "GNU nano" in raw,raw
   assert "initramfs-forge-tools.cpio.gz" in " ".join(requests)
   print("PASS signed offline profile",flush=True)
  else:
   assert not any("initramfs-forge-tools" in r for r in requests)
   assert not any("xterm.js" in r for r in requests)
   print("PASS essentials no extra assets",flush=True)
  assert all(r.startswith((base+"/","blob:"+base+"/")) for r in requests),requests
  assert not errors,errors;p.locator("#destroy-btn").click();p.close()
 b.close()
s.shutdown()

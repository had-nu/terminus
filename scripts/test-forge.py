"""Browser/guest file transfer regression with synthetic data only."""
import os,hashlib,time
from playwright.sync_api import sync_playwright,expect
from http.server import ThreadingHTTPServer
from threading import Thread
from serve import Handler
s=ThreadingHTTPServer(("127.0.0.1",0),Handler)
Thread(target=s.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{s.server_port}"
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
 p=b.new_page(viewport={"width":960,"height":800})
 errors=[];requests=[];p.on("pageerror",lambda e: errors.append(str(e)));p.on("request",lambda r:requests.append(r.url))
 p.goto(base+"/apps/web/index.html");p.locator("#boot-btn").click()
 expect(p.locator("#status")).to_contain_text("environment ready",timeout=120000)
 print("BOOT",p.locator("#status").inner_text(),flush=True)
 p.locator("#files-panel summary").click()
 def cmd(c):p.locator("#input").fill(c);p.locator("#input").press("Enter")
 def roundtrip(name, data):
  start=time.monotonic();digest=hashlib.sha256(data).hexdigest()
  p.locator("#import-file").set_input_files({"name":name,"mimeType":"application/octet-stream","buffer":data})
  p.locator("#stage-import").click()
  expect(p.locator("#transfer-status")).to_contain_text("Staged",timeout=10000)
  expect(p.locator("#transfer-status")).to_contain_text(digest)
  cmd("forge import")
  expect(p.locator("#transfer-status")).to_contain_text("Guest confirmed",timeout=180000)
  expect(p.locator("#term")).to_contain_text("Imported",timeout=20000)
  p.locator("#arm-export").click()
  cmd("forge export /work/inbox/"+name)
  expect(p.locator("#transfer-status")).to_contain_text("Verified",timeout=180000)
  expect(p.locator("#transfer-status")).to_contain_text(digest)
  with p.expect_download(timeout=10000) as d:p.locator("#download-export").click()
  assert d.value.path().read_bytes()==data
  p.locator("#cancel-transfer").click()
  print("PASS",name,len(data),"bytes",round(time.monotonic()-start,2),"s",flush=True)
 roundtrip("first.bin",b"a\x00\xff\nZ")
 roundtrip("empty.bin",b"")
 roundtrip("binary.bin",bytes(range(256))*64)
 roundtrip("boundary.bin",bytes(range(256))*4096)
 assert all(u.startswith((base+"/","blob:"+base+"/")) for u in requests),requests
 p.locator("#import-file").set_input_files({"name":"too-large.bin","mimeType":"application/octet-stream","buffer":bytes(1048577)})
 p.locator("#stage-import").click()
 expect(p.locator("#transfer-status")).to_contain_text("exceeds")
 print("PASS oversized input rejected",flush=True)
 p.locator("#destroy-btn").click()
 assert p.locator("#download-export").is_disabled()
 print("PASS session reset clears transfer",flush=True)
 assert not errors,errors
 b.close()
s.shutdown()

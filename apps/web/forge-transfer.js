"use strict";
// Dedicated byte channel. No host paths, shared filesystem, shell interpolation,
// network, persistence or automatic download. One explicitly armed transfer.
const FORGE_FILE_LIMIT = 1024 * 1024;
const FORGE_CHUNK = 1024;
const FORGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const FORGE_HASH = /^[0-9a-f]{64}$/;
async function forgeHash(data) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, n => n.toString(16).padStart(2, "0")).join("");
}
class ForgeTransfer {
  constructor(sendBytes, post) {
    this.send = sendBytes; this.post = post;
    this.mode = ""; this.line = ""; this.discard = false; this.timer = null;
    this.state = null;
  }
  write(text) { this.send(new TextEncoder().encode(text)); }
  clear() {
    clearTimeout(this.timer);
    this.mode = ""; this.state = null; this.line = ""; this.discard = false;
  }
  status(message, kind = "info", busy = false) {
    this.post({type:"transfer-status",message,kind,busy});
  }
  deadline() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.clear(); this.status("Transfer expired. Re-arm when ready.", "error");
    }, 180000);
  }
  reject(message) {
    this.clear(); this.status(message, "error"); this.write("ERR\n");
  }
  async stage(data, name) {
    if (this.mode || !(data instanceof ArrayBuffer) || data.byteLength > FORGE_FILE_LIMIT || !FORGE_NAME.test(name)) {
      this.status("Invalid file or another transfer is active.", "error", !!this.mode);
      return;
    }
    const token = {data:new Uint8Array(data),name,offset:0};
    this.mode="hashing"; this.state=token; this.deadline();
    try { token.hash=await forgeHash(data); }
    catch { this.clear(); this.status("SHA-256 unavailable.", "error"); return; }
    if (this.state !== token) return;
    this.mode="import-armed";
    this.status(`Staged ${name} (${data.byteLength} bytes). Run forge import. SHA-256: ${token.hash}`, "info", true);
  }
  armExport() {
    if (this.mode) {this.status("Another transfer is active.", "error", true);return;}
    this.mode="export-armed"; this.deadline();
    this.status("Armed. Run forge export FILE in the guest.", "info", true);
  }
  byte(n) {
    if (this.mode === "export-data") {
      const t=this.state;
      t.data[t.offset++]=n;
      if(t.offset%65536===0 && t.offset<t.data.length)this.status(`Receiving ${t.offset}/${t.data.length} bytes…`,"info",true);
      if (t.offset===t.data.length) this.finishExport(t);
      return;
    }
    // Bounded ASCII framing; invalid/oversized lines are discarded until newline.
    if (n===10) {
      if (!this.discard) this.handleLine(this.line);
      this.line=""; this.discard=false;
    } else if (!this.discard) {
      if (n<32 || n>126 || this.line.length>=180) {
        this.line=""; this.discard=true;
      } else this.line+=String.fromCharCode(n);
    }
  }
  handleLine(line) {
    if (line==="I") {
      if (this.mode!=="import-armed") return;
      const t=this.state;
      this.mode="import-data";
      this.write(`OK ${t.data.length} ${t.hash} ${t.name}\n`);
      return;
    }
    if (line==="R" && this.mode==="import-data") {
      const t=this.state;
      if (t.offset>=t.data.length) {this.reject("Unexpected import chunk request.");return;}
      const end=Math.min(t.offset+FORGE_CHUNK,t.data.length);
      this.send(t.data.subarray(t.offset,end));t.offset=end;
      if(t.offset%65536===0 && t.offset<t.data.length)this.status(`Sending ${t.offset}/${t.data.length} bytes…`,"info",true);
      return;
    }
    if (line.startsWith("K ") && this.mode==="import-data") {
      const t=this.state;
      const verified=t.offset===t.data.length && line.slice(2)===t.hash;
      this.clear();
      this.status(verified ? `Guest confirmed ${t.name} · SHA-256 ${t.hash}` : "Guest reported invalid import integrity.", verified?"ok":"error");
      return;
    }
    if (line==="X" && this.mode==="import-data") {this.clear();this.status("Guest rejected import; bytes discarded.","error");return;}
    if (line.startsWith("E ")) {
      if (this.mode!=="export-armed") return;
      const m=/^E (0|[1-9][0-9]{0,6}) ([0-9a-f]{64}) ([A-Za-z0-9][A-Za-z0-9._-]{0,63})$/.exec(line);
      if (!m || Number(m[1])>FORGE_FILE_LIMIT) {this.reject("Export metadata invalid or exceeds 1 MiB.");return;}
      const t={data:new Uint8Array(Number(m[1])),hash:m[2],name:m[3],offset:0};
      this.state=t;this.mode="export-data";this.write("OK\n");
      if (!t.data.length) this.finishExport(t);
    }
  }
  async finishExport(t) {
    this.mode="verifying";
    let digest;
    try {digest=await forgeHash(t.data);} catch {if(this.state===t)this.reject("SHA-256 unavailable.");return;}
    if (this.state!==t) return;
    if (digest!==t.hash) {this.reject("Export SHA-256 mismatch; bytes discarded.");return;}
    this.clear();this.write("OK\n");
    this.post({type:"transfer-export",name:t.name,hash:digest,data:t.data.buffer},[t.data.buffer]);
  }
}

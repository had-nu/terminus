"use strict";

// Resolve relative to the project root even when hosted below a URL prefix.
const root = new URL("../../", self.location.href);
const asset = path => new URL(path, root).href;
importScripts(asset("runtime/wasm/libv86.js"), asset("apps/web/forge-transfer.js"));

const MAX_BUFFER = 65536;
const BATCH = 4096;
const decoder = new TextDecoder();
let emulator = null;
let transfer = null;
let ready = false;
let started = 0;
let buf = new Uint8Array(MAX_BUFFER);
let length = 0;
let dropped = 0;
let scheduled = false;
let awaitingAck = false;
let tail = "";
// Plain-text terminal: preserve UTF-8 but suppress terminal control sequences
// across message boundaries; no OSC title/clipboard/hyperlink processing.
let ansi = "text";
function sanitize(text) {
  let result = "";
  for (const ch of text) {
    const n = ch.codePointAt(0);
    if (ansi === "stringEscape") {
      ansi = ch === "\\" ? "text" : "string";
    } else if (ansi === "string") {
      if (ch === "\x07" || n === 0x9c) ansi = "text";
      else if (ch === "\x1b") ansi = "stringEscape";
    } else if (ansi === "csi") {
      if (n >= 0x40 && n <= 0x7e) ansi = "text";
      else if (ch === "\x1b") ansi = "escape";
    } else if (ansi === "escapeIntermediate") {
      if (n >= 0x30 && n <= 0x7e) ansi = "text";
    } else if (ansi === "escape") {
      if (ch === "[") ansi = "csi";
      else if ("]P^_X".includes(ch)) ansi = "string";
      else if (n >= 0x20 && n <= 0x2f) ansi = "escapeIntermediate";
      else ansi = "text";
    } else if (ch === "\x1b") ansi = "escape";
    else if (n === 0x9b) ansi = "csi";
    else if ([0x90, 0x98, 0x9d, 0x9e, 0x9f].includes(n)) ansi = "string";
    else if (ch === "\n" || ch === "\r" || ch === "\t" || (n >= 0x20 && !(n >= 0x7f && n <= 0x9f))) result += ch;
  }
  return result;
}

// A second presentation mode permits bounded VT cursor/control sequences.
// OSC, DCS and other string controls remain suppressed, including links/clipboard.
let interactive = false;
let vtState="text", vtSequence="";
function filterVT(text) {
  let out="";
  for (const ch of text) {
    const n=ch.codePointAt(0);
    if(vtState==="stringEsc") {vtState=ch==="\\"?"text":"string";continue;}
    if(vtState==="string") {
      if(n===7||n===0x9c)vtState="text";
      else if(n===27)vtState="stringEsc";
      continue;
    }
    if(vtState==="csi") {
      if(n>=0x40&&n<=0x7e) {
        if(vtSequence.length<=64&&"@ABCDEFGHJKLMPSTXabdefghilmrsu".includes(ch))out+="\x1b["+vtSequence+ch;
        vtState="text";vtSequence="";
      } else if(n===27){vtState="escape";vtSequence="";}
      else if(vtSequence.length<64&&n>=0x20&&n<=0x3f)vtSequence+=ch;
      else {vtState="csiDiscard";vtSequence="";}
      continue;
    }
    if(vtState==="csiDiscard"){if(n>=0x40&&n<=0x7e)vtState="text";continue;}
    if(vtState==="escape") {
      if(ch==="["){vtState="csi";vtSequence="";}
      else if("]P^_X".includes(ch))vtState="string";
      else if(n>=0x20&&n<=0x2f)vtState="intermediate";
      else {if("78DEMc".includes(ch))out+="\x1b"+ch;vtState="text";}
      continue;
    }
    if(vtState==="intermediate"){if(n>=0x30&&n<=0x7e)vtState="text";continue;}
    if(n===27){vtState="escape";continue;}
    if(n===0x9b){vtState="csi";vtSequence="";continue;}
    if([0x90,0x98,0x9d,0x9e,0x9f].includes(n)){vtState="string";continue;}
    if([8,9,10,13].includes(n)||(n>=0x20&&!(n>=0x7f&&n<=0x9f)))out+=ch;
  }
  return out;
}

function post(msg) { self.postMessage(msg); }

function schedule() {
  if (scheduled || awaitingAck || !length) return;
  scheduled = true;
  setTimeout(flush, 16);
}
function flush() {
  scheduled = false;
  if (!length || awaitingAck) return;
  const count = Math.min(BATCH, length);
  const prefix = dropped ? "[Output omitted while terminal was busy]\n" : "";
  dropped = 0;
  const decoded=decoder.decode(buf.subarray(0,count),{stream:true});
  const data=prefix+sanitize(decoded);
  const terminal=interactive?prefix+filterVT(decoded):undefined;
  buf.copyWithin(0, count, length);
  length -= count;
  awaitingAck = true;
  post({ type: "output", data, terminal });
}
function onByte(byte) {
  // Readiness detection must survive batch boundaries. The guest emits its shell prompt.
  if (!ready) {
    tail = (tail + String.fromCharCode(byte)).slice(-64);
    if (tail.endsWith("terminus:~# ")) {
      ready = true;
      post({ type: "ready", boot_ms: Math.round(performance.now() - started) });
    }
  }
  if (length === MAX_BUFFER) {
    dropped++;
    return;
  }
  buf[length++] = byte;
  schedule();
}

self.onmessage = event => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "output-ack") {
    awaitingAck = false;
    schedule();
    return;
  }
  if (msg.type === "stage-import" && ready && transfer) {
    transfer.stage(msg.data, msg.name); return;
  }
  if (msg.type === "arm-export" && ready && transfer) {
    transfer.armExport(); return;
  }
  if (msg.type === "cancel-transfer" && transfer) {
    transfer.clear(); transfer.status("Transfer cancelled."); return;
  }
  if (msg.type === "terminal-mode" && ready) {interactive=msg.enabled===true;vtState="text";vtSequence="";return;}
  if (msg.type === "input") {
    if (ready && emulator && typeof msg.data === "string" && msg.data.length <= 4097) {
      const bytes=new TextEncoder().encode(msg.data);
      if(bytes.length<=4097)emulator.serial_send_bytes(0,bytes);
    }
    return;
  }
  if (msg.type !== "boot" || emulator) return;
  const mem=msg.memory===128?128:256;
  const initramfs=msg.profile==="tools"?"initramfs-forge-tools.cpio.gz":"initramfs-p0.cpio.gz";
  started = performance.now();
  post({ type: "status", phase: "initializing" });
  try {
    emulator = new V86({
      wasm_path: asset("runtime/wasm/v86.wasm"),
      bios: { url: asset("runtime/alpine/bios/seabios.bin") },
      vga_bios: { url: asset("runtime/alpine/bios/vgabios.bin") },
      bzimage: { url: asset("runtime/alpine/out/vmlinuz-lts") },
      initrd: { url: asset("runtime/alpine/out/"+initramfs) },
      cmdline: "console=ttyS0 quiet loglevel=3",
      memory_size: mem * 1024 * 1024,
      uart1: true,
      fastboot: true,
      autostart: true,
      disable_keyboard: true,
      disable_mouse: true,
      disable_speaker: true,
      // No network relay, fetch adapter, filesystem bridge or shared VM state.
    });
    transfer = new ForgeTransfer(bytes => emulator.serial_send_bytes(1,bytes),
      (message, objects) => self.postMessage(message, objects || []));
    emulator.add_listener("serial1-output-byte", byte => transfer.byte(byte));
    emulator.add_listener("download-progress", e => post({
      type: "download", loaded: e.loaded, total: e.total,
    }));
    emulator.add_listener("emulator-started", () => {
      emulator.serial_set_carrier_detect(0,true);
      emulator.serial_set_carrier_detect(1,true);
      post({ type: "status", phase: "booting" });
    });
    emulator.add_listener("serial0-output-byte", onByte);
    emulator.add_listener("download-error", () => post({ type: "error", message: "Failed to load runtime assets" }));
  } catch {
    post({ type: "error", message: "Failed to initialize runtime" });
  }
};

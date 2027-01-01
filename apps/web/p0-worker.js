"use strict";

// Resolve relative to the project root even when hosted below a URL prefix.
const root = new URL("../../", self.location.href);
const asset = path => new URL(path, root).href;
importScripts(asset("runtime/wasm/libv86.js"));

const MAX_BUFFER = 65536;
const BATCH = 4096;
const decoder = new TextDecoder();
let emulator = null;
let ready = false;
let started = 0;
let buf = new Uint8Array(MAX_BUFFER);
let length = 0;
let dropped = 0;
let scheduled = false;
let awaitingAck = false;
let tail = "";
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
  const data = prefix + decoder.decode(buf.subarray(0, count), { stream: true });
  buf.copyWithin(0, count, length);
  length -= count;
  awaitingAck = true;
  post({ type: "output", data });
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
  if (msg.type === "input") {
    if (ready && emulator && typeof msg.data === "string" && msg.data.length <= 4097) {
      emulator.serial0_send(msg.data);
    }
    return;
  }
  if (msg.type !== "boot" || emulator) return;
  started = performance.now();
  post({ type: "status", phase: "initializing" });
  try {
    emulator = new V86({
      wasm_path: asset("runtime/wasm/v86.wasm"),
      bios: { url: asset("runtime/alpine/bios/seabios.bin") },
      vga_bios: { url: asset("runtime/alpine/bios/vgabios.bin") },
      bzimage: { url: asset("runtime/alpine/out/vmlinuz-lts") },
      initrd: { url: asset("runtime/alpine/out/initramfs-p0.cpio.gz") },
      cmdline: "console=ttyS0 quiet loglevel=3",
      memory_size: 256 * 1024 * 1024,
      fastboot: true,
      autostart: true,
      disable_keyboard: true,
      disable_mouse: true,
      disable_speaker: true,
      // No network relay, fetch adapter, filesystem bridge or shared VM state.
    });
    emulator.add_listener("download-progress", e => post({
      type: "download", loaded: e.loaded, total: e.total,
    }));
    emulator.add_listener("emulator-started", () => post({ type: "status", phase: "booting" }));
    emulator.add_listener("serial0-output-byte", onByte);
    emulator.add_listener("download-error", () => post({ type: "error", message: "Failed to load runtime assets" }));
  } catch {
    post({ type: "error", message: "Failed to initialize runtime" });
  }
};

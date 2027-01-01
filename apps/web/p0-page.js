"use strict";

const term = document.getElementById("term");
const statusEl = document.getElementById("status");
const input = document.getElementById("input");
const bootBtn = document.getElementById("boot-btn");
const destroyBtn = document.getElementById("destroy-btn");
const sessionEl = document.getElementById("session-id");
const MAX_TRANSCRIPT = 65536;
const BOOT_TIMEOUT = 120000;
let worker = null;
let bootTimer;
let ready = false;
let transcript = "";
let clipped = false;

function setStatus(text, cls = "") {
  statusEl.textContent = text;
  statusEl.className = cls;
}

function append(data) {
  const follow = term.scrollHeight - term.scrollTop - term.clientHeight < 40;
  transcript += data.replace(/\r/g, "");
  if (transcript.length > MAX_TRANSCRIPT) {
    transcript = transcript.slice(-MAX_TRANSCRIPT);
    clipped = true;
  }
  term.textContent = (clipped ? "[Earlier output omitted]\n" : "") + transcript;
  if (follow) term.scrollTop = term.scrollHeight;
}

function stop(reason, error = false) {
  clearTimeout(bootTimer);
  const old = worker;
  worker = null;
  ready = false;
  if (old) old.terminate(); // Does not depend on guest cooperation.
  input.value = "";
  input.disabled = true;
  bootBtn.disabled = false;
  destroyBtn.disabled = true;
  sessionEl.textContent = "";
  transcript = "";
  clipped = false;
  term.textContent = "";
  setStatus(reason, error ? "error" : "");
}

function boot() {
  if (worker) return;
  transcript = "";
  clipped = false;
  term.textContent = "";
  sessionEl.textContent = "Session: " + crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
  setStatus("initializing environment…");
  bootBtn.disabled = true;
  destroyBtn.disabled = false;
  let active;
  try {
    active = new Worker("./p0-worker.js");
    worker = active;
  } catch {
    stop("Unable to start worker", true);
    return;
  }
  bootTimer = setTimeout(() => {
    if (worker === active && !ready) stop("Boot timed out — retry available", true);
  }, BOOT_TIMEOUT);

  active.onmessage = event => {
    if (worker !== active) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "status":
        if (msg.phase === "booting") setStatus("starting runtime…");
        break;
      case "download":
        if (Number.isFinite(msg.total) && msg.total > 0) {
          const percent = Math.max(0, Math.min(100, Math.round(msg.loaded / msg.total * 100)));
          setStatus("downloading runtime " + percent + "%");
        }
        break;
      case "output":
        if (typeof msg.data === "string") {
          append(msg.data.slice(-MAX_TRANSCRIPT));
          active.postMessage({ type: "output-ack" });
        }
        break;
      case "ready":
        if (ready) break;
        ready = true;
        clearTimeout(bootTimer);
        setStatus("environment ready — " + Number(msg.boot_ms) + " ms", "ready");
        input.disabled = false;
        input.focus();
        break;
      case "error":
        stop(String(msg.message).slice(0, 256), true);
        break;
    }
  };
  active.onerror = () => {
    if (worker === active) stop("Worker error — retry available", true);
  };
  active.postMessage({ type: "boot" });
}

input.addEventListener("keydown", e => {
  if (e.key !== "Enter" || !worker || !ready) return;
  if (input.value.length > 4096) return;
  worker.postMessage({ type: "input", data: input.value + "\n" });
  input.value = "";
});
bootBtn.addEventListener("click", boot);
destroyBtn.addEventListener("click", () => stop("session destroyed"));
addEventListener("pagehide", () => stop("session destroyed"));

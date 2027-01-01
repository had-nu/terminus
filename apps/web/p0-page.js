"use strict";

const term = document.getElementById("term");
const statusEl = document.getElementById("status");
const input = document.getElementById("input");
const bootBtn = document.getElementById("boot-btn");
const destroyBtn = document.getElementById("destroy-btn");
const sessionEl = document.getElementById("session-id");
const profileEl=document.getElementById("profile");
const memoryEl=document.getElementById("memory");
const fileInput = document.getElementById("import-file");
const stageBtn = document.getElementById("stage-import");
const armBtn = document.getElementById("arm-export");
const downloadBtn = document.getElementById("download-export");
const cancelBtn = document.getElementById("cancel-transfer");
const transferStatus = document.getElementById("transfer-status");
const MAX_FILE = 1024*1024;
let transferBusy = false;
let exported = null;
let downloadURL = null;
let transferGeneration = 0;
function transferText(text, kind="") {
  transferStatus.textContent=text; transferStatus.className=kind;
}
function transferControls() {
  fileInput.disabled=!ready||transferBusy;
  stageBtn.disabled=!ready||transferBusy||!fileInput.files.length;
  armBtn.disabled=!ready||transferBusy||!!exported;
  cancelBtn.disabled=!ready||(!transferBusy&&!exported);
  downloadBtn.disabled=!ready||!exported;
  cancelBtn.textContent=exported?"Clear export":"Cancel transfer";
}
function releaseExport() {
  if(downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL=null; exported=null;
}
function clearTransfer() {
  transferGeneration++;
  transferBusy=false; fileInput.value=""; releaseExport();
  transferText("Boot the VM to transfer files.");transferControls();
}
function safeName(name) {
  let n=name.replace(/[^A-Za-z0-9._-]/g,"_").replace(/^[^A-Za-z0-9]+/,"").slice(0,64);
  return n || "file.bin";
}
fileInput.addEventListener("change", transferControls);
stageBtn.addEventListener("click", async () => {
  if(!worker||!ready||transferBusy||!fileInput.files.length) return;
  const file=fileInput.files[0], active=worker, gen=++transferGeneration;
  if(file.size>MAX_FILE) {transferText("File exceeds 1 MiB.", "error");fileInput.value="";transferControls();return;}
  transferBusy=true;transferControls();transferText("Reading selected file locally…");
  try{
    const data=await file.arrayBuffer();
    if(worker!==active||gen!==transferGeneration)return;
    const name=safeName(file.name);
    fileInput.value="";
    active.postMessage({type:"stage-import",data,name},[data]);
  }catch{if(worker===active&&gen===transferGeneration){transferBusy=false;transferControls();transferText("Unable to read file.","error");}}
});
armBtn.addEventListener("click",()=>{
  if(!worker||!ready||transferBusy||exported)return;
  transferBusy=true;transferControls();worker.postMessage({type:"arm-export"});
});
cancelBtn.addEventListener("click",()=>{
  if(!worker||!ready)return;
  transferGeneration++;transferBusy=false;releaseExport();fileInput.value="";
  worker.postMessage({type:"cancel-transfer"});transferControls();transferText("Transfer cancelled.");
});
downloadBtn.addEventListener("click",()=>{
  if(!exported||!ready)return;
  const record=exported;
  if(downloadURL)URL.revokeObjectURL(downloadURL);
  downloadURL=URL.createObjectURL(new Blob([record.data],{type:"application/octet-stream"}));
  const a=document.createElement("a");a.href=downloadURL;a.download=safeName(record.name);
  a.rel="noreferrer";document.body.appendChild(a);a.click();a.remove();
  // Explicit user action only; no automatic exports or execution.
  transferText(`Download requested: ${record.name} · SHA-256 ${record.hash}`,"ok");
  const used=downloadURL;setTimeout(()=>{if(downloadURL===used){URL.revokeObjectURL(used);downloadURL=null;}},15000);
});
const toggleTerminal=document.getElementById("toggle-terminal");
const interruptBtn=document.getElementById("interrupt-btn");
const interactiveShell=document.getElementById("interactive-shell");
let xterm=null, terminalLoading=false, terminalAssets=null, outputAck=null;
function assets() {
  if(!terminalAssets)terminalAssets=new Promise((resolve,reject)=>{
    const css=document.createElement("link");css.rel="stylesheet";css.href="../../runtime/terminal/xterm.css";
    const script=document.createElement("script");script.src="../../runtime/terminal/xterm.js";
    let count=0;const loaded=()=>{if(++count===2)resolve();};
    css.onload=loaded;script.onload=loaded;css.onerror=reject;script.onerror=reject;
    document.head.append(css,script);
  }).catch(e=>{terminalAssets=null;throw e;});
  return terminalAssets;
}
function sendTerminal(data) {
  if(!worker||!ready||typeof data!=="string")return;
  if(new TextEncoder().encode(data).length>4097) {
    transferText("Input exceeds the 4 KiB command limit; split the paste.","error");return;
  }
  worker.postMessage({type:"input",data});
}
function plainMode() {
  if(outputAck)outputAck();
  if(xterm){xterm.dispose();xterm=null;}
  interactiveShell.hidden=true;term.hidden=false;input.hidden=false;
  toggleTerminal.textContent="Interactive terminal";
  if(worker&&ready)worker.postMessage({type:"terminal-mode",enabled:false});
  term.textContent=(clipped?"[Earlier output omitted]\n":"")+transcript;
  term.scrollTop=term.scrollHeight;
}
toggleTerminal.addEventListener("click", async()=>{
  if(!worker||!ready||terminalLoading)return;
  if(xterm){plainMode();input.focus();return;}
  const active=worker;
  terminalLoading=true;toggleTerminal.disabled=true;
  try {
    await assets();
    if(worker!==active||!ready)return;
    const t=new Terminal({
      cols:80,rows:24,scrollback:500,fontSize:13,
      fontFamily:"ui-monospace, Menlo, Consolas, monospace",
      allowProposedApi:false,cursorBlink:false,
      theme:{background:"#0b0e12",foreground:"#d7dde4",cursor:"#59c27b"},
    });
    interactiveShell.hidden=false;term.hidden=true;input.hidden=true;
    t.open(document.getElementById("xterm-host"));xterm=t;
    t.onData(sendTerminal);
    t.write(transcript.replace(/\n/g,"\r\n"));
    active.postMessage({type:"terminal-mode",enabled:true});
    toggleTerminal.textContent="Plain terminal";t.focus();
  } catch {
    plainMode();transferText("Interactive terminal unavailable; plain mode retained.","error");
  } finally {terminalLoading=false;toggleTerminal.disabled=!ready;}
});
interruptBtn.addEventListener("click",()=>sendTerminal("\x03"));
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
  if(!xterm){term.textContent = (clipped ? "[Earlier output omitted]\n" : "") + transcript;
  if (follow) term.scrollTop = term.scrollHeight;}
}

function stop(reason, error = false) {
  clearTimeout(bootTimer);
  const old = worker;
  worker = null;
  ready = false;
  outputAck=null;plainMode();toggleTerminal.disabled=true;interruptBtn.disabled=true;
  if (old) old.terminate(); // Does not depend on guest cooperation.
  input.value = "";commandHistory=[];historyIndex=0;
  input.disabled = true;
  bootBtn.disabled = false;profileEl.disabled=false;memoryEl.disabled=false;
  destroyBtn.disabled = true;
  sessionEl.textContent = "";
  transcript = "";
  clipped = false;
  term.textContent = "";
  clearTransfer();
  setStatus(reason, error ? "error" : "");
}

function boot() {
  if (worker) return;
  transcript = "";
  clipped = false;
  term.textContent = "";
  sessionEl.textContent = "Session: " + crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
  setStatus("initializing environment…");
  bootBtn.disabled = true;profileEl.disabled=true;memoryEl.disabled=true;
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
          if(xterm) {
            const ack=()=>{if(outputAck===ack){outputAck=null;if(worker===active)active.postMessage({type:"output-ack"});}};
            outputAck=ack;xterm.write(msg.terminal??msg.data,ack);
          } else active.postMessage({type:"output-ack"});
        }
        break;
      case "ready":
        if (ready) break;
        ready = true;
        clearTimeout(bootTimer);
        setStatus("environment ready — " + Number(msg.boot_ms) + " ms", "ready");
        input.disabled = false;toggleTerminal.disabled=false;interruptBtn.disabled=false;
        transferText("Choose a local file or arm export.");
        transferControls();
        input.focus();
        break;
      case "transfer-status":
        transferBusy=!!msg.busy;
        transferText(String(msg.message).slice(0,300),msg.kind==="error"?"error":msg.kind==="ok"?"ok":"");
        transferControls();
        break;
      case "transfer-export":
        if(transferBusy && msg.data instanceof ArrayBuffer && msg.data.byteLength<=MAX_FILE &&
           typeof msg.name==="string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(msg.name) &&
           /^[0-9a-f]{64}$/.test(msg.hash)) {
          releaseExport(); exported=msg; transferBusy=false;
          transferText(`Verified ${msg.name} (${msg.data.byteLength} bytes). Click Download file. SHA-256: ${msg.hash}`,"ok");
          transferControls();
        }
        break;
      case "error":
        stop(String(msg.message).slice(0, 256), true);
        break;
    }
  };
  active.onerror = () => {
    if (worker === active) stop("Worker error — retry available", true);
  };
  active.postMessage({type:"boot",profile:profileEl.value,memory:Number(memoryEl.value)});
}

let commandHistory=[], historyIndex=0;
input.addEventListener("keydown", e => {
  if(e.ctrlKey&&["c","d"].includes(e.key.toLowerCase())&&worker&&ready){
    if(e.key.toLowerCase()==="c"&&input.selectionStart!==input.selectionEnd)return;
    e.preventDefault();sendTerminal(e.key.toLowerCase()==="c"?"\x03":"\x04");return;
  }
  if((e.key==="ArrowUp"||e.key==="ArrowDown")&&ready){
    e.preventDefault();historyIndex=Math.max(0,Math.min(commandHistory.length,historyIndex+(e.key==="ArrowUp"?-1:1)));
    input.value=commandHistory[historyIndex]||"";return;
  }
  if (e.key !== "Enter" || !worker || !ready) return;
  if (input.value.length > 4096) return;
  if(input.value&&commandHistory.at(-1)!==input.value){commandHistory.push(input.value);if(commandHistory.length>100)commandHistory.shift();}
  historyIndex=commandHistory.length;sendTerminal(input.value+"\n");
  input.value = "";
});
bootBtn.addEventListener("click", boot);
destroyBtn.addEventListener("click", () => stop("session destroyed"));
addEventListener("pagehide", () => stop("session destroyed"));

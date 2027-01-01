"use strict";
const vm=require("node:vm"),fs=require("node:fs"),assert=require("node:assert/strict");
const {webcrypto}=require("node:crypto");
const context=vm.createContext({crypto:webcrypto,TextEncoder,Uint8Array,ArrayBuffer,setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync("apps/web/forge-transfer.js","utf8")+";this.ForgeTransfer=ForgeTransfer;this.forgeHash=forgeHash;",context);
const sends=[],messages=[];
const tx=new context.ForgeTransfer(b=>sends.push(Buffer.from(b)),(m)=>messages.push(m));
const line=s=>{for(const n of Buffer.from(s+"\n"))tx.byte(n)};
(async()=>{
  // Unsolicited export never sends a reply or allocates an export buffer.
  line("E 3 "+ "a".repeat(64)+" unsolicited.bin");assert.equal(sends.length,0);
  tx.armExport();line("E 1048577 "+"a".repeat(64)+" big.bin");assert.equal(tx.mode,"");assert.equal(messages.at(-1).kind,"error");
  tx.armExport();line("E 3 "+"a".repeat(64)+" ../bad");assert.equal(tx.mode,"");
  tx.armExport();line("E 3 "+"a".repeat(64)+" mismatch.bin");for(const n of Buffer.from("abc"))tx.byte(n);
  await new Promise(r=>setTimeout(r,25));assert.equal(messages.at(-1).kind,"error");assert(!messages.some(m=>m.type==="transfer-export"));
  const abc=new Uint8Array([97,98,99]);const sha=await context.forgeHash(abc);
  tx.armExport();line("E 3 "+sha+" valid.bin");for(const n of abc)tx.byte(n);
  await new Promise(r=>setTimeout(r,25));assert.equal(messages.at(-1).type,"transfer-export");assert.deepEqual(Buffer.from(messages.at(-1).data),Buffer.from("abc"));
  await tx.stage(abc.buffer,"in.bin");line("I");line("R");assert.deepEqual(sends.at(-1),Buffer.from("abc"));line("K "+sha);assert.equal(messages.at(-1).kind,"ok");
  await tx.stage(abc.buffer,"in.bin");tx.clear();line("I");assert.equal(tx.mode,"");
  for(let i=0;i<10000;i++)tx.byte(65);assert.equal(tx.discard,true);assert.equal(tx.line,"");tx.byte(10);assert.equal(tx.discard,false);
  tx.clear();console.log("PASS protocol: unarmed, oversize, invalid name, digest mismatch, round-trip, cancel, bounded framing");
})().catch(e=>{tx.clear();console.error(e);process.exitCode=1;});

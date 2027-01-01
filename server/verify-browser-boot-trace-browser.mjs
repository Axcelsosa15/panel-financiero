import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {observeBootNetwork} from "./browserBootTrace.mjs";
const root=process.env.BOOT_TRACE_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 const cx=await b.newContext({serviceWorkers:"block"});
 try{
  const p=await cx.newPage(), trace=observeBootNetwork(p,new URL(root).origin);
  // One synthetic failed asset, no writes and no real household. The actual
  // sweep still runs with service workers enabled and its original gate.
  await p.route("**/*",r=>{
   const url=new URL(r.request().url());
   if(url.origin!==new URL(root).origin)return r.abort();
   if(r.request().resourceType()==="script"&&url.pathname.includes("/assets/"))return r.abort("failed");
   return r.continue();
  });
  await p.goto(root+"#/panorama",{waitUntil:"domcontentloaded"}).catch(()=>{});
  const deadline=Date.now()+8000;
  while(!trace.snapshot().some(e=>e.kind==="failed"&&e.type==="script")&&Date.now()<deadline)await new Promise(r=>setTimeout(r,80));
  const failure=trace.snapshot().find(e=>e.kind==="failed"&&e.type==="script");
  assert.ok(failure,"intentional module failure is visible to the same diagnostic observer");
  assert.match(failure.path,/\/assets\/.*\.js$/);
  assert.match(failure.error,/ERR_FAILED|failed|aborted/i);
  assert.equal(await p.locator("#root").innerHTML(),"","synthetic module failure really leaves blank root");
  console.log("PASS deliberate local blank boot produces exact failed module evidence",JSON.stringify(failure));
 }finally{await cx.close();}
}finally{await b.close();}

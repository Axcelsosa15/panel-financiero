/** Verify the actual service-worker fallback without a server or browser. */
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const origin="https://panel.invalid",scope=origin+"/panel-financiero/",asset=scope+"assets/index-Ab12CD34.js";
const events={};
const self={location:{origin},registration:{scope},addEventListener:(type,fn)=>events[type]=fn};
const ctx=vm.createContext({self,URL,Request,Response,fetch:()=>{throw Error("unexpected fetch");}});
vm.runInContext(readFileSync(new URL("../public/sw.js",import.meta.url),"utf8").replace("__PANEL_PRECACHE__","[]"),ctx);
let calls=[];
const resp=(vary="Origin",url=asset,ok=true)=>({headers:new Headers({Vary:vary}),url,ok});
async function check({url=asset,header=origin,candidate=resp(),exact=null,expected}){
  calls=[];
  const request=new Request(url,{headers:header?{Origin:header}:{}});
  const cache={match:(_,options)=>{calls.push(options);return options.ignoreVary?candidate:exact;}};
  const result=await ctx.matchBuildCache(cache,request);
  assert.equal(result,expected?exact||candidate:null);
  return calls.length;
}
assert.equal(await check({expected:true}),2);
assert.equal(await check({exact:resp("Accept-Language"),expected:true}),1);
for(const vary of ["Origin, Accept-Language","Cookie","*",""])assert.equal(await check({candidate:resp(vary),expected:false}),2);
for(const url of [origin+"/api/index-Ab12CD34.js",origin+"/other/assets/index-Ab12CD34.js",scope+"assets/unhashed.js","https://evil.invalid/panel-financiero/assets/index-Ab12CD34.js"])assert.equal(await check({url,expected:false}),1);
assert.equal(await check({header:null,expected:false}),1);
assert.equal(await check({header:"https://evil.invalid",expected:false}),1);
assert.equal(await check({candidate:resp("Origin","https://evil.invalid/panel-financiero/assets/index-Ab12CD34.js"),expected:false}),2);
assert.equal(await check({candidate:resp("Origin",scope+"assets/other-Ab12CD34.js"),expected:false}),2);
assert.equal(await check({candidate:resp("Origin",asset,false),expected:false}),2);
for(const req of [new Request(scope,{cache:"reload"}),new Request(scope,{cache:"no-store"}),new Request(scope+"api/data"),new Request(asset,{method:"POST"}),new Request("https://evil.invalid/a"),new Request(scope+"assets/unhashed.js",{cache:"reload"}),new Request(asset,{cache:"no-store"})]){
  let handled=false;
  events.fetch({request:req,respondWith(){handled=true;}});
  assert.equal(handled,false);
}
// A browser reload may mark the hashed subresources reload/no-cache. Keep
// offline cache fallback for those assets while preserving HTML/API bypass.
const cachedResponse = new Response("immutable build asset", {status:200});
ctx.caches={open:async()=>({match:async()=>cachedResponse})};
for(const mode of ["reload","no-cache"]){
 for(const url of [asset,scope+"assets/theme-12345678.css",scope+"assets/font-12345678.woff2"]){
  let handled=null;events.fetch({request:new Request(url,{cache:mode}),respondWith(promise){handled=promise;}});
  assert.ok(handled,"hashed resource handled in offline reload");assert.equal(await handled,cachedResponse);
 }
}
console.log("PASS cache-safety checks: exact preference, scope/hash/Origin/Vary, response provenance and update/API/POST/cross-origin bypass.");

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
// CacheStorage can become temporarily unavailable while the network is healthy.
const healthyNetwork = new Response("network bytes", { status: 200 });
for (const fail of ["open", "match"]) {
  ctx.caches = {open: async () => {
    if (fail === "open") throw Error("temporary cache open error");
    return {match: async () => { throw Error("temporary cache read error"); }};
  }};
  let networkCalls = [];
  ctx.fetch = async request => { networkCalls.push(request.url); return healthyNetwork; };
  for (const url of [asset, scope]) {
    const request = url === scope ? {url, mode:"navigate"} : new Request(url);
    assert.equal(await ctx.responder(request), healthyNetwork, "healthy network survives cache " + fail);
  }
  assert.deepEqual(networkCalls, [asset, scope], "network receives identical requested URL");
  networkCalls = [];
  ctx.fetch = async request => { networkCalls.push(request.url); throw Error("network unavailable"); };
  await assert.rejects(ctx.responder(new Request(asset)), /network unavailable/, "asset cannot fabricate success");
  const navigation = await ctx.responder({url:scope, mode:"navigate"});
  assert.equal(navigation.type, "error", "navigation cannot fabricate offline content");
  assert.equal(navigation.status, 0);
  assert.deepEqual(networkCalls, [asset, scope], "failed network tried exactly once per original URL");
}
// Full offline contract remains unchanged. A new build can *reuse* safe
// hash-identical assets instead of downloading them again, including Excel.
const viteConfig=readFileSync(new URL("../vite.config.js",import.meta.url),"utf8");
assert.match(viteConfig,/const precache = files\.map\(\(file\)/,"every build asset remains in the installed cache");
const source=readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
const reuse=vm.runInContext("reusablePrecache",ctx);
const valid=(url=asset,headers={},options={})=> {
 const response=new Response("immutable",{status:options.status||200,headers});
 Object.defineProperty(response,"url",{value:url});
 if(options.redirected)Object.defineProperty(response,"redirected",{value:true});
 return response;
};
assert.equal(reuse(valid(),new URL(asset),new URL(scope)),true);
for(const candidate of [valid(scope+"assets/wrong-Ab12CD34.js"),valid("https://evil.invalid/file-Ab12CD34.js"),valid(asset,{Vary:"Cookie"}),valid(asset,{"Cache-Control":"private"}),valid(asset,{"Cache-Control":"no-store"}),valid(asset,{},{status:404}),valid(asset,{},{redirected:true}),new Response("unknown")]){
 assert.equal(reuse(candidate,new URL(asset),new URL(scope)),false);
}
assert.equal(reuse(valid(scope+"index.html"),new URL(scope+"index.html"),new URL(scope)),false);
{
 const previousName="panel-precache-previous",newName="panel-precache-candidate";
 const exportUrl=scope+"assets/export-Ab12CD34.js",changed=scope+"assets/theme-Xy98ZZ12.css",bad=scope+"assets/auth-Qw12Er34.js";
 const files=["./index.html","./assets/index-Ab12CD34.js","./assets/export-Ab12CD34.js","./assets/theme-Xy98ZZ12.css","./assets/auth-Qw12Er34.js"];
 const writes=new Map(),fetched=[];
 const previous={match:async req=>req.url===asset?valid(asset):req.url===exportUrl?valid(exportUrl,{Vary:"Origin"}):req.url===bad?valid("https://evil.invalid/assets/auth-Qw12Er34.js"):null};
 const candidate={put:async(req,response)=>{writes.set(new URL(typeof req==="string"?req:req.url,scope).href,await response.text());},match:async req=>{const value=writes.get(new URL(typeof req==="string"?req:req.url,scope).href);return value==null?null:new Response(value);}};
 const meta={match:async()=>new Response(previousName)};
 const installEvents={},installSelf={...self,addEventListener:(type,handler)=>installEvents[type]=handler};
 const testCtx=vm.createContext({self:installSelf,URL,Request,Response,Headers,caches:{open:async name=>name===previousName?previous:name===newName?candidate:meta},fetch:async req=>{fetched.push(req.url);return valid(req.url);}});
 vm.runInContext(source.replaceAll("__PANEL_CACHE__","candidate").replace("__PANEL_PRECACHE__",JSON.stringify(files)),testCtx);
 let installing=null;installEvents.install({waitUntil:p=>{installing=p;}});await installing;
 assert.deepEqual([...fetched].sort(),[scope+"index.html",changed,bad].sort(),"fetch only the HTML, changed hash and unsafe previous response");
 for(const path of files)assert.ok(writes.has(new URL(path,scope).href),path+" present after install");
 assert.ok(writes.has(scope),"navigation alias remains installed");
}
console.log("PASS cache-safety checks and complete offline precache with exact hashed reuse, unsafe responses refetched");

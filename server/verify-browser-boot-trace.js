import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {observeBootNetwork} from "./browserBootTrace.mjs";
const p=new EventEmitter(),trace=observeBootNetwork(p,"http://127.0.0.1:4173",3);
const request=(path,type="script")=>({url:()=>path,resourceType:()=>type,failure:()=>({errorText:"net::ERR_ABORTED"})});
p.emit("requestfailed",request("https://external.invalid/private"));
p.emit("requestfailed",request("http://127.0.0.1:4173/panel-financiero/api/household?test=secret","xhr"));
p.emit("response",{url:()=>"http://127.0.0.1:4173/panel-financiero/assets/index-abcdef123.js?ignored=1",request:()=>request(""),status:()=>200,fromServiceWorker:()=>true,headers:()=>({"content-type":"text/javascript",authorization:"must not log"})});
p.emit("requestfailed",request("http://127.0.0.1:4173/panel-financiero/assets/other.js?not_logged=yes"));
assert.deepEqual(trace.snapshot(),[
 {kind:"response",path:"/panel-financiero/assets/index-abcdef123.js",type:"script",status:200,worker:true,mime:"text/javascript"},
 {kind:"failed",path:"/panel-financiero/assets/other.js",type:"script",error:"net::ERR_ABORTED"},
]);
p.emit("requestfailed",request("http://127.0.0.1:4173/x.css","stylesheet"));
p.emit("requestfailed",request("http://127.0.0.1:4173/x.woff2","font"));
assert.equal(trace.snapshot().length,3);assert.doesNotMatch(JSON.stringify(trace.snapshot()),/secret|authorization|\?/);
trace.clear();assert.deepEqual(trace.snapshot(),[]);
console.log("PASS bounded boot trace; local resources only, no private query or authorization");

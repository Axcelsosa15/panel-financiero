import assert from "node:assert/strict";
import { localApiGuard } from "./localApiGuard.js";
function result(env,headers,path="/api/state"){
 let code=200;const res={status(value){code=value;return this;},json(){}};
 localApiGuard(env)({path,get:key=>headers[key]},res,()=>{});
 return code;
}
const safe=(headers,env={})=>assert.equal(result(env,headers),200,JSON.stringify(headers));
const blocked=(headers,env={})=>assert.equal(result(env,headers),403,JSON.stringify(headers));
for(const host of ["127.0.0.1:8787","localhost:5173","[::1]:8787"])safe({host});
for(const host of ["rebind.example.invalid","127.0.0.1.example.invalid","2130706433","0x7f000001","127.1","127.0.0.1@foreign.invalid","localhost:bad","localhost,evil.invalid","localhost/evil"])blocked({host});
safe({host:"localhost:5173",origin:"http://localhost:5173","sec-fetch-site":"same-origin"});
for(const origin of ["null","https://foreign.invalid","http://localhost:7777","http://127.0.0.1:5173","http://localhost:5173/a"])blocked({host:"localhost:5173",origin});
blocked({host:"localhost:5173","sec-fetch-site":"cross-site"});
blocked({host:"localhost:5173","sec-fetch-site":"same-site"});
blocked({host:"192.168.1.25:8787"});
safe({host:"192.168.1.25:8787",origin:"http://192.168.1.25:8787"},{PANEL_HOST:"0.0.0.0"});
blocked({host:"evil.invalid"},{PANEL_HOST:"0.0.0.0"});
safe({host:"macbook.lan:8787"},{PANEL_HOST:"0.0.0.0",PANEL_ALLOWED_HOSTS:"macbook.lan"});
const codespace={CODESPACE_NAME:"qa-workspace",GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:"app.github.dev"};
safe({host:"qa-workspace-5173.app.github.dev",origin:"https://qa-workspace-5173.app.github.dev"},codespace);
blocked({host:"other-workspace-5173.app.github.dev"},codespace);
blocked({host:"invalid.example","x-forwarded-host":"localhost"});
assert.equal(result({}, {host:"rebind.example.invalid"},"/assets/app.js"),200,"static assets unchanged");
console.log("PASS local API authority/origin/metadata guard: loopback, dev proxy, explicit LAN, Codespaces, rejects rebind and cross-site");

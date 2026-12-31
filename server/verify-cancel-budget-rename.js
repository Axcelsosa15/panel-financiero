import assert from "node:assert/strict";
import {createServer} from "vite";
const server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:"custom"});
try{
const {renameBudgetLine}=await server.ssrLoadModule("/src/presupuestoRename.js");
const line={id:1,group:"variable",name:"Café QA",monthlyAmount:25,week:null},same={id:2,group:"variable",name:"Comida QA",monthlyAmount:60,week:null},other={id:3,group:"fijo",name:"Renta QA",monthlyAmount:500,week:null};
const state={budget:{variable:{lines:[line,same]},fijo:{lines:[other]}}};
const calls=[];let allow=false,saves=0;
globalThis.window={confirm(message){calls.push(message);return allow;}};
const rename=renameBudgetLine({state,save:async()=>{saves++;},line,group:"variable",week:null});
assert.equal(await rename("Comida QA"),false);
assert.equal(await rename("Renta QA"),false);
assert.equal(saves,0);assert.equal(calls.length,2);
allow=true;await rename("Comida QA");await rename("Renta QA");assert.equal(saves,2);
assert.deepEqual(line,{id:1,group:"variable",name:"Café QA",monthlyAmount:25,week:null});
console.log("PASS deliberate duplicate and cross-group cancel returns false, never calls save");

}finally{delete globalThis.window;await server.close();}

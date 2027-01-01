import assert from "node:assert/strict";
import {scheduleLedgerSearchReveal} from "../src/ledgerFocus.js";
function setup({safe="21px",rect={top:330.6,bottom:374.6},header={height:90,top:0,bottom:90},inner=375,visual={height:375,offsetTop:0},inScope=true,direction="bottom"}={}){
 const events=new Map(),frames=new Map(),moves=[];let counter=0;
 const wrap={querySelector:()=>({getBoundingClientRect:()=>header}),querySelectorAll:()=>[]};
 const node={isConnected:true,closest:s=>s===".wrap"?wrap:inScope?{}:null,getBoundingClientRect:()=>rect};
 globalThis.window={innerHeight:inner,visualViewport:visual,addEventListener:(type,fn)=>events.set(type,fn),removeEventListener:(type,fn)=>{if(events.get(type)===fn)events.delete(type)}};
 globalThis.document={activeElement:node,scrollingElement:{scrollBy:move=>moves.push(move)}};
 globalThis.getComputedStyle=()=>({getPropertyValue:()=>safe});
 globalThis.requestAnimationFrame=fn=>{frames.set(++counter,fn);return counter};
 globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const step=()=>{const list=[...frames.values()];frames.clear();for(const fn of list)fn();};
 const cancel=scheduleLedgerSearchReveal(node,direction);
 return {events,frames,moves,node,step,cancel};
}
{
 const x=setup({safe:"0px"});assert.equal(x.frames.size,0);assert.equal(x.events.size,0);assert.deepEqual(x.moves,[]);
}
{
 const x=setup();x.step();assert.deepEqual(x.moves,[{top:22,behavior:"instant"}]);assert.equal(x.events.size,0);x.step();assert.equal(x.moves.length,1);
}
{
 const x=setup({rect:{top:100,bottom:144}});x.step();assert.deepEqual(x.moves,[]);
}
{
 const x=setup({inScope:false});x.step();assert.deepEqual(x.moves,[]);assert.equal(x.frames.size,0);
}
for(const type of ["pointerdown","touchmove","wheel","keydown"]){
 const x=setup();x.events.get(type)({key:"PageDown"});x.step();assert.deepEqual(x.moves,[],type);assert.equal(x.events.size,0,type);
}
{
 const x=setup();x.node.isConnected=false;x.step();assert.deepEqual(x.moves,[]);
}
{
 const x=setup();globalThis.document.activeElement=null;x.step();assert.deepEqual(x.moves,[]);
}
{
 const x=setup();x.cancel();x.step();assert.deepEqual(x.moves,[]);
}
{
 const x=setup({header:{height:340,top:0,bottom:340}});x.step();assert.deepEqual(x.moves,[],"insufficient visible corridor: never put input under header");
}
{
 const x=setup({inner:500,visual:{height:375,offsetTop:0}});x.step();assert.deepEqual(x.moves,[{top:22,behavior:"instant"}],"do not confuse layout and visual viewport");
}
// Top corridor: explicit focus at 200% can land beneath the sticky shell
// even without safe insets. Reveal upward only when the whole field fits.
{
 const x=setup({safe:"0px",rect:{top:262.2,bottom:306.2},header:{height:406.2,top:0,bottom:406.2},inner:568,visual:{height:568,offsetTop:0},direction:"both"});x.step();
 assert.deepEqual(x.moves,[{top:-146,behavior:"instant"}]);
}
{
 const x=setup({safe:"21px",rect:{top:169.8,bottom:219.8},header:{height:300.8,top:0,bottom:300.8},inner:390,visual:{height:390,offsetTop:0},direction:"top"});x.step();
 assert.deepEqual(x.moves,[{top:-133,behavior:"instant"}]);
}
{
 const x=setup({safe:"0px",rect:{top:110,bottom:154},direction:"both"});x.step();assert.deepEqual(x.moves,[]);
}
{
 const x=setup({safe:"21px",rect:{top:150,bottom:200},header:{height:330,top:0,bottom:330},inner:375,visual:{height:375,offsetTop:0},direction:"top"});x.step();
 assert.deepEqual(x.moves,[],"too little room: don't hide the field under the other edge");
}
{
 const x=setup({safe:"0px",rect:{top:20,bottom:64},direction:"top"});x.events.get("wheel")({});x.step();assert.deepEqual(x.moves,[]);
}
{
 const x=setup({safe:"34px",rect:{top:887.875,bottom:931.875},header:{height:178.8,top:0,bottom:178.8},inner:932,visual:{height:932,offsetTop:0},direction:"both"});x.step();
 assert.deepEqual(x.moves,[{top:35,behavior:"instant"}],"account focus also avoids system bottom");
}
console.log("PASS ledger focus unit 19 cases: safe bottom, top sticky, visible, scope, reader gestures, blur, detach, cleanup, insufficient corridor, visual viewport");

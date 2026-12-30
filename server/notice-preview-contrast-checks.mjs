import assert from "node:assert/strict";
import {syntheticCards,day} from "./stability-card-fixture.mjs";
const darkTokens={primary:"#8BC9A8",background:"#111819",surface:"#1B2426",textPrimary:"#E8EFEC",positive:"#77D6A0",warning:"#F1C36A",negative:"#FF9C96",editable:"#253537"};
/** Contrast of the real transient notice preview in both daily designs. */
export async function verifyPreviewContrast(b,origin,key="panel-financiero-model-v1",captures=process.env.NOTICE_CONTRAST_CAPTURES){
let measurements=0;const failures=[];
for(const width of [320,390])for(const daily of ["actual","v3"])for(const dark of [false,true]){
 const {m}=syntheticCards(),c=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",colorScheme:dark?"dark":"light",timezoneId:"America/New_York"});
 try{
  await c.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(day);
  await p.addInitScript(({m,key,daily,dark,darkTokens})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));
   localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:daily==="v3"?"patrimonial":"actual"}));
   if(dark)for(const k of ["panel-financiero-ui-prefs-v1","panel-financiero-patrimonial-prefs-v1:panel-financiero-ui-prefs-v1"])localStorage.setItem(k,JSON.stringify({paletteId:"patrimonial",paletteTokens:darkTokens}));
   document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");
  },{m,key,daily,dark,darkTokens});
  await p.goto(origin+"#/plan/presupuesto/completo");const row=p.locator("#budget-line-3");await row.waitFor();p.on("dialog",d=>d.accept());
  await row.getByRole("button",{name:"Quitar Gasolina QA",exact:true}).click();await row.waitFor({state:"detached"});
  const preview=p.locator(".pf-island-preview");await preview.waitFor();
  const now=await p.evaluate(k=>localStorage.getItem(k),key);
  const client=await c.newCDPSession(p);await client.send("DOM.enable");await client.send("CSS.enable");
  const {root}=await client.send("DOM.getDocument",{depth:0});const {nodeId}=await client.send("DOM.querySelector",{nodeId:root.nodeId,selector:".pf-island-preview"});assert.ok(nodeId);
  const read=()=>preview.evaluate(el=>{
   const parse=v=>{const nums=v.match(/[\d.]+/g)?.map(Number)||[];return [...nums.slice(0,3),nums[3]??1];};
   const lum=rgb=>rgb.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((v,x,i)=>v+x*[.2126,.7152,.0722][i],0);
   const layers=[];let node=el;while(node){const x=parse(getComputedStyle(node).backgroundColor);if(x.length===4&&x[3]>0)layers.push(x);if(x[3]>=1)break;node=node.parentElement;}
   const bg=layers.reverse().reduce((base,x)=>base.map((v,i)=>x[i]*x[3]+v*(1-x[3])),[255,255,255]);const computed=getComputedStyle(el),fg=parse(computed.color),arrow=parse(getComputedStyle(el.querySelector("span")).color),ratio=x=>(Math.max(lum(x),lum(bg))+.05)/(Math.min(lum(x),lum(bg))+.05);
   return {fg:computed.color,bg:computed.backgroundColor,effectiveBg:bg,arrow: getComputedStyle(el.querySelector("span")).color,ratio:ratio(fg),arrowRatio:ratio(arrow),theme:getComputedStyle(document.documentElement).getPropertyValue("--surface").trim(),simpleSurface:getComputedStyle(el.closest(".simple")).getPropertyValue("--s-card").trim()};
  });
  for(const [name,states] of [["normal",[]],["hover",["hover"]],["focus",["focus","focus-visible"]]]){
   await client.send("CSS.forcePseudoState",{nodeId,forcedPseudoClasses:states});const result=await read();measurements++;
   console.log(JSON.stringify({width,daily,dark,scale:200,state:name,...result}));assert.ok(dark?result.theme.toUpperCase()===darkTokens.surface:result.theme.toUpperCase()!==darkTokens.surface,"configured palette must be active");if(!(Number.isFinite(result.ratio)&&Number.isFinite(result.arrowRatio)&&result.ratio>=4.5&&result.arrowRatio>=4.5))failures.push({width,daily,dark,state:name,ratio:result.ratio,arrowRatio:result.arrowRatio});
  }
  await client.send("CSS.forcePseudoState",{nodeId,forcedPseudoClasses:[]});
  if(captures&&width===390)await p.screenshot({path:`${captures}/island-${daily}-${dark?"dark":"light"}.png`});
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),now,"style measurements never mutate ledger");
 }finally{await c.close()}
}
console.log("SUMMARY",JSON.stringify({measurements,failures}));assert.equal(measurements,24);assert.deepEqual(failures,[],"all pill text and arrow states must meet WCAG 4.5:1 contrast");
}

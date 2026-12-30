import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {syntheticCards,day} from "./stability-card-fixture.mjs";
const base=process.env.SEMANTIC_CARDS_URL||"http://127.0.0.1:4173/panel-financiero/";
const dir=process.env.SEMANTIC_CARDS_SCREENSHOTS;
if(dir)await mkdir(dir,{recursive:true});
const {m,id}=syntheticCards(),key="panel-financiero-model-v1";
const routes=[
 ["/cuentas",9],["/resumen",4],["/mapa-financiero",15],
 ["/hoy",1],["/hoy/patrones",3],["/plan/pagos-fijos",3],["/plan/pasivos",4],["/plan/mes",1],
 [`/plan/mes/${id}/semana/3`,1],[`/plan/mes/${id}/dia/2026-12-15`,1],["/plan/presupuesto/completo",1],
 [`/mes/${id}`,6],[`/mes/${id}/semana/3`,4],[`/mes/${id}/dia/2026-12-15`,4],["/detalle",10],["/anual",6],
 ["/proximos",5],["/etapas",4],["/categorias",6],["/ajustes",4],["/ayuda",4]
];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
let checks=0;
try {
 for(const [width,daily,full] of [[320,"actual","actual"],[390,"v3","patrimonial"],[430,"actual","patrimonial"],[1440,"v3","actual"]]){
 const c=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",isMobile:width<600,hasTouch:width<600,timezoneId:"America/New_York"});
 await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const p=await c.newPage();const errors=[];p.on("pageerror",e=>errors.push(String(e)));
 await p.clock.setFixedTime(day);await p.addInitScript(({m,key,daily,full})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));},{m,key,daily,full});
 for(const [path,min] of routes){
 await p.goto(base+"#"+path); await p.locator("main h1,.s-main h1").first().waitFor();await p.locator(".loading-skeleton").waitFor({state:"hidden"});
 if(path==="/ajustes"){const conn=p.locator(".conexiones-toggle");if(await conn.count())await conn.click();}
 const controls=p.locator(".pf-card-detail-toggle:visible");await controls.first().waitFor();
 const count=await controls.count();const expected=path==="/resumen"&&full==="patrimonial"?9:min;assert.ok(count>=expected,`${width} ${path}: ${count} < ${expected}`);
 const raw=await p.evaluate(k=>localStorage.getItem(k),key),hash=await p.evaluate(()=>location.hash);
 for(let i=0;i<count;i++){
 const control=controls.nth(i),target=await control.getAttribute("aria-controls");
 await control.scrollIntoViewIfNeeded();const box=await control.boundingBox();assert.ok(box.height>=43,`${path} detail target <44px`);assert.ok(box.width>=43,`${path} detail target width <44px`);assert.equal(await control.innerText(),"",`${path} uses a discreet icon`);assert.equal(await control.locator(".pf-detail-chevron").count(),1);assert.match(await control.getAttribute("aria-label"),/^Ver detalle de .+/);
 await control.focus();await control.press("Enter");assert.equal(await control.getAttribute("aria-expanded"),"true");
 const detail=p.locator(`[id="${target}"]`);assert.ok(await detail.isVisible());assert.ok((await detail.innerText()).trim(),`${path} detail must contain source evidence`);
 assert.ok(await detail.evaluate(n=>n.scrollWidth<=n.clientWidth+2),`${path} detail horizontal overflow at ${width}`);
 if(dir&&i===0)await p.screenshot({path:`${dir}/after-${path.replaceAll("/","-")}-${width}.png`});
 await control.press("Space");assert.equal(await control.getAttribute("aria-expanded"),"false");assert.equal(await detail.count(),1);assert.equal(await detail.isVisible(),false);checks++;
 }
 const first=controls.first();await first.scrollIntoViewIfNeeded();
 const surface=first.locator("..");const b=await surface.boundingBox();const hit=await surface.evaluate(n=>{const r=n.getBoundingClientRect();const x=r.left+Math.min(8,r.width/2),y=r.top+Math.min(8,r.height/2);return document.elementFromPoint(x,y)?.closest(".pf-pressable-card")===n?{x,y}:null});
 if(hit&&b){if(width<600)await p.touchscreen.tap(hit.x,hit.y);else await p.mouse.click(hit.x,hit.y);assert.equal(await first.getAttribute("aria-expanded"),"true",`${path} surface tap`);await first.click();checks++;}
 assert.equal(await p.evaluate(()=>location.hash),hash);assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw,`${path} disclosure writes no model data`);
 assert.deepEqual(errors,[],`${width} ${path}: uncaught browser error`); console.log("PASS",width,path,count);
 }
 await c.close();
 }
}finally{await browser.close()}
console.log("Semantic card interactions",checks);

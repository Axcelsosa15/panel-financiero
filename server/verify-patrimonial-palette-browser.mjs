import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {COLOR_PALETTES,PATRIMONIAL_PALETTE,contrastRatio} from "../src/colorPalettes.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
try{
const cx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
const p=await cx.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));
const raw=initialData();raw.settings.householdName="QA paleta";raw.debts.push({name:"Deuda QA",currentBalance:500,originalBalance:1000,apr:.12,minPayment:50,dueDay:15,sortOrder:1});const model=seedToModel(raw);
await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"actual","full":"patrimonial"}');}},{key,model});
await p.goto(base+"/ajustes");await p.locator(".wrap.patrimonial").waitFor();
const token=(selector,property)=>p.locator(selector).first().evaluate((e,prop)=>getComputedStyle(e).getPropertyValue(prop).trim(),property);
const before=await token(".wrap","--primary");
assert.equal(before.toUpperCase(),PATRIMONIAL_PALETTE.tokens.primary);
assert.equal(await p.locator(".palette-swatch").filter({hasText:"Verde patrimonial"}).getAttribute("aria-pressed"),"true");
const modelBefore=await p.evaluate(k=>localStorage.getItem(k),key);
for(const palette of COLOR_PALETTES){
 await p.locator(".palette-swatch").filter({hasText:palette.name}).click();
 for(const [css,expected] of [["--primary",palette.tokens.primary],["--background",palette.tokens.background],["--text-primary",palette.tokens.textPrimary],["--surface",palette.tokens.surface]]){
  assert.equal((await token(".wrap",css)).toUpperCase(),expected,modeLabel(palette,css));
 }
 assert.equal((await token(".side-panel","--primary")).toUpperCase(),palette.tokens.primary);
 let primaryBg="";for(let i=0;i<20;i++){primaryBg=rgbHex(await token(".quick-add-header","background-color"));if(primaryBg===palette.tokens.primary)break;await p.waitForTimeout(40);}
 assert.equal(primaryBg,palette.tokens.primary,modeLabel(palette,"CTA background"));
 const primaryFg=rgbHex(await token(".quick-add-header","color"));
 assert.ok(contrastRatio(primaryFg,primaryBg)>=4.5,modeLabel(palette,"CTA contrast"));
 assert.equal(await p.getByText("Contraste insuficiente",{exact:true}).count(),0,palette.id);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
}
function modeLabel(palette,css){return palette.id+" / "+css+" real";}
function rgbHex(text){const a=text.match(/\d+/g);return "#"+a.slice(0,3).map(v=>Number(v).toString(16).padStart(2,"0")).join("").toUpperCase();}

await p.locator(".palette-swatch").filter({hasText:"Océano"}).click();
const after=await token(".wrap","--primary"),root=await token("html","--primary");
console.log("palette before",before,"after",after,"root",root);
assert.notEqual(after.toUpperCase(),before.toUpperCase(),"Patrimonial palette actually changes the panel");
assert.equal(after.toUpperCase(),root.toUpperCase(),"visible token follows selected palette");
await p.reload();await p.locator(".wrap.patrimonial").waitFor();assert.equal((await token(".wrap","--primary")).toUpperCase(),after.toUpperCase());
await p.goto(base+"/deudas");await p.getByRole("button",{name:"Registrar un pago de Deuda QA"}).click();const payment=p.getByRole("dialog",{name:"Pago de Deuda QA"});await payment.waitFor();
assert.equal((await token(".pat-payment-editor","--primary")).toUpperCase(),after.toUpperCase(),"portal inherits palette");
await payment.getByRole("button",{name:"Cerrar",exact:true}).click();await p.goto(base+"/ajustes");await p.locator(".wrap.patrimonial").waitFor();
await p.getByLabel("Primario hex",{exact:true}).fill("#EEEEEE");
await p.getByText("Contraste insuficiente",{exact:true}).waitFor();
assert.equal((await token(".wrap","--primary")).toUpperCase(),"#EEEEEE");
const foreground=await token("html","--on-primary");assert.ok(contrastRatio(foreground,"#EEEEEE")>=4.5);
const resetPalette=p.getByRole("button",{name:"Restablecer colores"});
let resetPrompt="";
p.once("dialog",async dialog=>{resetPrompt=dialog.message();await dialog.dismiss();});
await resetPalette.click();
assert.match(resetPrompt,/Restablecer.*colores.*color.*cambiado/i);
assert.equal((await token(".wrap","--primary")).toUpperCase(),"#EEEEEE","Cancelar conserva el color patrimonial");
p.once("dialog",async dialog=>{await dialog.accept();});
await resetPalette.click();
assert.equal((await token(".wrap","--primary")).toUpperCase(),PATRIMONIAL_PALETTE.tokens.primary);
const rootActualBefore=await p.evaluate(()=>localStorage.getItem("panel-financiero-ui-prefs-v1"));
await p.getByRole("group",{name:"Diseño del Panel completo"}).getByRole("button",{name:"Actual",exact:true}).click();
assert.equal(await p.locator(".wrap.patrimonial").count(),0);assert.equal(await p.evaluate(()=>localStorage.getItem("panel-financiero-ui-prefs-v1")),rootActualBefore);
assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),modelBefore);

// Teléfono: el título del menú se lee con cada paleta y Ajustes cabe a 320 px.
for(const full of ["patrimonial","actual"]){
 const fono=await browser.newContext({viewport:{width:320,height:800},serviceWorkers:"block"});const q=await fono.newPage();
 // La letra más ancha de la lista, la de CI: mide lo mismo en cualquier máquina.
 await q.route("**/*.css",async r=>{const x=await r.fetch();await r.fulfill({response:x,body:(await x.text()).replace(/-apple-system,\s*BlinkMacSystemFont/g,'"DejaVu Sans", $&')});});
 await q.addInitScript(({key,model,full})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full}));},{key,model,full});
 await q.goto(base+"/ajustes");await q.locator(".palette-swatch").first().waitFor();
 assert.ok(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),full+": Ajustes no se sale a 320 px");
 for(const ancho of await q.locator(".palette-swatch-bar").evaluateAll(ns=>ns.map(n=>n.offsetWidth)))assert.ok(ancho>100,full+": la muestra de colores se ve ("+ancho+" px)");
 for(const palette of COLOR_PALETTES){
  await q.locator(".palette-swatch").filter({hasText:palette.name}).click();
  const [texto,fondo]=await q.evaluate(()=>[getComputedStyle(document.querySelector(".side-panel-title")).color,getComputedStyle(document.querySelector(".side-panel")).backgroundColor]);
  assert.ok(contrastRatio(rgbHex(texto),rgbHex(fondo))>=4.5,full+" / "+palette.id+": título del menú "+texto+" sobre "+fondo);
 }
 await fono.close();
}
assert.deepEqual(errors,[]);
console.log("PASS all preset palettes + default/custom: applied visibly, persistence/reset, contrast diagnostic, Actual isolated and model unchanged");
}finally{await browser.close();}

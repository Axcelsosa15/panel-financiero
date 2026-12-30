/** Presentation QA; synthetic finance model only. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { COLOR_PALETTES, CSS_TOKEN_MAP, DEFAULT_TOKENS, contrastRatio } from "../src/colorPalettes.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const date = `${month.year}-${String(month.month).padStart(2,"0")}-01`;
raw.debts.push({name:"Pasivo QA",currentBalance:1500,originalBalance:2000,apr:.16,minPayment:80,dueDay:16,sortOrder:1});
raw.transactions.push({monthLabel:month.label,week:1,section:"ingreso",name:"Salario QA",date,amount:540,sortOrder:1});
const model = seedToModel(raw);
model.accounts.push({id:101,name:"Cuenta QA",kind:"banco",openingBalance:900,sortOrder:1});
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
await mkdir("qa-screenshots",{recursive:true});
async function open(width,height) {
  const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce"});
  const page = await context.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  await page.addInitScript(({key,model})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));},{key,model});
  return {context,page,errors};
}
const tokens = async page => page.evaluate(map => Object.fromEntries(Object.entries(map).map(([key,css])=>[key,getComputedStyle(document.documentElement).getPropertyValue(css).trim().toUpperCase()])),CSS_TOKEN_MAP);
async function noOverflow(page) {
  const actual=await page.evaluate(()=>({v:innerWidth,w:document.documentElement.scrollWidth}));
  assert.ok(actual.w<=actual.v+2,JSON.stringify(actual));
}
async function chartGeometry(page) {
  const charts=page.locator("svg.chart");
  assert.ok(await charts.count()>0,"Expected a chart in seeded Balance");
  for(const chart of await charts.all()){
    await chart.scrollIntoViewIfNeeded();
    await chart.evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const metrics=await chart.evaluate(el=>{
      const vb=el.viewBox.baseVal;
      const xs=[...el.querySelectorAll(":scope > text.tick")].map(n=>{const b=n.getBBox();return {left:b.x,right:b.x+b.width};});
      return {width:vb.width,actual:el.getBoundingClientRect().width,xs};
    });
    assert.ok(Math.abs(metrics.width-Math.max(220,Math.min(1100,Math.round(metrics.actual))))<3,JSON.stringify(metrics));
    for(let i=1;i<metrics.xs.length;i++) assert.ok(metrics.xs[i].left+1>=metrics.xs[i-1].right,JSON.stringify(metrics));
  }
}
try {
  const desktop=await open(1440,900),p=desktop.page;
  await p.goto(base+"/panorama");
  await p.getByRole("heading",{name:"Panorama",exact:true}).waitFor();
  const original=await p.evaluate(key=>localStorage.getItem(key),key);
  assert.deepEqual(await tokens(p),DEFAULT_TOKENS,"CSS and default JS tokens must match");
  assert.equal(await p.locator(".side-nav a .nav-icon").count(),19);
  assert.equal(await p.locator('.side-nav a[aria-current="page"]').count(),1);
  await noOverflow(p);
  await p.screenshot({path:"qa-screenshots/14-design-panorama.png"});
  await p.getByRole("button",{name:"Colapsar panel lateral"}).click();
  await p.locator(".side-panel.is-rail").waitFor();
  assert.ok(await p.locator('.side-nav a[aria-current="page"] .nav-icon').isVisible());
  await p.screenshot({path:"qa-screenshots/15-design-rail.png"});
  await p.getByRole("button",{name:"Expandir panel lateral"}).click();
  await p.goto(base+"/ajustes");
  await p.getByRole("heading",{name:"Ajustes",exact:true}).waitFor();
  for(const palette of COLOR_PALETTES) {
    await p.locator(".palette-swatch").filter({hasText:palette.name}).click();
    assert.deepEqual(await tokens(p),palette.tokens,palette.id);
    assert.equal(await p.getByText("Contraste insuficiente",{exact:true}).count(),0,palette.id);
    await noOverflow(p);
  }
  await p.locator(".palette-swatch").filter({hasText:"Océano"}).click();
  await p.getByLabel("Primario hex",{exact:true}).fill("#EEEEEE");
  await p.getByText("Contraste insuficiente",{exact:true}).waitFor();
  const custom=await tokens(p);
  assert.notEqual(custom.primaryHover,COLOR_PALETTES.find(x=>x.id==="ocean").tokens.primaryHover);
  const onPrimary=await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue("--on-primary").trim());
  assert.ok(contrastRatio(onPrimary,custom.primary)>=4.5);
  await p.reload();
  await p.getByText("Contraste insuficiente",{exact:true}).waitFor();
  assert.equal((await tokens(p)).primary,"#EEEEEE");
  const resetPalette=p.getByRole("button",{name:"Restablecer colores"});
  let resetPrompt="";
  p.once("dialog",async dialog=>{resetPrompt=dialog.message();await dialog.dismiss();});
  await resetPalette.click();
  assert.match(resetPrompt,/Restablecer.*colores.*color.*cambiado/i);
  assert.equal((await tokens(p)).primary,"#EEEEEE","Cancelar conserva la paleta personalizada");
  p.once("dialog",async dialog=>{await dialog.accept();});
  await resetPalette.click();
  assert.deepEqual(await tokens(p),DEFAULT_TOKENS);
  await p.goto(base+"/balance");
  await p.getByRole("heading",{name:"Balance",exact:true}).waitFor();
  await chartGeometry(p);
  await p.screenshot({path:"qa-screenshots/16-design-balance-chart.png"});
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),original);
  assert.deepEqual(desktop.errors,[]);
  await desktop.context.close();

  const mobile=await open(390,844),m=mobile.page;
  await m.goto(base+"/balance");
  await m.getByRole("heading",{name:"Balance",exact:true}).waitFor();
  await noOverflow(m);
  await chartGeometry(m);
  await m.locator("svg.chart").first().scrollIntoViewIfNeeded();
  await m.screenshot({path:"qa-screenshots/17-design-mobile-chart.png"});
  await m.goto(base+"/etapas");
  await m.getByRole("heading",{name:"Plan financiero",exact:true}).waitFor();
  await noOverflow(m);
  await m.screenshot({path:"qa-screenshots/18-design-mobile-etapas.png"});
  assert.deepEqual(mobile.errors,[]);
  await mobile.context.close();
  console.log("PASS design system: 12 presets, custom contrast + persistence, 19 nav glyphs, chart sizing, preserved finance model");
} finally { await browser.close(); }

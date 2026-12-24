import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.AJUSTES_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00"),model=seedToModel(initialData(today));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,daily,full,path] of [[320,568,"v3","actual","/herramientas/ajustes"],[390,844,"actual","actual","/herramientas/ajustes"],[430,932,"v3","patrimonial","/ajustes"],[1280,900,"v3","actual","/ajustes"]]) {
  const cx=await b.newContext({viewport:{width,height},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"no-preference",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
  await p.addInitScript(({key,model,daily,full})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));const orig=Element.prototype.scrollIntoView;window.__settingsScroll=[];Element.prototype.scrollIntoView=function(opts){if(this.closest(".ajustes-tower"))window.__settingsScroll.push({id:this.id,opts});return orig.call(this,opts);};},{key,model,daily,full});
  await p.goto(root+"#"+path+"#ajustes-datos");
  await p.locator("#ajustes-datos:focus").waitFor();
  const first=await p.evaluate(()=>window.__settingsScroll.filter(x=>x.id==="ajustes-datos"));
  console.log("direct anchor",width,path,JSON.stringify(first));
  assert.equal(first.length,1,"Ajustes debe tener un solo desplazamiento al ancla de la Guía");
  assert.equal(first[0].opts.behavior,"instant");
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  // Start at index and select appearance via the real control. A keyboard
  // user should continue from the visible section, not the offscreen button.
  await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  const index=p.getByRole("navigation",{name:"Secciones de Ajustes"});
  const appearance=index.getByRole("button",{name:"Apariencia",exact:true});
  if(width<760)await appearance.tap();else await appearance.click();
  const target=p.locator("#ajustes-apariencia h2");
  assert.ok(await target.evaluate(e=>document.activeElement===e),"El índice enfoca el destino visible");
  const geometry=await target.evaluate(e=>({top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,viewport:innerHeight,header:document.querySelector(".s-top,.shell-top")?.getBoundingClientRect().bottom||0}));
  assert.ok(geometry.top>=geometry.header-2&&geometry.bottom<geometry.viewport-50,JSON.stringify(geometry));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  console.log("PASS settings anchor and index focus",width,daily,full,geometry);
  await cx.close();
 }
}finally{await b.close();}

/** PF-AUDIT-092: unclassified spend stays separate until the user classifies it. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {waitForPageState} from "./browserWait.mjs";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-18T12:00:00-05:00");
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,zoom] of (process.env.RETO_BASELINE?[[390,"actual",100]]:[[320,"v3",200],[390,"actual",100],[430,"v3",100]])){
  const m=seedToModel(initialData(today)),month=m.months[0];
  m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
  m.categories=[{id:1,name:"Comida QA",group:"variable",sortOrder:1},{id:2,name:"Ropa QA",group:"variable",sortOrder:2}];
  m.txns=[{id:1,monthId:month.id,week:2,section:"variable",date:"2026-12-12",name:"Comida QA",amount:49.99,accountId:1,sortOrder:1},{id:2,monthId:month.id,week:2,section:"variable",date:"2026-12-13",name:null,notes:"Compra pendiente QA",amount:10.01,accountId:1,sortOrder:2}];
  m.settings.retos={retos:[{id:1,nombre:"Reto terminado QA",tipo:"categoria",categoria:"Comida QA",seccion:"variable",inicio:"2026-12-11",dias:7,limite:50},{id:2,nombre:"Reto activo QA",tipo:"categoria",categoria:"Comida QA",seccion:"variable",inicio:"2026-12-11",dias:14,limite:50}],espera:[]};
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
   await p.addInitScript(({m,key,daily,zoom})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=zoom+"%";});},{m,key,daily,zoom});
   await p.goto(root+"#/hoy/retos");
   const row=name=>p.locator(".s-reto19-row").filter({hasText:name}),done=row("Reto terminado QA"),active=row("Reto activo QA");
   await done.waitFor();await active.waitFor();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const collapsedWords=await done.innerText();
   console.log("RETO SUMMARY",width,collapsedWords.trim().split(/\s+/).length,JSON.stringify(collapsedWords));
   if(width===390&&process.env.RETO_SCREENSHOT)await done.screenshot({path:process.env.RETO_SCREENSHOT});
   if(process.env.RETO_BASELINE){assert.match(await done.innerText(),/Logrado/);continue;}
   assert.match(await done.innerText(),/49\.99[\s\S]*10\.01 sin categoría[\s\S]*Por confirmar/);
   assert.doesNotMatch(await done.innerText(),/Logrado/);
   assert.match(await active.innerText(),/restante por confirmar/);
   assert.equal(await done.getByRole("button",{name:"Editar",exact:true}).count(),0,"management is contextual, not repeated in every collapsed card");
   const opener=done.locator(".s-reto19-main");await opener.focus();await opener.press("Enter");
   assert.equal(await opener.getAttribute("aria-expanded"),"true");
   const link=done.getByRole("link",{name:/Clasificar gastos/});await link.waitFor();
   assert.match(await done.innerText(),/Faltan datos de gasto para confirmar el resultado/);
   assert.ok((await done.getByRole("button",{name:"Editar",exact:true}).boundingBox()).height>=44);
   assert.ok((await done.getByRole("button",{name:"Eliminar",exact:true}).boundingBox()).height>=44);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"opening evidence does not write");
   await link.click();await p.waitForURL("**/#/plan/pendientes");
   const select=p.getByRole("combobox",{name:/Categoría para Compra pendiente QA/});await select.waitFor();
   await select.selectOption("Ropa QA");
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===2).name==="Ropa QA",key);
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),original=JSON.parse(before);
   const withoutName=row=>{const copy={...row};delete copy.name;return copy;};
   assert.deepEqual(after.txns.map(withoutName),original.txns.map(withoutName),"classification never changes amounts or accounts");
   assert.deepEqual(after.settings.retos,original.settings.retos,"results derive from evidence, never rewrite the challenge");
   await p.goBack();await p.waitForURL("**/#/hoy/retos");await done.waitFor();
   assert.match(await done.innerText(),/Logrado/);
   assert.match(await active.innerText(),/quedan \$0\.01/);
   assert.doesNotMatch(await done.innerText(),/sin categoría/);
   if(width===390){
    // A historical record is not listed in Pendientes. Reveal its actual
    // original movement instead of sending the reader to an empty list.
    const historic=structuredClone(original);
    historic.months.push({id:99,year:2026,month:12,label:"Hist Dic QA",kind:"history",sortOrder:99});
    historic.txns.find(t=>t.id===2).monthId=99;
    await p.evaluate(({key,historic})=>localStorage.setItem(key,JSON.stringify(historic)),{key,historic});
    await p.reload();await done.waitFor();
    assert.match(await done.innerText(),/Por confirmar/);
    await done.locator(".s-reto19-main").click();
    assert.equal(await done.getByRole("link",{name:/Clasificar gastos/}).count(),0);
    const exact=done.getByRole("link",{name:/Revisar gasto/});
    assert.match(await exact.getAttribute("href"),/^#\/(?:plan\/)?mes\/99#mov-2$/,"link targets the original book and record");
    await exact.click();await p.locator("#mov-2").waitFor();
    assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===2).name,key),null);
   }

   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   assert.deepEqual(errors,[]);
   console.log("PASS classification restores verified challenge",width,daily,zoom);
  }finally{await cx.close();}
 }
}finally{await b.close();}

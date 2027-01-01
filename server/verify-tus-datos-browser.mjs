/** Integration assertions for actual UI entrypoints, not text-grep of JSX. */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",backupKey=key+".respaldo",origin=`http://127.0.0.1:${process.env.TUS_DATOS_PORT||"4173"}/`,base=origin+"panel-financiero/#";
const raw=initialData();raw.settings.householdName="Hogar QA original";const model=seedToModel(raw);
const month=model.months.find(m=>m.kind==="plan")||model.months[0];
const today=`${month.year}-${String(month.month).padStart(2,"0")}-15`;
model.accounts.push({id:9901,name:"Cuenta QA",kind:"banco",openingBalance:500,sortOrder:1});
model.txns.push({id:9902,monthId:month.id,week:3,section:"variable",name:"Solo QA original",date:today,amount:17.25,sortOrder:1,accountId:9901,transferGroupId:null,transferLeg:null});
const modes=[{daily:"actual",full:"actual",surface:"full"},{daily:"actual",full:"patrimonial",surface:"full"},{daily:"actual",full:"patrimonial",surface:"daily"},{daily:"v3",full:"patrimonial",surface:"daily"}];
async function run(mode,startInGuide){
 const width=mode.surface==="daily"?(startInGuide?320:430):startInGuide?390:1440;
 const context=await browser.newContext({viewport:{width,height:900},isMobile:width<760,hasTouch:width<760,serviceWorkers:"block",acceptDownloads:true});
 await context.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await context.newPage();p.setDefaultTimeout(12000);
 await p.clock.setFixedTime(new Date(today+"T12:00:00"));
 await p.addInitScript(({model,key,mode})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:mode.daily,full:mode.full}));}},{model,key,mode});
 let accept=false;const dialogs=[];const errors=[];p.on("pageerror",e=>errors.push(e.message));
 p.on("dialog",async d=>{dialogs.push({type:d.type(),message:d.message()});if(d.type()==="confirm"&&accept)await d.accept();else await d.dismiss();});
 const settings=mode.surface==="daily"?"/herramientas/ajustes":"/ajustes",guide=mode.surface==="daily"?"/herramientas/guia":"/ayuda";
 const getRaw=()=>p.evaluate(k=>localStorage.getItem(k),key),getBackup=()=>p.evaluate(k=>localStorage.getItem(k),backupKey);
 const data=()=>p.locator(".tus-datos");
 const go=async route=>{await p.goto(base+route);await data().waitFor();};
 await go(startInGuide?guide:settings);
 assert.equal(await data().count(),1);
 assert.equal(await data().getByRole("button",{name:"Descargar JSON",exact:true}).count(),1);
 assert.equal(await data().getByRole("button",{name:"Descargar Excel",exact:true}).count(),1);
 assert.equal(await data().getByRole("button",{name:"Importar",exact:true}).count(),1);
 assert.equal(await data().locator('button').filter({hasText:"Empezar de cero"}).count(),0,"no weak reset in shared component");
 assert.equal(await p.locator("#zona-de-riesgo").count(),startInGuide?0:1);
 if(startInGuide)assert.equal(await data().getByRole("link",{name:/Empezar de cero en Ajustes/}).count(),1);
 const before=await getRaw(),beforeBackup=await getBackup(),replacement=JSON.parse(before);
 replacement.household.name="Hogar QA importado";replacement.txns.find(t=>t.id===9902).amount=31.50;
 const file={name:"qa-only.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(replacement))};
 await data().getByLabel("Archivo JSON").setInputFiles(file);
 assert.equal(await data().getByRole("button",{name:"Importar",exact:true}).isDisabled(),true,"checkbox required");
 await data().getByLabel("Reemplazar todo").check();
 await data().getByRole("button",{name:"Importar",exact:true}).click();await data().getByRole("button",{name:"Importar",exact:true}).waitFor();
 assert.equal(await getRaw(),before,"cancel import preserves bytes");assert.equal(await getBackup(),beforeBackup,"cancel creates no backup");
 await data().getByLabel("Archivo JSON").setInputFiles(file);await data().getByLabel("Reemplazar todo").check();
 accept=true;
 // Two activations in the same event turn while FileReader is asynchronous:
 // a second replacement would overwrite the recovery copy with imported data.
 const confirmBefore=dialogs.filter(d=>d.type==="confirm").length;
 const importButton=data().getByRole("button",{name:"Importar",exact:true});
 await importButton.evaluate(button=>{button.click();button.click();});
 await data().getByText("Hay un respaldo recuperable",{exact:true}).waitFor();
 await importButton.waitFor();
 assert.equal(dialogs.filter(d=>d.type==="confirm").length,confirmBefore+1,"rapid import must confirm exactly once");
 const imported=JSON.parse(await getRaw());assert.equal(imported.household.name,"Hogar QA importado");assert.equal(imported.txns.find(t=>t.id===9902).amount,31.5);assert.ok(await getBackup());
 // Restore through the shared component: cancel then accept.
 accept=false;await data().locator(".backup-notice").getByRole("button",{name:"Deshacer",exact:true}).click();
 assert.equal(JSON.parse(await getRaw()).txns.find(t=>t.id===9902).amount,31.5);
 accept=true;
 const restoreBefore=dialogs.filter(d=>d.type==="confirm").length;
 await data().locator(".backup-notice").getByRole("button",{name:"Deshacer",exact:true}).evaluate(button=>{
   const discard=[...button.closest(".backup-notice").querySelectorAll("button")].find(el=>el.textContent.trim()==="Descartar");
   button.click();button.click();discard?.click();
 });
 assert.equal(dialogs.filter(d=>d.type==="confirm").length,restoreBefore+1,"restore and discard share the same operation lock");
 await waitForPageState(p, ({key})=>JSON.parse(localStorage.getItem(key)).txns.some(t=>t.id===9902&&t.amount===17.25), {key}, 12000);
 const restored=JSON.parse(await getRaw());assert.equal(restored.household.name,"Hogar QA original");assert.equal(restored.txns.find(t=>t.id===9902).name,"Solo QA original");assert.equal(restored.txns.find(t=>t.id===9902).accountId,9901);
 // Reach the only destructive reset via contextual guide link or settings.
 if(startInGuide){await data().getByRole("link",{name:/Empezar de cero en Ajustes/}).click();await p.locator("#zona-de-riesgo").waitFor();assert.ok(p.url().endsWith(settings+"#zona-de-riesgo"),"guide preserves target mode + anchor");}
 else await p.locator("#zona-de-riesgo").waitFor();
 const region=p.locator("#zona-de-riesgo");assert.equal(await p.locator("#zona-de-riesgo").count(),1);
 await region.getByRole("button",{name:"Borrar todos mis datos…"}).click();
 const preReset=await getRaw();await region.getByLabel("Escribe BORRAR TODO").fill("BORRAR");
 assert.equal(await region.getByRole("button",{name:"Confirmar borrado"}).isDisabled(),true);
 await region.getByRole("button",{name:"Cancelar",exact:true}).click();assert.equal(await getRaw(),preReset,"cancel reset byte identical");
 await region.getByRole("button",{name:"Borrar todos mis datos…"}).click();await region.getByLabel("Escribe BORRAR TODO").fill("BORRAR TODO");
 await region.getByRole("button",{name:"Confirmar borrado"}).click();await region.getByText("Hogar reiniciado.",{exact:false}).waitFor();
 const empty=JSON.parse(await getRaw());assert.equal(empty.txns.length,0);assert.ok(await getBackup(),"reset creates backup");
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem("panel-financiero-layout-prefs-v1"))),{daily:mode.daily,full:mode.full});
 await go(startInGuide?guide:settings);await data().getByText("Hay un respaldo recuperable",{exact:true}).waitFor();await data().locator(".backup-notice").getByRole("button",{name:"Deshacer",exact:true}).click();
 await waitForPageState(p, ({key})=>JSON.parse(localStorage.getItem(key)).txns.some(t=>t.id===9902&&t.amount===17.25), {key}, 12000);
 assert.deepEqual(errors,[]);
 console.log("PASS",mode.surface,mode.daily,mode.full,startInGuide?"Guide":"Settings","import cancel, backup, restore, phrase reset, reset cancel, restore, preference preserved; dialogs",dialogs.length);
 await context.close();
}
async function runCapacity(){
 const context=await browser.newContext({viewport:{width:320,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await context.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await context.newPage();p.setDefaultTimeout(12000);
  await p.addInitScript(({key,model})=>{
    if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));
      localStorage.setItem("panel-financiero-qa-capacity","x".repeat(Math.floor(3.6*1024*1024/2)));}
    const api=navigator.storage;
    Object.defineProperty(api,"estimate",{configurable:true,value:async()=>({usage:73728,quota:10*1024*1024*1024})});
  },{key,model});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.clock.setFixedTime(new Date(today+"T12:00:00"));await p.goto(base+"/herramientas/ajustes#ajustes-datos");
  const data=p.locator(".tus-datos");await data.waitFor();
  const snapshot=await p.evaluate(k=>[localStorage.getItem(k),localStorage.getItem("panel-financiero-qa-capacity")],key);
  await data.getByText("Espacio usado: 72 KB de 10 GB.",{exact:true}).waitFor();
  assert.match(await data.locator("[data-local-capacity]").innerText(),/3,6 MB de ~5 MB/);
  assert.match(await data.locator("[data-cloud-capacity]").innerText(),/de 4 MB/);
  await data.getByText("Espacio local justo; descarga un respaldo.",{exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(k=>[localStorage.getItem(k),localStorage.getItem("panel-financiero-qa-capacity")],key),snapshot);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS AUD-088 capacity: quota origin 10GB independent from local 3.6MB, truthful cloud estimate, no writes");
 }finally{await context.close()}
}
try{
 if(process.env.QA_CAPACITY_ONLY!=="1"){for(const mode of modes)for(const fromGuide of [false,true])await run(mode,fromGuide);console.log("PASS TusDatos 8 entry/layout scenarios");}
 await runCapacity();
}finally{await browser.close();}

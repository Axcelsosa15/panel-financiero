/** Integration assertions for actual UI entrypoints, not text-grep of JSX. */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",backupKey=key+".respaldo",base="http://127.0.0.1:4173/panel-financiero/#";
const raw=initialData();raw.settings.householdName="Hogar QA original";const model=seedToModel(raw);
const month=model.months.find(m=>m.kind==="plan")||model.months[0];
const today=`${month.year}-${String(month.month).padStart(2,"0")}-15`;
model.accounts.push({id:9901,name:"Cuenta QA",kind:"banco",openingBalance:500,sortOrder:1});
model.txns.push({id:9902,monthId:month.id,week:3,section:"variable",name:"Solo QA original",date:today,amount:17.25,sortOrder:1,accountId:9901,transferGroupId:null,transferLeg:null});
const modes=[{daily:"actual",full:"actual",surface:"full"},{daily:"actual",full:"patrimonial",surface:"full"},{daily:"actual",full:"patrimonial",surface:"daily"},{daily:"v3",full:"patrimonial",surface:"daily"}];
async function run(mode,startInGuide){
 const context=await browser.newContext({viewport:{width:startInGuide?390:1440,height:900},serviceWorkers:"block",acceptDownloads:true});
 await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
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
 await data().getByRole("button",{name:"Importar",exact:true}).click();
 await data().getByText("Hay un respaldo recuperable",{exact:true}).waitFor();
 const imported=JSON.parse(await getRaw());assert.equal(imported.household.name,"Hogar QA importado");assert.equal(imported.txns.find(t=>t.id===9902).amount,31.5);assert.ok(await getBackup());
 // Restore through the shared component: cancel then accept.
 accept=false;await data().locator(".backup-notice").getByRole("button",{name:"Deshacer",exact:true}).click();
 assert.equal(JSON.parse(await getRaw()).txns.find(t=>t.id===9902).amount,31.5);
 accept=true;await data().locator(".backup-notice").getByRole("button",{name:"Deshacer",exact:true}).click();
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
try{for(const mode of modes)for(const fromGuide of [false,true])await run(mode,fromGuide);console.log("PASS TusDatos 8 entry/layout scenarios");}finally{await browser.close();}

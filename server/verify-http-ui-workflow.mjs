/** Browser → actual Express API → disposable SQLite, not mocked responses.
 * Run against a server-mode Vite build rooted at / in an isolated copy. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {openDb,replaceModel} from "./db.js";
import {normalizeImportModel} from "./importModel.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const project=fileURLToPath(new URL("..",import.meta.url)),port=Number(process.env.QA_HTTP_UI_PORT||8799),root="http://127.0.0.1:"+port+"/";
const now=new Date(),modelMonth=new Date(now.getFullYear(),now.getMonth(),1),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
const later=new Date(now.getFullYear(),now.getMonth(),now.getDate()+2),after=[later.getFullYear(),String(later.getMonth()+1).padStart(2,"0"),String(later.getDate()).padStart(2,"0")].join("-");
const week=now.getDate()<=7?1:now.getDate()<=14?2:now.getDate()<=21?3:4;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const width of [1440,390]){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pfinance-real-browser-")),dbPath=path.join(dir,"temp.db"),backupDir=path.join(dir,"backups");
  const m=seedToModel(initialData(modelMonth)),month=m.months[0];m.household.name="QA real HTTP";
  m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:2000,sortOrder:1}];
  m.debts=[{id:1,name:"Deuda QA",currentBalance:700,originalBalance:1000,minPayment:50,apr:.1,dueDay:28,sortOrder:1}];
  m.plans=[{id:1,name:"Previsto real QA",section:"variable",amount:100.01,dueDate:today,accountId:1,sortOrder:1}];
  m.txns=[{id:1,monthId:month.id,week,section:"variable",name:"Primero QA",date:today,amount:10,accountId:1,sortOrder:1},{id:2,monthId:month.id,week,section:"variable",name:"Segundo QA",date:today,amount:20,accountId:1,sortOrder:2}];
  let server,cx;
  try{
   const db=openDb(dbPath);try{replaceModel(db,normalizeImportModel(m));}finally{db.close();}
   server=spawn(process.execPath,[path.join(project,"server/index.js")],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:backupDir,PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:["ignore","ignore","pipe"]});
   let stderr="";server.stderr.on("data",b=>stderr+=b.toString());
   let ready=false;for(let i=0;i<60;i++){try{if((await fetch(root+"api/state")).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready,stderr);
   cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",timezoneId:"America/New_York",acceptDownloads:true});
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[];p.setDefaultTimeout(12000);p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
   const get=async()=>{const r=await p.request.get(root+"api/export.json");assert.equal(r.status(),200);return r.json();};
   const waitFor=async predicate=>{for(let i=0;i<80;i++){const data=await get();if(predicate(data))return data;await p.waitForTimeout(50);}throw Error("Timed out waiting for SQLite predicate");};
   await p.goto(root+"#/ajustes");const before=await get();
   await p.getByRole("group",{name:"Diseño del Panel completo"}).getByRole("button",{name:"Patrimonial",exact:true}).click();await p.locator(".wrap.patrimonial").waitFor();
   assert.deepEqual(await get(),before,"layout switch leaves SQLite model unchanged");
   await p.goto(root+"#/mes");const a=p.locator("#mov-1").getByLabel("Monto",{exact:true}),b=p.locator("#mov-2").getByLabel("Monto",{exact:true});
   await a.fill("11.11");await a.press("Enter");await b.fill("22.22");await b.press("Enter");
   await waitFor(d=>d.txns.find(t=>t.id===1).amount===11.11&&d.txns.find(t=>t.id===2).amount===22.22);
   await p.locator(".quick-add-header").click();const quick=p.getByRole("dialog",{name:"Captura rápida"});await quick.waitFor();
   await quick.locator("input[list=fab-names]").fill("Captura HTTP QA");await quick.getByLabel("Monto",{exact:true}).fill("7.25");
   const account=quick.getByLabel("Cuenta",{exact:true});if(await account.count())await account.selectOption("1");
   await quick.getByRole("button",{name:"Guardar",exact:true}).click();
   await waitFor(d=>d.txns.some(t=>t.name==="Captura HTTP QA"&&t.amount===7.25));
   await quick.waitFor({state:"detached"});
   await p.goto(root+"#/deudas");if(width===390)await p.getByRole("button",{name:"Detalle de Deuda QA"}).click();await p.getByRole("button",{name:"Registrar un pago de Deuda QA"}).click();
   const payment=p.getByRole("dialog",{name:"Pago de Deuda QA"});await payment.getByLabel("Monto del pago").fill("50");await payment.getByLabel("Fecha del pago").fill(today);await payment.getByLabel("Cuenta",{exact:true}).selectOption("1");
   await payment.getByRole("button",{name:"Registrar pago"}).click();await waitFor(d=>d.txns.filter(t=>t.name==="Deuda QA"&&t.section==="deuda"&&t.amount===50).length===1);
   await payment.waitFor({state:"detached"});
   const confirmed=await get();
   await p.goto(root+"#/mapa-financiero");const event=p.locator(".fm-agenda-event").filter({hasText:"Previsto real QA"});await event.waitFor();
   // Desktop pointer and mobile-accessible date editor both enter the same confirmation.
   if(width===1440){
    await event.locator(".fm-drag-handle").dragTo(p.locator('.fm-day[data-date="'+after+'"]'));
    const review=p.getByRole("region",{name:"Confirmar cambio de fecha"});await review.waitFor();
    assert.equal((await get()).plans[0].dueDate,today);await review.getByRole("button",{name:"Confirmar nueva fecha"}).click();
   }else{
    await event.getByRole("button",{name:"Mover",exact:true}).click();
    await event.getByLabel("Nueva fecha de Previsto real QA").fill(after);
    assert.equal((await get()).plans[0].dueDate,today);
    await event.getByRole("button",{name:"Guardar fecha"}).click();
   }
   const moved=await waitFor(d=>d.plans[0].dueDate===after);assert.deepEqual(moved.txns,confirmed.txns,"date move does not write ledger");
   await p.goto(root+"#/herramientas/ajustes");await p.getByRole("group",{name:"Diseño del modo diario"}).getByRole("button",{name:"V3 compacta",exact:true}).click();await p.locator(".s-v3-layout").waitFor();
   await p.goto(root+"#/plan/mes");await p.locator("h1").first().waitFor();
   assert.deepEqual(await get(),moved,"daily switch preserves SQLite model");
   const exportResponse=await p.request.get(root+"api/export.xlsx");assert.equal(exportResponse.status(),200);
   const exportBytes=await exportResponse.body();assert.equal(exportBytes.subarray(0,2).toString(),"PK");
   const wb=new ExcelJS.Workbook();await wb.xlsx.load(exportBytes);
   let capture=false;wb.getWorksheet("Movimientos").eachRow(row=>{if(row.getCell(5).value==="Captura HTTP QA"){capture=true;assert.equal(row.getCell(7).value,7.25);}});assert.ok(capture);
   assert.equal(await p.evaluate(()=>localStorage.getItem("panel-financiero-model-v1")),null,"real server build did not use local financial store");
   assert.deepEqual(errors,[]);console.log("PASS real browser → HTTP → SQLite",width,"layout, concurrent edits, quick capture, debt payment, confirmed calendar move, daily layout");
  }finally{if(cx)await cx.close();if(server&&server.exitCode===null){server.kill();await new Promise(r=>server.once("exit",r));}await fs.rm(dir,{recursive:true,force:true});}
 }
}finally{await browser.close();}

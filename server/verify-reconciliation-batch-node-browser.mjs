/** Run after npm run build (Node mode). Real temporary SQLite; no user database. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
import {openDb,replaceModel} from "./db.js";
import {normalizeImportModel} from "./importModel.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const port=Number(process.env.QA_HTTP_PORT||8797),url="http://127.0.0.1:"+port,today=new Date("2026-12-22T12:00:00-05:00");
const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pfinance-batch-node-")),dbPath=path.join(dir,"test.db");
let server,browser;
try {
 const m=seedToModel(initialData(today)),month=m.months[0];
 m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
 m.txns=[1,2,3].map(id=>({id,monthId:month.id,week:3,section:"variable",name:"Compra QA "+id,date:"2026-12-18",amount:id*10,accountId:null,transferGroupId:null,sortOrder:id}));
 const db=openDb(dbPath);try{replaceModel(db,normalizeImportModel(m));}finally{db.close();}
 server=spawn(process.execPath,["server/index.js"],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:path.join(dir,"backups"),PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:"pipe"});
 const data=async()=>{const r=await fetch(url+"/api/export.json");assert.equal(r.status,200);return (await r.json()).txns;};
 for(let i=0;i<60;i++){try{await data();break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
 const cx=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(9000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.goto(url+"/#/detalle#sin-cuenta");
 const bulk=p.getByRole("region",{name:"Asignar cuenta en grupo"});
 await bulk.getByLabel("Cuenta para todos").selectOption("1");
 await bulk.getByRole("button",{name:/Revisar grupo/}).click();
 await bulk.getByText(/se guardan las filas una por una/).waitFor();
 assert.equal(await bulk.getByRole("button",{name:/Deshacer asignación/}).count(),0);
 await bulk.getByRole("button",{name:"Cancelar asignación"}).click();
 assert.deepEqual((await data()).map(t=>t.accountId),[null,null,null]);
 await bulk.getByRole("button",{name:/Revisar grupo/}).click();
 await p.route("**/api/txns/2",r=>r.request().method()==="PATCH"?r.fulfill({status:500,contentType:"application/json",body:JSON.stringify({error:"QA fallo segunda fila"})}):r.continue());
 await bulk.getByRole("button",{name:/Aplicar asignación/}).click();
 const alert=bulk.getByRole("alert");await alert.waitFor();
 assert.match(await alert.innerText(),/Confirmados: #1\. No confirmados: #2, #3/);
 assert.match(await alert.innerText(),/QA fallo segunda fila/);
 assert.deepEqual((await data()).map(t=>t.accountId),[1,null,null]);
 assert.equal(await p.getByLabel("Asignar cuenta a 1",{exact:true}).count(),0,"first confirmed row removed from pending UI");
 assert.equal(await p.getByLabel("Asignar cuenta a 2",{exact:true}).count(),1);
 assert.equal(await bulk.getByRole("button",{name:/Deshacer asignación/}).count(),0);
 await p.unroute("**/api/txns/2");
 await bulk.getByRole("button",{name:/Revisar grupo/}).click();
 await bulk.getByRole("button",{name:/Aplicar asignación/}).click();
 await bulk.getByText("Cuenta asignada a 2 movimientos.",{exact:true}).waitFor();
 assert.deepEqual((await data()).map(t=>t.accountId),[1,1,1]);assert.deepEqual(errors,[]);
 await cx.close();console.log("PASS Node real HTTP/SQLite: sequential warning, partial exact IDs, refreshed UI, retry only pending");
}finally{if(browser)await browser.close();if(server&&server.exitCode===null){server.kill();await new Promise(r=>server.once("exit",r));}await fs.rm(dir,{recursive:true,force:true});}

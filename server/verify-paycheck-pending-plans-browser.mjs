import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",origin=process.env.BASE_URL||"http://127.0.0.1:4173",base=origin+"/panel-financiero/#";
const model=seedToModel(initialData(new Date(2026,11,16,12)));
model.settings.paycheck={net:500,hourlyNet:0,essentials:100,weekly:100,floor:50};
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
model.budgetLines=[{id:1,name:"Internet",group:"fijo",monthlyAmount:60,dueDay:18,sortOrder:1}];
model.plans=[{id:1,name:"Reparación QA",section:"variable",amount:300,saved:0,dueDate:"2026-12-17",accountId:1,sortOrder:1}];
try{
 for(const width of [320,390,430,1280]){
 const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 await cx.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));}},{model,key});
 const p=await cx.newPage();await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));const errors=[];p.on("pageerror",e=>errors.push(e.message));
 const notice=p.locator('[aria-label="Previstos pendientes hasta el cobro"]');
 const stored=()=>p.evaluate(k=>localStorage.getItem(k),key);
 await p.goto(base+"/hoy");await notice.waitFor();
 const before=await stored();
 assert.match(await p.locator(".s-v3-paycheck").innerText(),/Margen provisional sin previstos pendientes[\s\S]*\$290\.00/);
 assert.match(await notice.innerText(),/\$300\.00[\s\S]*faltan \$10\.00/);
 if(width===390&&process.env.EVIDENCE_DIR)await p.locator(".s-v3-paycheck").screenshot({path:process.env.EVIDENCE_DIR+"/weekly-margin-390.png"});
 await p.getByRole("button",{name:"Ocultar saldo del cheque"}).click();
 assert.ok(!(await notice.innerText()).includes("$300.00"));
 await p.getByRole("button",{name:"Mostrar saldo del cheque"}).click();
 assert.equal(await notice.getByRole("link",{name:"Revisar Próximos →"}).getAttribute("href"),"#/metas");
 await p.locator(".s-v3-paycheck").getByRole("link",{name:"Ver el plan del cheque →"}).click();
 await p.locator(".s-cheque-hero").waitFor();await notice.waitFor();
 assert.match(await p.locator(".s-cheque-hero").innerText(),/Margen provisional sin previstos[\s\S]*\$290\.00/i);
 const summary=p.locator(".s-cheque-head p");
 assert.match(await summary.innerText(),/saldo registrado[\s\S]*\$500\.00[\s\S]*margen provisional[\s\S]*\$290\.00/i);
 assert.match(await summary.innerText(),/cobro previsto es de \$500\.00/i);
 assert.doesNotMatch(await summary.innerText(),/^Tienes|Ese día entra/);
 if(width===390&&process.env.EVIDENCE_DIR)await p.locator(".s-cheque-head").screenshot({path:process.env.EVIDENCE_DIR+"/cheque-resumen-provisional-390.png"});
 assert.match(await notice.innerText(),/\$300\.00[\s\S]*faltan \$10\.00/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await notice.getByRole("link",{name:"Revisar Próximos →"}).click();
 await p.locator("#plan-1").waitFor();assert.match(await p.locator("#plan-1").innerText(),/Reparación QA/);
 await p.goto(base+"/cheque");await notice.waitFor();
 assert.match(await notice.innerText(),/\$300\.00[\s\S]*faltan \$10\.00/);
 await p.goto(base+"/inmersiva/hoy");await notice.waitFor();
 assert.match(await p.locator(".im-hero").innerText(),/Margen provisional sin previstos/i);
 assert.match(await notice.innerText(),/\$300\.00[\s\S]*faltan \$10\.00/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.equal(await stored(),before);
 // A plan without a valid date must keep the same margin provisional. Do
 // not invent a date, reserve its amount, or let a missing date hide it.
 await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.plans[0].dueDate=null;localStorage.setItem(k,JSON.stringify(m));},key);
 const undated=await stored();
 await p.goto(base+"/hoy");await p.reload();await notice.waitFor();
 assert.match(await p.locator(".s-v3-paycheck").innerText(),/Margen provisional hasta el cobro[\s\S]*\$290\.00/);
 assert.match(await notice.innerText(),/1 previsto sin fecha válida/);
 assert.doesNotMatch(await notice.innerText(),/\$300\.00|faltan \$10\.00/);
 assert.ok(await notice.getByRole("link",{name:"Revisar Próximos →"}).isVisible());
 await p.locator(".s-v3-paycheck").getByRole("link",{name:"Ver el plan del cheque →"}).click();await notice.waitFor();
 assert.match(await p.locator(".s-cheque-hero").innerText(),/Margen provisional[\s\S]*\$290\.00/i);
 assert.match(await notice.innerText(),/1 previsto sin fecha válida/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.equal(await stored(),undated);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS weekly pending plan workflow",width);
 }
}finally{await browser.close();}

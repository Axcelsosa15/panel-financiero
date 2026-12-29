import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const origin=process.env.PAYCHECK_PREVIEW_ORIGIN||"http://127.0.0.1:4173";
const key="panel-financiero-model-v1",base=origin+"/panel-financiero/#";
try{
for(const [full,daily,width] of [["actual","actual",1440],["patrimonial","v3",390]]){
 const model=seedToModel(initialData(new Date(2026,11,16)));model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.paycheck={net:500,hourlyNet:0,essentials:50,weekly:100,floor:100};model.settings.monthChoice="Dic 2026";
 model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:1000,sortOrder:1}];
 model.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:300,dueDay:18,week:null,sortOrder:1}];
 model.txns=[{time:null,mood:null,transferGroupId:null,transferLeg:null,id:1,monthId:1,week:3,section:"fijo",name:"Renta QA",date:"2026-12-18",amount:300,accountId:1,sortOrder:1},{time:null,mood:null,transferGroupId:null,transferLeg:null,id:2,monthId:1,week:3,section:"variable",name:"Gas QA",date:"2026-12-17",amount:25,accountId:1,sortOrder:2}];
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
 await p.addInitScript(({key,model,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,model,full,daily});
 const modelNow=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 await p.goto(base+"/cheque");await p.locator(".pay-hero").waitFor();
 assert.equal(await p.locator(".pay-hero").innerText(),"$525.00");
 const firstPanel=await p.locator('[data-page-layout="cheque"] .pw-panel').first().getAttribute("data-panel");
 assert.equal(firstPanel,full==="patrimonial"?"available":"plan","default decision hierarchy is scoped to Patrimonial");
 assert.match(await p.locator(".pay-box").filter({hasText:"Pagos y vencimientos hasta cobrar"}).first().innerText(),/\$325\.00/);
 await p.goto(base+"/plan/cheque");const dailyHero=p.locator(".s-cheque-hero .s-hero-number");await dailyHero.waitFor();assert.equal(await dailyHero.innerText(),"$525.00");
 const snapshot=await modelNow();
 // Switch views less than the 700ms autosave debounce after valid input.
 await p.getByLabel("Cheque neto habitual").fill("543.21");

 await p.evaluate(()=>{location.hash="#/cheque"});
 await p.locator(".pay-hero").waitFor();
 for(let i=0;i<30;i++){if(await p.getByLabel("Cheque neto habitual").inputValue()==="543.21")break;await p.clock.runFor(100);}

 assert.equal(await p.getByLabel("Cheque neto habitual").inputValue(),"543.21","valid edit must not disappear on rapid layout navigation");
 await p.clock.runFor(1000);
 const after=await modelNow();assert.equal(after.settings.paycheck.net,543.21);assert.deepEqual(after.txns,snapshot.txns);assert.deepEqual(after.accounts,snapshot.accounts);assert.deepEqual(after.budgetLines,snapshot.budgetLines);

 // A valid autosave handoff is exempt from route confirmation; a failed or invalid draft isn't.
 await p.evaluate(k=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,v){if(key===k&&JSON.parse(v).settings?.paycheck?.net===555.55)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,key,v);};},key);
 const net=p.getByLabel("Cheque neto habitual");await net.fill("555.55");await p.clock.runFor(1100);
 await p.getByText(/El almacenamiento del navegador está lleno/).first().waitFor();
 assert.equal((await modelNow()).settings.paycheck.net,543.21);
 let warnings=0;p.once("dialog",d=>{warnings++;return d.dismiss();});await p.evaluate(()=>{location.hash="#/plan/cheque"});await p.clock.runFor(300);
 await p.locator(".pay-hero").waitFor();assert.equal(warnings,1);assert.equal(await net.inputValue(),"555.55");
 assert.equal((await modelNow()).settings.paycheck.net,543.21,"failed auto-save has not changed persisted amount");
 await net.fill("-1");p.once("dialog",d=>{warnings++;return d.dismiss();});await p.evaluate(()=>{location.hash="#/plan/cheque"});await p.clock.runFor(300);
 assert.equal(warnings,2);assert.equal(await net.inputValue(),"-1");
 await net.fill("556.56");await p.evaluate(()=>{location.hash="#/plan/cheque"});await p.locator(".s-cheque-hero").waitFor();
 for(let i=0;i<30&&(await modelNow()).settings.paycheck.net!==556.56;i++)await p.clock.runFor(100);
 assert.equal((await modelNow()).settings.paycheck.net,556.56);

 await cx.close();console.log("PASS paycheck future outflows and rapid shared scenario handoff",full,daily,width);
}
// The risk is visible in both existing layouts without changing aggregate dollars.
for(const width of [320,390,430]){
 const model=seedToModel(initialData(new Date(2026,11,16)));model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.paycheck={net:0,hourlyNet:0,essentials:0,weekly:0,floor:0};model.settings.monthChoice="Dic 2026";
 model.accounts=[{id:1,kind:"banco",name:"Débito QA",openingBalance:25,sortOrder:1},{id:2,kind:"banco",name:"Reserva QA",openingBalance:225,sortOrder:2}];
 model.budgetLines=[];model.debts=[];model.txns=[{time:null,mood:null,transferGroupId:null,transferLeg:null,id:1,monthId:1,week:3,section:"variable",name:"Pago próximo",date:"2026-12-17",amount:80,accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
 await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,model});
 await p.goto(base+"/plan/cheque");const hero=p.locator(".s-cheque-hero .s-hero-number");await hero.waitFor();assert.equal(await hero.innerText(),"$170.00");
 await p.locator(".s-cheque-warn-list summary").click();const warn=p.getByText(/Débito QA: faltan \$55\.00/);await warn.waitFor();
 assert.match(await warn.innerText(),/si no entra dinero antes/);
 assert.ok(await p.locator(".s-cheque-warn").evaluate(el=>el.scrollWidth<=el.clientWidth+1),"no horizontal overflow of visible warning");
 await p.goto(base+"/cheque");await p.locator(".pay-hero").waitFor();assert.equal(await p.locator(".pay-hero").innerText(),"$170.00");
 await p.getByText(/Débito QA: faltan \$55\.00/).first().waitFor();
 const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(after.accounts,model.accounts);assert.deepEqual(after.txns,model.txns);
 await cx.close();console.log("PASS account-specific debit warning with aggregate margin unchanged",width);
}
// Same all-date balance and row count after moving a real ledger entry onto today.
// Storage updates originate in another tab; the open plan must not reserve twice
// or present the former cash after the item ceases to be future.
for(const width of [320,390,430]){
 const model=seedToModel(initialData(new Date(2026,11,16)));
 model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.monthChoice="Dic 2026";
 model.settings.paycheck={net:0,hourlyNet:0,essentials:0,weekly:0,floor:0};
 model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:100,sortOrder:1}];
 model.budgetLines=[];model.debts=[];model.txns=[{id:1,monthId:1,week:3,section:"variable",name:"Gasto QA",amount:7.25,date:"2026-12-17",accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const tabs=[];
 for(const route of ["/cheque","/plan/cheque"]){
  const p=await cx.newPage();p.setDefaultTimeout(10000);
  await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
  await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,model});
  await p.goto(base+route);
  const hero=p.locator(route==="/cheque"?".pay-hero":".s-cheque-hero .s-hero-number");
  await hero.waitFor();assert.equal(await hero.innerText(),"$92.75");
  tabs.push({p,hero});
 }
 const writer=await cx.newPage();
 await writer.goto(origin+"/panel-financiero/");
 await writer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns[0].date="2026-12-16";localStorage.setItem(k,JSON.stringify(m));},key);
 for(const {p,hero} of tabs){
  // Give storage event and React effects a bounded opportunity.
  for(let i=0;i<20;i++){await p.clock.runFor(100);await new Promise(r=>setTimeout(r,25));}
  assert.equal(await hero.innerText(),"$92.75","date edit in another tab must refresh authoritative cash before releasing future reservation");
 }
 await writer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.accounts[0].openingBalance=null;localStorage.setItem(k,JSON.stringify(m));},key);
 for(const {p,hero} of tabs){
  for(let i=0;i<30&&(await hero.count());i++){await p.clock.runFor(100);await new Promise(r=>setTimeout(r,25));}
  assert.equal(await hero.count(),0,"unknown opening balance must not publish an available margin");
  assert.match(await p.getByText(/Completa los importes en dólares/).first().innerText(),/Completa los importes/);
 }
 await writer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.accounts[0].openingBalance=0;localStorage.setItem(k,JSON.stringify(m));},key);
 for(const {p,hero} of tabs){
  for(let i=0;i<30&&!(await hero.count());i++){await p.clock.runFor(100);await new Promise(r=>setTimeout(r,25));}
  assert.equal(await hero.innerText(),"$7.25","confirmed zero with debit must show exact shortage");
 }
 const after=await writer.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(after.txns.length,1);assert.equal(after.txns[0].amount,7.25);assert.equal(after.txns[0].date,"2026-12-16");
 assert.equal(after.accounts[0].openingBalance,0);assert.deepEqual(after.settings.paycheck,model.settings.paycheck);
 await cx.close();console.log("PASS cross-tab cash refresh and unknown vs confirmed zero",width);
}
// Cash used for a what-if stays distinct from actual accounts. A storage
// update may change the real balance, not silently erase the local scenario.
for(const width of [320,390,430]){
 const model=seedToModel(initialData(new Date(2026,11,16)));
 model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.monthChoice="Dic 2026";model.settings.paycheck={net:0,hourlyNet:0,essentials:0,weekly:0,floor:0};model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:100,sortOrder:1}];model.budgetLines=[];model.debts=[];model.txns=[{id:1,monthId:1,week:3,section:"variable",name:"Gasto QA",amount:7.25,date:"2026-12-17",accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const tabs=[];
  for(const route of ["/cheque","/plan/cheque"]){
   const p=await cx.newPage();p.setDefaultTimeout(6000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
   await p.addInitScript(({key,model,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:width===390?"actual":"v3"}));}},{key,model,width});
   await p.goto(base+route);
   const hero=p.locator(route==="/cheque"?".pay-hero":".s-cheque-hero .s-hero-number");await hero.waitFor();
   const cash=p.getByLabel("Banco y efectivo hoy",{exact:false}).first();
   await cash.fill("125");await p.getByText("Margen de simulación manual",{exact:false}).first().waitFor();
   await p.getByText(/Tus cuentas muestran \$100\.00/).first().waitFor();
   assert.equal(await hero.innerText(),"$117.75");
   tabs.push({p,hero,cash});
  }
  const writer=await cx.newPage();await writer.goto(origin+"/panel-financiero/");
  await writer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns[0].date="2026-12-16";localStorage.setItem(k,JSON.stringify(m));},key);
  for(const {p,hero,cash} of tabs){
   for(let i=0;i<30;i++){await p.clock.runFor(100);if(await p.getByText(/Tus cuentas muestran \$92\.75/).count())break;await new Promise(r=>setTimeout(r,25));}
   await p.getByText(/Tus cuentas muestran \$92\.75/).first().waitFor();
   assert.equal(await cash.inputValue(),"125");assert.equal(await hero.innerText(),"$125.00");
   await p.getByRole("button",{name:"Actualizar saldo y fecha",exact:true}).first().click();
   assert.equal(await cash.inputValue(),"92.75");assert.equal(await hero.innerText(),"$92.75");
   assert.equal(await p.getByText("Margen de simulación manual",{exact:false}).count(),0);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  }
  for(const {cash} of tabs)await cash.fill("125");
  await writer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.accounts[0].openingBalance=null;localStorage.setItem(k,JSON.stringify(m));},key);
  for(const {p,hero,cash} of tabs){
   for(let i=0;i<30;i++){await p.clock.runFor(100);if(await p.getByText(/Tus cuentas están sin saldo confirmado/).count())break;await new Promise(r=>setTimeout(r,25));}
   await p.getByText(/Tus cuentas están sin saldo confirmado/).first().waitFor();
   assert.equal(await cash.inputValue(),"125");assert.equal(await hero.innerText(),"$125.00");
   await p.getByRole("button",{name:"Actualizar saldo y fecha",exact:true}).first().click();
   assert.equal(await cash.inputValue(),"");await hero.waitFor({state:"detached"});
  }
  const after=await writer.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  assert.deepEqual(after.settings.paycheck,model.settings.paycheck);assert.equal(after.accounts[0].openingBalance,null);assert.equal(after.txns[0].amount,7.25);assert.equal(after.txns.length,1);
  console.log("PASS saldo manual de simulación se conserva, cuenta real visible, volver a saldo",width);
 }finally{await cx.close();}
}
// A malformed incoming leg cannot cancel a positive recorded debit in
// available cash. Both layouts present the same conservative scenario.
for(const width of [320,390,430,1280]){
 const model=seedToModel(initialData(new Date(2026,11,16)));
 model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.monthChoice="Dic 2026";model.settings.paycheck={net:0,hourlyNet:0,essentials:0,weekly:0,floor:0};
 model.accounts=[{id:1,kind:"banco",name:"A QA",openingBalance:100,sortOrder:1},{id:2,kind:"banco",name:"B QA",openingBalance:0,sortOrder:2}];
 model.budgetLines=[];model.debts=[];
 model.txns=[{time:null,mood:null,id:10,monthId:1,week:3,section:"transferencia",name:"QA",amount:80,date:"2026-12-17",accountId:1,transferGroupId:1,transferLeg:"out"},{time:null,mood:null,id:10,monthId:1,week:3,section:"transferencia",name:"QA",amount:80,date:"2026-12-17",accountId:2,transferGroupId:1,transferLeg:"in"}];
 const cx=await browser.newContext({viewport:{width,height:900},isMobile:width<760,hasTouch:width<760,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
 await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,model});
 await p.goto(base+"/plan/cheque");const hero=p.locator(".s-cheque-hero .s-hero-number");await hero.waitFor();
 assert.equal(await hero.innerText(),"$20.00");
 await p.locator(".s-cheque-warn-list summary").click();await p.getByText(/sin acreditar entradas sin verificar/).waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await p.goto(base+"/cheque");await p.locator(".pay-hero").waitFor();assert.equal(await p.locator(".pay-hero").innerText(),"$20.00");
 const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(after.accounts,model.accounts);assert.deepEqual(after.txns,model.txns);
 await cx.close();console.log("PASS unverified future transfer reserves $80 in both layouts",width);
}
// The malformed legacy date never appears on the real timeline. It must
// not clear a fixed bill or promise unreserved cash.
for(const width of [320,390,430]){
 const model=seedToModel(initialData(new Date(2026,11,16)));
 model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.monthChoice="Dic 2026";model.settings.paycheck={net:0,hourlyNet:0,essentials:0,weekly:0,floor:0};
 model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:100,sortOrder:1}];
 model.budgetLines=[{id:1,group:"fijo",name:"Internet QA",monthlyAmount:80,dueDay:18,week:null,sortOrder:1}];
 model.debts=[];model.txns=[{time:null,mood:null,transferGroupId:null,transferLeg:null,id:1,monthId:1,week:3,section:"fijo",name:"Internet QA",date:"2026-12-17x",amount:80,accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
 await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,model});
 await p.goto(base+"/plan/cheque");const hero=p.locator(".s-cheque-hero .s-hero-number");await hero.waitFor();assert.equal(await hero.innerText(),"$20.00");
 await p.locator(".s-cheque-warn-list summary").click();await p.getByText(/sin fecha válida; no se usan como prueba de pago/).waitFor();
 assert.match(await p.locator(".s-cheque-hero").innerText(),/Margen provisional/i);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await p.goto(base+"/cheque");await p.locator(".pay-hero").waitFor();assert.equal(await p.locator(".pay-hero").innerText(),"$20.00");
 await p.getByText(/sin fecha válida; no se usan como prueba de pago/).first().waitFor();
 assert.deepEqual((await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)).txns,model.txns);
 await cx.close();console.log("PASS malformed payment date does not release $80 bill in both layouts",width);
}
// Distinct installment series sharing a label must both appear once
// their future contractual month begins, even when December was pooled.
for(const width of [320,390,430]) for(const paid of [false,"fijo","variable","ahorro"]){
 const model=seedToModel(initialData(new Date(2026,11,16)));
 model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.monthChoice="Dic 2026";model.settings.paycheck={net:0,hourlyNet:0,essentials:0,weekly:0,floor:0};
 model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:1000,sortOrder:1}];
 model.budgetLines=[
  {id:1,group:"fijo",name:"Internet QA",monthlyAmount:100.01,dueDay:18,week:null,sortOrder:1,plan:{repeat:true,parts:[{date:"2027-01-05",amount:70.01},{date:"2027-01-18",amount:30}]}},
  {id:2,group:"fijo",name:"Internet QA",monthlyAmount:100.02,dueDay:18,week:null,sortOrder:2,plan:{repeat:true,parts:[{date:"2027-01-18",amount:100.02}]}}
 ];model.debts=[];model.txns=paid?[{id:1,monthId:1,week:3,date:"2026-12-15",section:paid,name:"Internet QA",amount:200.03,accountId:1,sortOrder:1}]:[];
 const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
 await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,model});
 await p.goto(base+"/plan/cheque");await p.locator(".s-cheque-hero .s-hero-number").waitFor();assert.equal(await p.locator(".s-cheque-hero .s-hero-number").innerText(),"$799.97");
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await p.getByRole("button",{name:/^90 días/}).click();
 let row=p.locator(".s-cheque-events li").filter({hasText:"18/01/2027"});
 assert.match(await row.innerText(),/\$30\.00[\s\S]*\$100\.02|\$100\.02[\s\S]*\$30\.00/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await p.goto(base+"/cheque");await p.locator(".pay-hero").waitFor();assert.equal(await p.locator(".pay-hero").innerText(),"$799.97");
 await p.getByRole("button",{name:/^90 días/}).click();
 row=p.locator(".pay-events article").filter({hasText:"18/01/2027"});
 assert.match(await row.innerText(),/\$30\.00[\s\S]*\$100\.02|\$100\.02[\s\S]*\$30\.00/);
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 await cx.close();console.log("PASS two distinct future installment series in both layouts",width,paid?("pooled current payment "+paid):"unpaid");
}
// A cent below the protected floor before payday's deposit; the closing
// balance has recovered, but both layouts still explain the first crossing.
for(const width of [320,390,430]){
 const model=seedToModel(initialData(new Date(2026,11,16)));
 model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.monthChoice="Dic 2026";model.settings.paycheck={net:500,hourlyNet:0,essentials:0,weekly:0,floor:100};
 model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:100.01,sortOrder:1}];
 model.budgetLines=[];model.debts=[];model.txns=[{id:1,monthId:1,week:3,date:"2026-12-18",section:"variable",name:"Pago QA",amount:0.02,accountId:1,sortOrder:1,time:null,mood:null,transferGroupId:null,transferLeg:null}];
 const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
 await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,model});
 for(const route of ["/plan/cheque","/cheque"]){
   await p.goto(base+route);const detail=p.locator("[data-paycheck-first-gap]");await detail.waitFor();
   await p.getByRole("button",{name:/^7 días/}).click();
   const label=await detail.innerText();
   assert.match(label,/Primer cruce · 18\/12\/2026: faltan \$0\.01/);
   assert.match(label,/antes de cualquier entrada: \$100\.01 → \$99\.99/);
   assert.match(label,/Pago QA \(\$0\.02\)/);
   assert.match(label,/saldo combinado, no por cuenta/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   assert.deepEqual(saved.txns,model.txns);assert.deepEqual(saved.accounts,model.accounts);
 }
 await cx.close();console.log("PASS first floor breach trace before same-day deposit",width);
}
// A same-creation identity is uncertain even when cash cents add up and
// the paycheck engine has no unrelated warning. All decision views agree.
for(const width of [320,390,430]){
 const op="000000000000000000000000000000a1",model=seedToModel(initialData(new Date(2026,11,16)));
 model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];model.settings.monthChoice="Dic 2026";
 model.settings.paycheck={net:500,hourlyNet:0,essentials:0,weekly:0,floor:0};
 model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:100,sortOrder:1}];model.budgetLines=[];model.debts=[];
 model.txns=[1,2].map(id=>({id,creationId:op,monthId:1,week:2,date:"2026-12-15",section:"variable",name:"Cargo QA",amount:.01,accountId:1,sortOrder:id,time:null,mood:null,transferGroupId:null,transferLeg:null}));
 const cx=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.clock.install({time:new Date("2026-12-16T12:00:00-05:00")});
  await p.addInitScript(({key,model})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{key,model});
  let before;
  for(const route of ["/plan/cheque","/cheque"]){
   await p.goto(base+route);const hero=p.locator(route==="/cheque"?".pay-hero":".s-cheque-hero .s-hero-number");await hero.waitFor();before??=await p.evaluate(k=>localStorage.getItem(k),key);
   assert.equal(await hero.innerText(),"$99.98");
   const notice=p.locator("[data-paycheck-cash-provisional]");await notice.waitFor({timeout:3500});assert.match(await notice.innerText(),/identidad/i);
   const purchase=p.locator("details.pay-box").filter({has:p.getByText("Simular una compra · 365 días",{exact:true})});
   await purchase.locator("summary").click();assert.match(await purchase.innerText(),/Simulación provisional/);
   await purchase.getByLabel("Precio USD").fill("1");
   assert.match(await purchase.getByRole("status").innerText(),/fecha viable en este escenario provisional/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  }
  await p.goto(base+"/hoy");const peek=p.locator(".s-v3-paycheck");await peek.waitFor();
  assert.match(await peek.innerText(),/Margen provisional/);assert.match(await peek.innerText(),/99\.98/);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
  console.log("PASS paycheck same registered cents but decision provisional",width);
 }finally{await cx.close();}
}
}finally{await browser.close();}

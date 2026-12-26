import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
try{
for(const [full,daily,width] of [["actual","actual",1440],["patrimonial","v3",390]]){
 const model=seedToModel(initialData(new Date(2026,11,16)));model.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 model.settings.paycheck={net:500,hourlyNet:0,essentials:50,weekly:100,floor:100};model.settings.monthChoice="Dic 2026";
 model.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:1000,sortOrder:1}];
 model.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:300,dueDay:18,week:null,sortOrder:1}];
 model.txns=[{time:null,mood:null,transferGroupId:null,transferLeg:null,id:1,monthId:1,week:3,section:"fijo",name:"Renta QA",date:"2026-12-18",amount:300,accountId:1,sortOrder:1},{time:null,mood:null,transferGroupId:null,transferLeg:null,id:2,monthId:1,week:3,section:"variable",name:"Gas QA",date:"2026-12-17",amount:25,accountId:1,sortOrder:2}];
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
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
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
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
}finally{await browser.close();}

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
 await cx.close();console.log("PASS paycheck future outflows and rapid shared scenario handoff",full,daily,width);
}
}finally{await browser.close();}

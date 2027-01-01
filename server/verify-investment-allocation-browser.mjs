/** Capital account table uses the exact portfolio total and explicit unassigned rows. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {waitForHouseholdOpen,waitForPageState} from "./browserWait.mjs";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00");
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,full,zoom,scenario] of [[320,"actual",200,"mixed"],[390,"patrimonial",100,"mixed"],[430,"actual",100,"mixed"],[1280,"patrimonial",100,"mixed"],[390,"actual",100,"unassigned"],[320,"actual",200,"unknown"]]){
  const m=seedToModel(initialData(today));
  const position=(id,name,currentValue,investmentAccountId)=>({id,name,assetClass:"otro",currentValue,costBasis:null,investmentAccountId,sortOrder:id});
  m.investmentAccounts=scenario==="unassigned"?[]:[{id:1,name:"Banco A QA",sortOrder:1},{id:2,name:"Banco B QA",sortOrder:2}];
  m.investments=scenario==="mixed"?[position(1,"A1 QA",300.01,1),position(2,"A2 QA",50.02,1),position(3,"Cero QA",0,2),position(4,"Sin cuenta QA",150.44,null),position(5,"Vínculo ausente QA",25.55,999),position(6,"Valor pendiente QA",null,null)]:scenario==="unassigned"?[position(1,"Sin cuenta QA",22.22,null),position(2,"Valor pendiente QA",null,null)]:[position(1,"Valor desconocido QA",null,1),position(2,"Sin cuenta QA",null,null)];
  const cx=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
   await p.addInitScript(({m,key,full,zoom})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=zoom+"%";});},{m,key,full,zoom});
   await p.goto(root+"#/equity");await waitForHouseholdOpen(p,key);
   const panel=p.locator('.equity-tower [data-panel="accounts"]'),table=panel.locator("table");await table.waitFor();
   const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const amount=row=>width<760?row.locator('.investment-account-value').first():row.locator('td[data-label="Valor"]');
   const orphan=table.locator("tbody tr").filter({hasText:"Sin cuenta"}).filter({hasNotText:"Total"}).first();
   if(scenario==="mixed"){
    const total=table.locator(".table-total");
    assert.match(await amount(total).innerText(),/\$526\.02/,"total account table includes unassigned positions");
    assert.match(await amount(orphan).innerText(),/\$175\.99/);assert.match(await orphan.innerText(),/1 vínculo/);
    assert.match(await (width<760?orphan.locator(".investment-account-title"):orphan.locator('td[data-label="Posiciones"]')).innerText(),/3/);
    if(width<760){
     const opener=table.getByRole("button",{name:"Cuenta de inversión Banco A QA",exact:true});
     const field=table.getByLabel("Nombre de Banco A QA",{exact:true});
     assert.equal(await opener.getAttribute("aria-expanded"),"false");
     assert.equal(await field.isVisible(),false,"repetitive edit cells are folded on mobile");
     assert.ok((await opener.boundingBox()).height>=48);
     await opener.focus();await opener.press("Enter");await field.waitFor();
     assert.equal(await opener.getAttribute("aria-expanded"),"true");
     if(width===390){
      // A failed inline edit must stay visible and recoverable, not vanish
      // after a tap on the disclosure while the save is still pending.
      await field.fill("");await opener.click();
      await table.getByText(/No guardado/).first().waitFor();
      assert.equal(await opener.getAttribute("aria-expanded"),"true");
      assert.equal(await field.inputValue(),"");
      await field.press("Escape");
      assert.equal(await field.inputValue(),"Banco A QA");
      assert.deepEqual((await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)).investmentAccounts,before.investmentAccounts);
     }
     await opener.click();assert.equal(await opener.getAttribute("aria-expanded"),"false");
     assert.equal(await field.isVisible(),false);
    }

    const metric=p.locator(".equity-tower .ops-cell").filter({has:p.locator(".ops-label",{hasText:"Inversiones"})});
    assert.equal(await metric.locator(".ops-value").innerText(),"$526.02");
    if(width===390){
     if(process.env.CAPITAL_SCREENSHOT)await panel.screenshot({path:process.env.CAPITAL_SCREENSHOT});
     const link=orphan.getByRole("link",{name:/Asignar posiciones/});await link.click();await p.waitForURL(/#posiciones$/);
     const select=p.getByLabel("Cuenta de Vínculo ausente QA",{exact:true});await select.waitFor();
     assert.match(await select.locator('option[value="999"]').innerText(),/Cuenta no disponible/);
     await select.selectOption("1");
     await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).investments.find(row=>row.id===5).investmentAccountId===1,key);
     assert.match(await amount(orphan).innerText(),/\$150\.44/);
     assert.match(await amount(total).innerText(),/\$526\.02/);
     const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
     assert.deepEqual(after.investments.map(r=>[r.id,r.currentValue,r.costBasis]),before.investments.map(r=>[r.id,r.currentValue,r.costBasis]));
     assert.deepEqual(after.txns,before.txns);
    }
   }else if(scenario==="unassigned")assert.match(await amount(orphan).innerText(),/\$22\.22/);
   else{
    assert.match(await amount(orphan).innerText(),/—[\s\S]*por confirmar/i);
    assert.match(await table.getByRole("button",{name:"Cuenta de inversión Banco A QA",exact:true}).locator(".investment-account-value").innerText(),/—[\s\S]*por confirmar/i);
   }
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   assert.deepEqual(errors,[]);
   console.log("PASS capital allocation",width,full,zoom,scenario);
  }finally{await cx.close();}
 }
}finally{await b.close();}

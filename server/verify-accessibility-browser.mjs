/** Local AX-tree / keyboard semantics audit, not a WCAG certification.
 * Checks the real Chromium accessibility tree and visible DOM references. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/",base=root+"#";
const today=new Date(2026,11,16),m=seedToModel(initialData(today)),month=m.months[0];
m.settings.paycheck={net:550,essentials:75,hourlyNet:0,weekly:150,floor:100};
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:200,sortOrder:2}];
m.debts=[{id:1,name:"Acreedor QA",currentBalance:500,minPayment:50,apr:.15,dueDay:18,sortOrder:1}];
m.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:300,dueDay:18,sortOrder:1}];
m.txns=[{id:1,monthId:month.id,week:3,section:"variable",name:"Gasto QA",date:"2026-12-16",amount:15,accountId:1,sortOrder:1}];
m.plans=[{id:1,name:"Gasto previsto QA",section:"variable",amount:40,dueDate:"2026-12-19",accountId:1,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const findings=[];
const roles=new Set(["button","link","textbox","checkbox","combobox","radio","spinbutton","switch","slider","searchbox","menuitem"]);
try{
{
 const cx=await browser.newContext({serviceWorkers:"block"});
 const p=await cx.newPage();await p.setContent('<input><input type="checkbox"><select><option>Test</option></select><input type="radio"><input type="number">');
 const cdp=await cx.newCDPSession(p);await cdp.send("Accessibility.enable");
 const {nodes}=await cdp.send("Accessibility.getFullAXTree");
 const found=new Set(nodes.filter(n=>!n.ignored&&roles.has(n.role?.value)&&n.properties?.some(x=>x.name==="focusable"&&x.value?.value===true)&&!String(n.name?.value||"").trim()).map(n=>n.role.value));
 for(const role of ["textbox","checkbox","combobox","radio","spinbutton"])assert.ok(found.has(role),"Missing unnamed "+role+" detector");
 await cx.close();
}
for(const [full,daily] of [["actual","actual"],["patrimonial","v3"]])for(const width of [390,1440]){
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
 const cdp=await cx.newCDPSession(p);await cdp.send("Accessibility.enable");
 await p.addInitScript(({key,m,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,m,full,daily});
 for(const route of ["/panorama","/cheque","/deudas","/mes","/detalle","/mapa-financiero","/balance","/ajustes","/ayuda","/hoy","/plan/cheque","/plan/mes","/metas","/patrimonio","/herramientas/ajustes"]){
  await p.goto(base+route);await p.locator("h1").first().waitFor();
  const {nodes}=await cdp.send("Accessibility.getFullAXTree");
  const unnamed=nodes.filter(n=>!n.ignored&&roles.has(n.role?.value)&&n.properties?.some(x=>x.name==="focusable"&&x.value?.value===true)&&!String(n.name?.value||"").trim());
  for(const n of unnamed)findings.push({full,daily,width,route,issue:"unnamed focusable AX control",role:n.role?.value,el:n.backendDOMNodeId??n.nodeId});
  const dom=await p.evaluate(()=>{
   const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=="hidden";
   const refs=[],hidden=[],tiny=[],inertFocus=[];
   let elIndex=0;for(const e of document.querySelectorAll("[aria-labelledby],[aria-describedby],[aria-controls],[aria-activedescendant]")){const el=elIndex++;
    if(!visible(e))continue;
    for(const attr of ["aria-labelledby","aria-describedby","aria-controls","aria-activedescendant"]){
     if(!e.hasAttribute(attr))continue;
     if(attr==="aria-controls"&&e.getAttribute("aria-expanded")==="false")continue;
     for(const id of e.getAttribute(attr).trim().split(/\s+/).filter(Boolean))if(!document.getElementById(id))refs.push({attr,id,el,label:e.getAttribute("aria-label")||e.textContent.trim().slice(0,50)});
    }
   }
   elIndex=0;for(const e of document.querySelectorAll("button,a[href],input:not([type=hidden]),select,textarea,[tabindex]")){const el=elIndex++;
    if(!visible(e)||e.disabled||e.tabIndex<0)continue;
    if(e.closest('[aria-hidden="true"]')){
      // A DOM tabIndex is still 0 under inert, but the element is not
      // actually focusable. Verify that rather than misreporting it.
      if(e.closest("[inert]")){
        e.focus({preventScroll:true});
        if(document.activeElement===e)inertFocus.push({tag:e.tagName,el,label:e.getAttribute("aria-label")||e.textContent.trim().slice(0,50)});
        continue;
      }
      hidden.push({tag:e.tagName,el,label:e.getAttribute("aria-label")||e.textContent.trim().slice(0,50)});
    }
    if(innerWidth<500&&e.matches("button,a[href]")){
      const r=e.getBoundingClientRect();
      if((r.width<24||r.height<24)&&!e.matches("p a, li a"))tiny.push({el,label:e.getAttribute("aria-label")||e.textContent.trim().slice(0,50),w:Math.round(r.width),h:Math.round(r.height)});
    }
   }
   return {refs,hidden:[...hidden,...inertFocus],tiny};
  });
  for(const ref of dom.refs)findings.push({full,daily,width,route,issue:"missing aria reference",...ref});
  for(const hidden of dom.hidden)findings.push({full,daily,width,route,issue:"focusable inside aria-hidden",...hidden});
  for(const tiny of dom.tiny)findings.push({full,daily,width,route,issue:"small target observation",...tiny});
  const counts={unnamed:unnamed.length,refs:dom.refs.length,hidden:dom.hidden.length,tiny:dom.tiny.length};
  console.log(JSON.stringify({full,daily,width,route,...counts}));
 }
 assert.deepEqual(errors,[]);await cx.close();
}
const unique=new Map();for(const f of findings){const signature=JSON.stringify([f.full,f.daily,f.width,f.route,f.issue,f.label??f.role,f.attr,f.id,f.el]);if(!unique.has(signature))unique.set(signature,f);}
const result=[...unique.values()];
console.log("FINDINGS",JSON.stringify(result));
console.log("SUMMARY",JSON.stringify({routes:60,strict:result.filter(f=>f.issue!=="small target observation").length,smallTargetObservations:result.filter(f=>f.issue==="small target observation").length}));
if(result.some(f=>f.issue!=="small target observation"))process.exitCode=1;
}finally{await browser.close();}

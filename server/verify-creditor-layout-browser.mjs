import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import assert from "node:assert/strict";

const today=new Date(2026,11,24,12),raw=initialData(today),key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/";
const m=seedToModel(raw);m.settings.householdName="Auditoría · datos sintéticos";m.accounts=[{id:1,name:"Cuenta de ejemplo",kind:"banco",openingBalance:125,sortOrder:1},{id:2,name:"Tarjeta ejemplo",kind:"tarjeta",openingBalance:0,sortOrder:2}];
m.debts=[{id:1,name:"Préstamo de ejemplo con nombre bastante largo y referencia de acreedor internacional",currentBalance:12345678.90,minPayment:1234567.89,apr:.16,dueDay:16,sortOrder:1},{id:2,name:"Tarjeta ficticia",currentBalance:2500,minPayment:100,apr:.24,dueDay:26,sortOrder:2}];
m.budgetLines=[{id:1,group:"fijo",name:"Servicio de Internet con descripción muy larga para pruebas de responsive",monthlyAmount:987654.32,dueDay:18,sortOrder:1},{id:2,group:"variable",name:"Supermercado con descripción larga",monthlyAmount:200,week:1,sortOrder:2}];
m.txns=[{id:1,monthId:m.months[0].id,week:3,section:"variable",name:"Supermercado con descripción larga",date:"2026-12-24",amount:19.25,accountId:1,sortOrder:1},{id:2,monthId:m.months[0].id,week:3,section:"variable",name:"Movimiento sin cuenta (QA)",date:"2026-12-23",amount:30,accountId:null,sortOrder:2}];
m.plans=[];
m.budgetLines.push({id:3,group:"fijo",name:"Seguro pagado",monthlyAmount:25,dueDay:15,sortOrder:3});
m.txns.push({id:3,monthId:m.months.find(x=>x.year===2026&&x.month===12)?.id||m.months[0].id,week:3,section:"fijo",name:"Seguro pagado",date:"2026-12-15",amount:25,accountId:1,sortOrder:3});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});const results=[];
try{for(const [width,height] of [[320,568],[390,844],[430,932],[1280,900]])for(const glass of [false,true]){
const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(today);await p.addInitScript(({m,key,glass})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));localStorage.setItem("panel-financiero-simple-density","original");localStorage.setItem("panel-financiero-vidrio",glass?"on":"off");}},{m,key,glass});
const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#/plan/pagos-fijos");const rows=p.locator(".s-pf-list > li");await rows.first().waitFor();await p.evaluate(()=>document.fonts.ready);
const info=await rows.evaluateAll(nodes=>{const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),overflow:e.scrollWidth-e.clientWidth,text:e.textContent.trim()}};return nodes.map(row=>({row:rect(row),date:rect(row.querySelector(".s-date-chip")),name:rect(row.querySelector(".s-list-main strong")),detail:rect(row.querySelector(".s-list-main small")),status:rect(row.querySelector(".s-pill")),amount:rect(row.querySelector(".s-amount-out")),action:rect(row.querySelector("button"))}));});
const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
const totals=await p.locator(".s-pagos-fijos > .s-stats strong").evaluateAll(nodes=>nodes.map(e=>({text:e.textContent,font:getComputedStyle(e).fontSize,height:Math.round(e.getBoundingClientRect().height),lineHeight:parseFloat(getComputedStyle(e).lineHeight),overflow:e.scrollWidth-e.clientWidth})));
results.push({width,glass,overflow,errors,info,totals});if(!glass && (width===320||width===390||width===430||width===1280)){await p.goto(root+"#/plan/pasivos");const credit=p.locator(".credit-toggle").first();await credit.waitFor();await p.evaluate(()=>document.fonts.ready);await credit.scrollIntoViewIfNeeded();const detail=await credit.evaluate(e=>[...e.children].map(n=>({text:n.textContent,width:Math.round(n.getBoundingClientRect().width),height:Math.round(n.getBoundingClientRect().height),overflow:n.scrollWidth-n.clientWidth})));console.log("Pasivos",width,JSON.stringify(detail));
const bounds=await credit.boundingBox();assert.ok(bounds.height>=44 && bounds.width>=44);const expandedBefore=await credit.getAttribute("aria-expanded");assert.equal(expandedBefore,"false");await credit.click();assert.equal(await credit.getAttribute("aria-expanded"),"true");await credit.click();assert.equal(await credit.getAttribute("aria-expanded"),"false");}
await cx.close();
}}finally{await b.close();}

assert.equal(results.length,8);
for(const current of results){
 assert.equal(current.overflow,0);assert.deepEqual(current.errors,[]);
 assert.ok(current.info.some(row=>row.amount?.text.includes("1,234,567.89")));
 for(const row of current.info){
  for(const field of ["date","name","detail","status","amount","action"])if(row[field])assert.ok(row[field].overflow<=1,field+" overflow");
  if(row.action){assert.ok(row.action.w>=44);assert.ok(row.action.h>=44);}
  if(current.width<600){assert.equal(row.name.w,row.row.w);assert.ok(row.amount.h<=25);}
 }
 assert.ok(current.totals.every(total=>total.height<=Math.ceil(total.lineHeight)+1&&total.overflow===0));
}
console.log("PASS 8/8 creditor layout: no overflow, intact amounts, full-width name, 44px controls");

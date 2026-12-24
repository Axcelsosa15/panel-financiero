/** Próximos: the user-visible window must not suppress fixed-horizon warnings. */
import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const today=new Date(2026,11,24);
const fixture=seedToModel(initialData(today));
fixture.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
const bill=(id,name,amount,dueDay)=>({id,name,group:"fijo",monthlyAmount:amount,dueDay,sortOrder:id});
fixture.budgetLines=[
 bill(1,"Hoy QA",50.01,24),
 bill(2,"Renta QA",500.02,29),
 bill(3,"Semana 2 QA",70.03,5),
 bill(4,"Después 15 QA",90.04,15),
 bill(5,"Pagado QA",20.05,25),
];
fixture.txns=[
 {id:1,monthId:1,name:"Hoy QA",section:"fijo",amount:10.01,date:"2026-12-24",accountId:1,sortOrder:1},
 {id:2,monthId:1,name:"Pagado QA",section:"fijo",amount:20.05,date:"2026-12-24",accountId:1,sortOrder:2}
];
const fixed=[];
for(const [windowDays,expectedRows,expectedSumAll] of [
 [1,["Hoy QA","Pagado QA"],40],
 [3,["Hoy QA","Pagado QA"],40],
 [7,["Hoy QA","Pagado QA","Renta QA"],540.02],
 [30,["Hoy QA","Pagado QA","Renta QA","Semana 2 QA","Después 15 QA"],700.09],
 [90,["Hoy QA","Pagado QA","Renta QA","Semana 2 QA","Después 15 QA"],700.09],
]) {
 const m=structuredClone(fixture);m.settings.windowDays=windowDays;
 const computed=compute(m,today);
 const {upcoming:u}=computed;
 assert.equal(u.windowDays,windowDays);
 assert.deepEqual(u.rows.map(r=>r.name),expectedRows);
 assert.equal(u.sumAll,expectedSumAll,"Visible total stays scoped to the list");
 assert.equal(u.sum7,540.02,"Fixed 7-day total includes partial and unpaid scheduled amounts");
 assert.equal(u.count7,2,"A paid row never counts toward pending alerts");
 assert.equal(u.sum15,610.05);
 assert.equal(u.count15,3);
 fixed.push(u.horizonRows);
 const alert7=computed.alerts.find(a=>a.title.includes("7 días"));
 assert.match(alert7.detail,/Hoy QA/);
 assert.equal(alert7.count,2);
}
for(const h of fixed)assert.deepEqual(h,fixed[0],"Fixed detailed rows are window independent");
assert.ok(fixed[0].every(r=>r.days<=15));
assert.deepEqual(fixed[0].map(r=>r.name),["Hoy QA","Pagado QA","Renta QA","Semana 2 QA"]);
console.log("PASS upcoming fixed horizons independent of list window (1/3/7/30/90 days), paid and partially paid amounts conserved");

const noVisible=structuredClone(fixture);
noVisible.settings.windowDays=1;
noVisible.budgetLines=[bill(6,"Importe desconocido QA",null,29)];
noVisible.txns=[];
const unknown=compute(noVisible,today);
assert.equal(unknown.upcoming.rows.length,0);
assert.equal(unknown.upcoming.count7,1);
assert.match(unknown.alerts.find(a=>a.title.includes("7 días")).detail,/Importes por confirmar.*Importe desconocido QA/);
console.log("PASS unknown scheduled amount disclosed even if hidden by the list window");

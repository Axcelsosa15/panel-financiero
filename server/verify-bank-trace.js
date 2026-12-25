import assert from "node:assert/strict";
import {buildBankFlow} from "../src/bankFlow.js";
import {createBankFlowTrace,movementHref} from "../src/bankFlowTrace.js";
import {compute} from "./finance.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";

const date=new Date(2026,11,24,12),model=seedToModel(initialData(date)),month=model.months[0];
model.accounts=[{id:1,name:"A",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"B",kind:"tarjeta",openingBalance:20,sortOrder:2},{id:3,name:"C",kind:"efectivo",openingBalance:null,sortOrder:3}];
const directory={version:1,institutions:[{id:"i",name:"Banco"}],assignments:[{accountId:1,institutionId:"i"},{accountId:2,institutionId:"i"}],cards:[]};
const row=(id,accountId,section,amount,day,extra={})=>({id,accountId,section,amount,date:day==null?null:"2026-12-"+day,monthId:month.id,week:3,name:"QA "+id,sortOrder:id,...extra});
model.txns=[row(1,1,"ingreso",.03,22),row(2,1,"variable",.01,22),row(3,1,"transferencia",.02,22,{transferGroupId:1,transferLeg:"out"}),row(4,2,"transferencia",.02,22,{transferGroupId:1,transferLeg:"in"}),row(5,1,"transferencia",.04,22,{transferGroupId:2,transferLeg:"out"}),row(6,3,"transferencia",.04,22,{transferGroupId:2,transferLeg:"in"}),row(7,1,"variable",.05,26),row(8,null,"variable",.06,22),row(9,1,"variable",.07,10),row(10,1,"variable",.08,null),row(11,1,"transferencia",.09,22,{transferGroupId:9,transferLeg:"out"}),row(12,999,"ingreso",.10,26)];
const state=compute(model,date),before=JSON.stringify(state),result=buildBankFlow(state,directory,{from:"2026-12-20",to:"2026-12-31"}),trace=createBankFlowTrace(result);
assert.equal(JSON.stringify(state),before);
const dirs={"in":"inCents","out":"outCents","transfer-in":"transferInCents","transfer-out":"transferOutCents"};
const sum=(rows,field)=>rows.reduce((n,r)=>n+r[field],0);
for(const [scope,flow] of [[{},result.totals],[{accountIds:[1]},result.accounts[0]],[{accountIds:[1,2]},result.institutions[0]],[{accountIds:[3]},result.unassignedInstitution],[{unattributed:true},result.unattributed]]) {
  for(const period of ["actual","future"]) {
    const totals=period==="actual"?flow:flow.future;
    for(const [direction,field] of Object.entries(dirs))assert.equal(sum(trace.scope({...scope,period,direction}),"amountCents"),totals[field]);
    const all=trace.scope({...scope,period}),net=all.reduce((n,r)=>n+(r.direction==="internal-transfer"?0:r.amountCents*(r.direction==="in"||r.direction==="transfer-in"?1:-1)),0);
    assert.equal(net,totals.netCents);
    assert.equal(all.length,totals.count);
  }
}
assert.equal(trace.scope({accountIds:[1,2]}).filter(r=>r.direction==="internal-transfer").length,1);
assert.equal(trace.scope({accountIds:[1],direction:"transfer-out"}).find(r=>r.groupId===2).to.institution,"Sin institución");
assert.equal(trace.scope({unattributed:true,period:"future"})[0].accountName,"Cuenta no disponible");
for(const period of ["actual","future"])for(const mode of ["institution","account"]){
 const rows=period==="actual"?(mode==="institution"?result.institutionEdges:result.edges):(mode==="institution"?result.futureInstitutionEdges:result.futureEdges);
 for(const edge of rows){const detail=trace.edge(edge,mode,period);assert.equal(detail.length,edge.count);assert.equal(sum(detail,"amountCents"),edge.cents);assert.ok(detail.every(r=>r.records.length===2&&r.records.every(t=>movementHref(t))));}
}
for(const account of result.accounts){
 assert.equal(sum(account.balanceTransactions,"deltaCents"),account.reconciliation.todayDeltaCents);
 assert.equal(sum(account.futureBalanceTransactions,"deltaCents"),account.reconciliation.recordedFutureDeltaCents);
}
assert.ok(result.accounts[0].balanceTransactions.some(t=>t.id===9));
assert.ok(result.accounts[0].balanceTransactions.some(t=>t.id===10&&!t.dateKnown));
assert.ok(result.accounts[0].balanceTransactions.some(t=>t.id===11&&!t.verifiedTransfer));
assert.equal(movementHref({id:1,monthId:month.id}),`#/mes/${month.id}#mov-1`);
assert.equal(movementHref({id:1,monthId:null}),null);
assert.equal(movementHref({id:1,monthId:month.id,monthLinkAvailable:false}),null);
console.log("PASS bank trace: all scoped directions and net/count exactly tie; group dedup, verified edge cents, missing institution, balance evidence and no model writes");

import assert from "node:assert/strict";
import { buildBankFlow } from "../src/bankFlow.js";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { pairKey } from "./reconciliationReviews.js";

const date=new Date(2026,11,24,12),model=seedToModel(initialData(date)),month=model.months[0];
model.accounts=[
  {id:1,name:"Banco A · cuenta",kind:"banco",openingBalance:12345.67,sortOrder:1},
  {id:2,name:"Banco A · tarjeta",kind:"tarjeta",openingBalance:99.95,sortOrder:2},
  {id:3,name:"Banco B · cuenta",kind:"banco",openingBalance:-12.03,sortOrder:3},
  {id:4,name:"Efectivo QA",kind:"efectivo",openingBalance:0,sortOrder:4},
  {id:5,name:"Otro QA",kind:"otro",openingBalance:null,sortOrder:5},
];
const directory={version:1,institutions:[{id:"a",name:"Banco A"},{id:"b",name:"Banco B"}],
  assignments:[{accountId:"1",institutionId:"a"},{accountId:2,institutionId:"a"},{accountId:3,institutionId:"b"}],
  cards:[{id:"credit-a",name:"Crédito QA",accountId:2},{id:"credit-b",name:"Tarjeta adicional QA",accountId:2}]};
let next=1;
const txn=(accountId,section,amount,date,overrides={})=>{
  const id=next++;return {id,monthId:month.id,week:3,section,name:"QA "+id,amount,date,accountId,transferGroupId:null,transferLeg:null,sortOrder:id,...overrides};
};
const day=n=>"2026-12-"+String(n).padStart(2,"0");
const transfers=[];
function transfer(from,to,amount,date,groupId){
  const out=txn(from,"transferencia",amount,date,{transferGroupId:groupId,transferLeg:"out"});
  const inn=txn(to,"transferencia",amount,date,{transferGroupId:groupId,transferLeg:"in"});
  transfers.push([out,inn]);return [out,inn];
}
const ordinary=[];
for(let i=0;i<2048;i++){
  // Deterministic cent-sized records, alternating sections, accounts and dates.
  const accountId=[1,2,3,4][i%4],section=["ingreso","fijo","variable","ahorro","deuda"][i%5];
  const pennies=(i%31)-3;ordinary.push(txn(accountId,section,pennies/100,day(i%27+1)));
}
for(let i=0;i<256;i++){
  const a=i%4+1,b=(i+1)%4+1;
  transfer(a,b,(i%79+1)/100,day(i%27+1),10000+i);
}
ordinary.push(txn(1,"ingreso",100000000,day(23)),txn(1,"variable",0,day(23)),txn(2,"variable",-0.17,day(23)),
  txn(2,"ingreso",0.19,day(23)),txn(1,"variable",0.33,null),txn(3,"fijo",0.88,day(29)),
  txn(null,"variable",0.29,day(23)),txn(999,"ingreso",0.81,day(23)),txn(1,"variable",null,day(23)));
const keep=txn(1,"variable",0.55,day(23),{name:"Exclusión QA"});
const excluded=txn(1,"variable",0.55,day(23),{name:"Exclusión QA"});
const distinct1=txn(1,"variable",0.22,day(23),{name:"Distintos QA"});
const distinct2=txn(1,"variable",0.22,day(23),{name:"Distintos QA"});
const same1=txn(1,"variable",0.16,day(23),{name:"Candidato QA"});
const same2=txn(1,"variable",0.16,day(23),{name:"Candidato QA"});
// Importe que no repite ningún movimiento de relleno (-3 a 27 centavos): desde
// PF-AUDIT-085 un cargo del banco y un anotado a mano del mismo importe a pocos
// días son posible duplicado, y aquí solo se prueban dos filas del banco.
const bank1=txn(3,"variable",0.98,day(23),{name:"Banco QA",bank:{ref:"b1:a:1",text:"x"}});
const bank2=txn(3,"variable",0.98,day(23),{name:"Banco QA",bank:{ref:"b1:b:1",text:"x"}});
const evt=(id,action,a,b,more={})=>["00000000-0000-4000-8000-"+String(id).padStart(12,"0"),{action,ids:[a.id,b.id],key:pairKey(a,b),at:"2026-12-24T12:00:00Z",...more}];
model.settings.reconciliationReviews=Object.fromEntries([evt(1,"exclude",keep,excluded,{keepId:keep.id,excludeId:excluded.id,reason:"QA"}),evt(2,"distinct",distinct1,distinct2)]);
ordinary.push(keep,excluded,distinct1,distinct2,same1,same2,bank1,bank2);
const incomplete=txn(1,"transferencia",0.77,day(23),{transferGroupId:99999,transferLeg:"out"});
const mismatch=transfer(1,3,0.19,day(23),99998);mismatch[1].amount=0.18;
const future=transfer(2,1,0.21,day(29),99997);
model.txns=[...ordinary,...transfers.flat(),incomplete];
model.plans=[{id:1,name:"No proyectar QA",amount:123.45,section:"variable",dueDate:day(23),accountId:1,sortOrder:1},
  {id:2,name:"Ya confirmado QA",amount:0.55,section:"variable",dueDate:day(23),accountId:1,paidTxnId:keep.id,paidDate:day(23),sortOrder:2}];
const state=compute(model,date),before=JSON.stringify(state),dirBefore=JSON.stringify(directory);
const range={from:day(10),to:day(30)};
const result=buildBankFlow(state,directory,range);
assert.equal(JSON.stringify(state),before,"read-only state");assert.equal(JSON.stringify(directory),dirBefore,"read-only directory");
const c=value=>Math.round(value*100);
const actual=t=>t.date&&t.date>=range.from&&t.date<=range.to&&t.date<=state.today;
const booked=t=>t.date&&t.date>=range.from&&t.date<=range.to&&t.date>state.today;
const acc=result.accounts.find(a=>a.id===1),card=result.accounts.find(a=>a.id===2),unknown=result.accounts.find(a=>a.id===5);
assert.equal(acc.balanceTodayCents,c(state.accounts.rows.find(a=>a.id===1).balanceToday));
assert.equal(card.balanceTodayCents,c(state.accounts.rows.find(a=>a.id===2).balanceToday));
assert.equal(unknown.balanceKnown,false);assert.equal(result.incomplete,true);
assert.equal(card.cards.length,2);assert.equal(result.institutions.find(i=>i.id==="a").accountIds.length,2,"cards don't double-count balances");
assert.equal(result.exceptionCounts["excluded-duplicate"],1);
assert.equal(result.exceptionCounts["reviewed-duplicate"],1);
assert.ok(result.exceptions.some(e=>e.type==="possible-duplicate"&&e.txnId===same1.id));
assert.ok(!result.exceptions.some(e=>e.type==="possible-duplicate"&&[bank1.id,bank2.id,distinct1.id,distinct2.id].includes(e.txnId)));
assert.equal(result.exceptionCounts["unassigned-account"],1);
assert.equal(result.exceptionCounts["orphan-account"],1);
assert.equal(result.exceptionCounts["missing-amount"],1);
assert.equal(result.exceptionCounts["missing-date"],1);
assert.equal(result.exceptionCounts["invalid-transfer"],2);
assert.ok(!acc.transactions.some(t=>[excluded.id,incomplete.id,mismatch[0].id].includes(t.id)));
assert.ok(acc.reconciliation.reconciled&&card.reconciliation.reconciled,"accountEffect reconciles the authoritative balance including incomplete legs and no-date");
assert.equal(acc.reconciliation.periodUnclassifiedDeltaCents,-77-19);
assert.equal(acc.reconciliation.undatedDeltaCents,-33);
assert.equal(result.totals.balanceLiquidTodayCents,c(state.accounts.totalLiquidToday));
assert.equal(result.unattributed.inCents,81);assert.equal(result.unattributed.outCents,29);
assert.equal(result.unattributed.count,2);

const effective=ordinary.filter(t=>t!==excluded&&t.amount!=null);
const complete=transfers.filter(pair=>pair[0].transferGroupId!==99998);
function oracleAccount(id,filter){
  let inCents=0,outCents=0,transferInCents=0,transferOutCents=0,deltaCents=0,count=0;
  for(const t of effective)if(t.accountId===id&&filter(t)){
    const amount=c(t.amount);
    if((t.section==="ingreso")===(amount>=0))inCents+=Math.abs(amount);else outCents+=Math.abs(amount);
    // Cuenta 2 es tarjeta: compra sube lo debido; ingreso (reembolso) lo baja (sprint I, AUD-014).
    deltaCents+=id===2?(["fijo","variable"].includes(t.section)?amount:-amount):(t.section==="ingreso"?amount:-amount);count++;
  }
  for(const [out,inn] of complete)if(filter(out)){
    if(out.accountId===id){transferOutCents+=c(out.amount);deltaCents+=(id===2?1:-1)*c(out.amount);count++;}
    if(inn.accountId===id){transferInCents+=c(inn.amount);deltaCents+=(id===2?-1:1)*c(inn.amount);count++;}
  }
  return {inCents,outCents,transferInCents,transferOutCents,deltaCents,count,netCents:inCents-outCents+transferInCents-transferOutCents};
}
for(const account of result.accounts)for(const [filter,view] of [[actual,account],[booked,account.future]]){
  const expected=oracleAccount(account.id,filter);
  for(const [key,val] of Object.entries(expected))assert.equal(view[key],val,"account "+account.id+" "+key);
}
for(const [predicate,view,edges] of [[actual,result.totals,result.edges],[booked,result.totals.future,result.futureEdges]]){
  const transfersTotal=complete.filter(pair=>predicate(pair[0])).reduce((sum,pair)=>sum+c(pair[0].amount),0);
  const transactionCount=effective.filter(t=>[1,2,3,4,5].includes(t.accountId)&&predicate(t)).length+complete.filter(pair=>predicate(pair[0])).length;
  assert.equal(view.transferInCents,transfersTotal);
  assert.equal(view.transferOutCents,transfersTotal);
  assert.equal(edges.reduce((sum,e)=>sum+e.cents,0),transfersTotal);
  assert.equal(view.count,transactionCount,"each transfer group only once in aggregate");
  assert.equal(view.netCents,view.inCents-view.outCents);
}
const inst=result.institutions.find(i=>i.id==="a");
const internal=complete.filter(pair=>actual(pair[0])&&[1,2].includes(pair[0].accountId)&&[1,2].includes(pair[1].accountId)).length;
assert.equal(inst.count,acc.count+card.count-internal,"internal transfers counted once in institution count");
assert.equal(result.institutionEdges.reduce((sum,e)=>sum+e.count,0),complete.filter(pair=>actual(pair[0])&&pair.every(t=>[1,2,3].includes(t.accountId))).length);
assert.ok(result.institutionEdges.some(e=>e.fromInstitutionId==="a"&&e.toInstitutionId==="a"&&e.count===internal));
assert.ok(result.institutionEdges.every(e=>e.fromInstitutionId!=null&&e.toInstitutionId!=null),"no inferred institution edges");
assert.equal(inst.balanceLiquidTodayCents,acc.balanceTodayCents);
assert.equal(inst.liabilityTodayCents,card.balanceTodayCents);
assert.equal(result.allLedgerExternal.inCents,result.totals.inCents+81);
assert.equal(result.allLedgerExternal.outCents,result.totals.outCents+29);
assert.ok(result.futureEdges.some(e=>e.fromAccountId===2&&e.toAccountId===1&&e.count>=1));
assert.throws(()=>buildBankFlow(state,directory,{from:"2026-02-30",to:day(30)}),RangeError);

// Both amounts and endpoints can match while a leg declares an ordinary
// ledger section. A bank edge must not certify that contradictory group.
const mixedBook=structuredClone(state);
const [source,destination]=transfers.find(pair=>actual(pair[0])&&pair[0].accountId===1);
for(const [leg,section] of [[source,"variable"],[destination,"ingreso"]]){
 const mixed=structuredClone(mixedBook);
 mixed.ledger.flatMap(m=>m.transactions).find(t=>t.id===leg.id).section=section;
 const snapshot=JSON.stringify(mixed),checked=buildBankFlow(mixed,directory,range);
 assert.equal(checked.exceptionCounts["invalid-transfer"],result.exceptionCounts["invalid-transfer"]+1);
 const edge=result.edges.find(e=>e.fromAccountId===source.accountId&&e.toAccountId===destination.accountId);
 const changed=checked.edges.find(e=>e.fromAccountId===source.accountId&&e.toAccountId===destination.accountId);
 assert.equal(changed.count,edge.count-1);
 assert.equal(changed.cents,edge.cents-c(source.amount));
 assert.equal(JSON.stringify(mixed),snapshot);
}

// Invalid and conflicting directory inputs fail closed, rather than inferring
// a bank based on the account or card name.
const badDir={...directory,assignments:[...directory.assignments,{accountId:1,institutionId:"b"},{accountId:999,institutionId:"a"}],cards:[...directory.cards,{id:"bad",name:"Orphan QA",accountId:999}]};
const bad=buildBankFlow(state,badDir,range);
assert.equal(bad.accounts.find(a=>a.id===1).institutionId,null);
assert.equal(bad.exceptionCounts["duplicate-assignment"],1);assert.equal(bad.exceptionCounts["orphan-assignment"],1);assert.equal(bad.exceptionCounts["orphan-card"],1);
assert.equal(bad.totals.inCents,result.totals.inCents);

// Corrupt raw computed rows must not silently coerce a value, invent a date,
// duplicate a transaction, or claim a balanced account.
const malformed=structuredClone(state),r=malformed.ledger[0].transactions;
r.push(txn(1,"variable",1.001,day(23)),txn(1,"variable",1.005,day(29)),txn(1,"variable","10",day(23)),txn(1,"variable",10,"not a date"),txn("1","variable",3,day(23)),txn(1,"otro",3,day(23)));
r.push({...r[0]});
const corrupt=buildBankFlow(malformed,directory,range);
assert.equal(corrupt.exceptionCounts["invalid-amount"],3);
assert.equal(corrupt.exceptionCounts["invalid-date"],1);
assert.ok(corrupt.exceptionCounts["orphan-account"]>=2);
assert.equal(corrupt.exceptionCounts["unknown-section"],1);
assert.equal(corrupt.exceptionCounts["duplicate-transaction-id"],2);
assert.equal(corrupt.accounts.find(a=>a.id===1).balanceKnown,false);
assert.equal(corrupt.accounts.find(a=>a.id===1).balanceTodayCents,acc.balanceTodayCents,"legacy invalid amounts do not replace the authoritative recorded balance");
assert.ok(corrupt.exceptions.some(e=>e.type==="invalid-amount"&&e.date===day(29)&&e.amountCents===null));

// A malformed legacy ledger outside safe integer aggregate range does not wrap,
// truncate or return a misleading cent value. Preserve the authoritative row.
const huge=structuredClone(state);
huge.ledger[0].transactions.push(txn(1,"ingreso",50000000000000,day(23)),txn(1,"ingreso",50000000000000,day(23)));
const overflow=buildBankFlow(huge,directory,range);
assert.equal(overflow.accounts.find(a=>a.id===1).inCents,null);
assert.ok(overflow.exceptionCounts.overflow>0);
assert.equal(overflow.incomplete,true);
assert.doesNotThrow(()=>JSON.stringify(result),"read-only view exposes plain cent integers, not BigInt or Map");
console.log("PASS bank flow: "+model.txns.length+" deterministic ledger rows, exact cents, transfer groups, institution/card balances, effective ledger and explicit incomplete evidence.");

// A matching calculated amount is only arithmetic. A malformed date or
// unknown section cannot certify the individual balance merely because its
// recorded effect happened to match. Independent accounts remain known.
{
 const make=()=>({today:day(24),accounts:{rows:[
  {id:1,name:"Banco QA",kind:"banco",openingBalance:100,balanceToday:99.99},
  {id:2,name:"Banco independiente",kind:"banco",openingBalance:20,balanceToday:20}
 ]},ledger:[{month:{id:1,year:2026,month:12},transactions:[{id:101,accountId:1,section:"variable",name:"Gasto QA",amount:0.01,date:null}]}]});
 const s=make(),r=buildBankFlow(s,{},range);
 assert.equal(r.accounts[0].reconciliation.reconciled,true);
 assert.equal(r.accounts[0].balanceKnown,false,"undated ledger effect does not certify today's balance");
 assert.equal(r.accounts[1].balanceKnown,true);
 assert.equal(r.totals.unknownBalanceCount,1);
 assert.equal(r.accounts[0].balanceTodayCents,9999);
 const invalid=make();invalid.ledger[0].transactions[0].date="2026-12-00";
 assert.equal(buildBankFlow(invalid,{},range).accounts[0].balanceKnown,false);
 const other=make();other.ledger[0].transactions[0].section="desconocido";other.ledger[0].transactions[0].date=day(23);other.accounts.rows[0].balanceToday=100;
 const classified=buildBankFlow(other,{},range);
 assert.equal(classified.accounts[0].reconciliation.reconciled,true);
 assert.equal(classified.accounts[0].balanceKnown,false,"unknown section must not be certified as a zero effect");
 assert.equal(classified.accounts[1].balanceKnown,true);
 const repeated=make();repeated.ledger[0].transactions=[];repeated.accounts.rows[0].balanceToday=100;repeated.accounts.rows[1].name="Banco QA";
 assert.ok(buildBankFlow(repeated,{},range).accounts.every(a=>!a.balanceKnown),"repeated account labels require confirmation without deduplicating balances");
}
// A uniquely malformed record ID is not meaningful evidence just because
// no other row shares it. Keep authoritative registered balance provisional.
{
 const s={today:day(24),accounts:{rows:[
  {id:1,name:"Banco sano",kind:"banco",openingBalance:100,balanceToday:99},
  {id:"legacy-account",name:"Identificador de cuenta inválido",kind:"banco",openingBalance:20,balanceToday:20}
 ]},ledger:[{month:{id:1,year:2026,month:12},transactions:[
  {id:"legacy-txn",accountId:1,section:"variable",name:"Gasto QA",amount:1,date:day(24)}
 ]}]};
 const d={institutions:[{id:"a",name:"Banco QA"}],assignments:[{accountId:"legacy-account",institutionId:"a"}],cards:[{id:"alias",accountId:"legacy-account",name:"Alias QA"}]};
 const r=buildBankFlow(s,d,range);
 assert.equal(r.accounts[0].outCents,0,"invalid transaction ID cannot contribute to verified period");
 assert.equal(r.accounts[0].balanceKnown,false);
 assert.ok(r.exceptions.some(e=>e.type==="invalid-transaction-id"));
 const affected=r.accounts[1];
 assert.equal(affected.balanceKnown,false);
 assert.equal(affected.institutionId,null);assert.equal(affected.cards.length,0);
 assert.ok(r.exceptions.some(e=>e.type==="invalid-account-id"));
 assert.equal(affected.balanceTodayCents,2000);
}

// A third legacy alias or contradictory secondary group reference must not
// certify the first apparent pair. Keep all original rows and unrelated cents.
{
 const {transferEvidenceGroups,transferEvidenceLookups,verifiedTransferPair}=await import("../src/transferEvidence.js");
 const {isTransfer}=await import("./ledgerRules.js");
 const {validDate}=await import("../src/financialMap.js");
 const {accountActivityDetails}=await import("../src/accountActivityDetails.js");
 const accounts=[1,2,3].map(id=>({id,name:"Banco "+id,kind:"banco",openingBalance:100,balanceToday:100}));
 const leg=(id,g,side,accountId,amount=7.25,extra={})=>({id,transferGroupId:g,transferLeg:side,section:"transferencia",amount,accountId,date:day(24),...extra});
 const pair=[leg(101,1,"out",1),leg(102,1,"in",2)];
 const independent=[leg(201,3,"out",2,0.01),leg(202,3,"in",3,0.01)];
 for(const rows of [[...pair,leg(103,null,"out",1,0.01,{transfer_group_id:1}),...independent],
  [leg(101,1,"out",1,7.25,{transfer_group_id:2}),pair[1],leg(111,2,"out",2,8.25),leg(112,2,"in",3,8.25),...independent],
  [leg(101,1,"out",1,7.25,{transfer_group_id:"1"}),pair[1],...independent]]){
  const snapshot=JSON.stringify(rows),groups=transferEvidenceGroups(rows,isTransfer),lookup=transferEvidenceLookups(accounts,rows);
  assert.deepEqual([...groups.values()].flat().map(x=>x.id).sort((a,b)=>a-b),rows.map(x=>x.id).sort((a,b)=>a-b),"every original leg appears exactly once");
  const known=[...groups.values()].map(legs=>verifiedTransferPair(legs,{...lookup,validDate})).filter(Boolean);
  assert.deepEqual(known.map(x=>x.amount),[1],"only independent cent pair is verified");
  const s={today:day(24),accounts:{rows:accounts},ledger:[{month:{id:1},transactions:rows}]};const bank=buildBankFlow(s,{},range);
  const activity=accountActivityDetails(s);assert.equal(activity.totals.transfers.knownCount,1);assert.equal(activity.totals.transfers.amount,0.01);assert.equal(activity.provisional,true);
  assert.deepEqual(bank.edges.map(e=>e.cents),[1]);assert.equal(bank.totals.transferOutCents,1);assert.equal(bank.totals.transferInCents,1);
  assert.deepEqual(bank.exceptions.filter(e=>e.type==="invalid-transfer").flatMap(e=>e.txnIds).sort((a,b)=>a-b),rows.filter(t=>t.transferGroupId!==3).map(t=>t.id).sort((a,b)=>a-b));
  assert.equal(JSON.stringify(rows),snapshot);
 }
 const rows=[...pair,...independent];const s={today:day(24),accounts:{rows:accounts},ledger:[{month:{id:1},transactions:rows}]};
 assert.equal(buildBankFlow(s,{},range).totals.transferOutCents,726);
}

// Numeric-looking aliases contaminate a canonical ID but never become valid
// evidence themselves. A malformed object is not coerced into group/account 1.
{
 const {transferEvidenceGroups,transferEvidenceLookups,verifiedTransferPair}=await import("../src/transferEvidence.js");
 const {isTransfer}=await import("./ledgerRules.js"),{validDate}=await import("../src/financialMap.js");
 const accounts=[1,2,3,4].map(id=>({id,name:"Banco alias "+id,kind:"banco",openingBalance:100,balanceToday:100}));
 const leg=(id,g,side,accountId,amount=7.25,extra={})=>({id,transferGroupId:g,transferLeg:side,section:"transferencia",amount,accountId,date:day(24),...extra});
 const pair=[leg(101,1,"out",1),leg(102,1,"in",2)],clean=[leg(201,3,"out",3,0.01),leg(202,3,"in",4,0.01)];
 const check=(rows,acc=accounts)=>{
  const before=JSON.stringify([rows,acc]),lookup=transferEvidenceLookups(acc,rows),groups=transferEvidenceGroups(rows,isTransfer);
  assert.equal([...groups.values()].flat().length,rows.filter(isTransfer).length);
  assert.deepEqual([...groups.values()].map(legs=>verifiedTransferPair(legs,{...lookup,validDate})).filter(Boolean).map(x=>x.amount),[1]);
  const result=buildBankFlow({today:day(24),accounts:{rows:acc},ledger:[{month:{id:1},transactions:rows}]},{},range);
  assert.deepEqual(result.edges.map(e=>e.cents),[1]);assert.equal(result.totals.transferOutCents,1);assert.equal(result.totals.transferInCents,1);
  assert.equal(JSON.stringify([rows,acc]),before);
 };
 for(const alias of ["01","1e0"," 1 ","+1","0x1"]){
  check([...pair,leg(103,null,"out",1,0.01,{transfer_group_id:alias}),...clean]);
  check([...pair,...clean],[...accounts,{...accounts[0],id:alias,name:"Alias de cuenta"}]);
 }
 for(const alias of ["0101","101e0"," 101 "])check([...pair,{id:alias,accountId:1,section:"variable",amount:0.01,date:day(24)},...clean]);
 const lookup=transferEvidenceLookups([...accounts,{...accounts[0],id:[1]}],[...pair,...clean]);
 assert.equal(lookup.accountFor({accountId:"01"}),null);assert.equal(lookup.accountFor({accountId:[1]}),null);assert.equal(lookup.accountFor({accountId:1})?.id,1);
 assert.equal(transferEvidenceGroups([...pair,leg(103,null,"out",1,0.01,{transfer_group_id:[1]})],isTransfer).size,2);
}

// Repeated immutable creation identities are uncertain operations even when
// numeric ledger IDs differ. Keep registered arithmetic; don't certify flow.
{
 const accounts=[1,2,3,4].map(id=>({id,name:"Creation QA "+id,kind:"banco",openingBalance:100,balanceToday:100}));
 const txn=(id,accountId,amount,creationId,extra={})=>({id,accountId,amount,creationId,section:"variable",date:day(24),...extra});
 const repeated='a'.repeat(32),independent1='b'.repeat(32),independent2='c'.repeat(32);
 const ordinary=[txn(101,1,7.25,repeated),txn(102,1,7.25,repeated.toUpperCase()),txn(201,3,0.01,independent1),txn(202,3,0.01,independent2)];
 const a={today:day(24),accounts:{rows:structuredClone(accounts)},ledger:[{month:{id:1},transactions:ordinary}]};
 a.accounts.rows[0].balanceToday=85.50;a.accounts.rows[2].balanceToday=99.98;
 const snap=JSON.stringify(a),r=buildBankFlow(a,{},range);
 assert.equal(r.accounts[0].outCents,0);assert.equal(r.accounts[0].balanceTodayCents,8550);assert.equal(r.accounts[0].balanceKnown,false);
 assert.equal(r.accounts[0].reconciliation.calculatedTodayCents,8550);assert.deepEqual(r.accounts[0].balanceTransactions.map(t=>t.id).sort(),[101,102]);assert.ok(r.accounts[0].balanceTransactions.every(t=>!t.monthLinkAvailable));
 assert.equal(r.accounts[2].outCents,2);assert.equal(r.accounts[2].balanceKnown,true);assert.equal(r.totals.outCents,2);
 const {accountActivityDetails}=await import('../src/accountActivityDetails.js');const {accountWidgets}=await import('../src/accountWidgets.js');
 const detail=accountActivityDetails(a);assert.equal(detail.totals.ledger.expense,0.02);assert.ok(detail.rows.filter(row=>[101,102].includes(row.entityId)).every(row=>row.amount===null&&row.href==="#/detalle"));
 const widgets=accountWidgets(a);assert.equal(widgets.activity.expense,0.02);assert.equal(widgets.cash.amount,null);
 assert.deepEqual(r.exceptions.filter(e=>e.type==='duplicate-transaction-id').map(e=>e.txnId).sort(),[101,102]);assert.equal(JSON.stringify(a),snap);
 const pair=[txn(101,1,7.25,repeated,{section:'transferencia',transferGroupId:1,transferLeg:'out'}),txn(102,2,7.25,repeated,{section:'transferencia',transferGroupId:1,transferLeg:'in'}),txn(201,3,0.01,independent1,{section:'transferencia',transferGroupId:2,transferLeg:'out'}),txn(202,4,0.01,independent2,{section:'transferencia',transferGroupId:2,transferLeg:'in'})];
 const s={...a,ledger:[{month:{id:1},transactions:pair}]};const bank=buildBankFlow(s,{},range);
 assert.deepEqual(bank.edges.map(e=>e.cents),[1]);assert.equal(bank.totals.transferInCents,1);assert.equal(bank.totals.transferOutCents,1);
 assert.equal(accountActivityDetails(s).totals.transfers.amount,0.01);
}

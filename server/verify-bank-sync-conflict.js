/** Synthetic sync guard: bank source identity is not financial classification. */
import assert from "node:assert/strict";
import { mergeModels, dedupeBankRows } from "../src/sync/merge.js";
import { syncErrorMessage } from "../src/sync/cloud.js";
import { seedToModel } from "../src/clientStore.js";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { buildBankFlow } from "../src/bankFlow.js";
import { leerFilas } from "../src/banco/csv.js";

const today=new Date(2026,11,24,12),base=seedToModel(initialData(today));
base.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
base.accounts=[1,2,3].map(i=>({id:i,name:"Cuenta QA "+i,kind:"banco",openingBalance:100,sortOrder:i}));
base.txns=[];base.debts=[];base.manualPayments=[];base.plans=[];base.budgetLines=[];
base.settings.bankDirectory={version:1,institutions:[1,2,3].map(i=>({id:"bank-"+i,name:"Banco QA "+i})),
 assignments:[1,2,3].map(i=>({accountId:i,institutionId:"bank-"+i})),cards:[]};
const a={ref:"b1:aaaa:1",text:"Comercio sintético"},b={ref:"b1:bbbb:1",text:"Entrada sintética"};
const txn=(id,extra={})=>({id,monthId:1,week:4,date:"2026-12-22",section:"variable",name:"Categoría QA",amount:12.34,accountId:1,sortOrder:id,transferGroupId:null,transferLeg:null,bank:a,...extra});
const transfer=(start,group,target=2,peer=null,extra={})=>[
 txn(start,{section:"transferencia",name:"Salida",transferGroupId:group,transferLeg:"out",...extra}),
 txn(start+1,{section:"transferencia",name:"Entrada",accountId:target,transferGroupId:group,transferLeg:"in",bank:peer||undefined,...extra})
];
const side=(rows)=>({...structuredClone(base),txns:structuredClone(rows)});
const flow=model=>buildBankFlow(compute(model,today),model.settings.bankDirectory,{from:"2026-12-01",to:"2026-12-31"});
let checks=0;
function rejected(left,right){
 for(const [local,remote] of [[left,right],[right,left]]) {
  const beforeLocal=structuredClone(local),beforeRemote=structuredClone(remote),beforeBase=structuredClone(base);
  for(let attempt=0;attempt<2;attempt++){
   assert.throws(()=>mergeModels(base,local,remote,[]),error=>{
     assert.equal(error.code,"BANK_IMPORT_CONFLICT");assert.match(syncErrorMessage(error),/Revisa su categoría.*antes de sincronizar.*No se combinaron/);
     assert.ok(!error.message.includes(a.ref)&&!error.message.includes(a.text));
     assert.ok(error.bankReview?.records?.every(list=>list.length>0));
     const diagnostic=JSON.stringify(error.bankReview);
     for(const hidden of [a.ref,a.text,b.ref,b.text,"Recibo verificado","Otra nota"])assert.ok(!diagnostic.includes(hidden));
     assert.ok(error.bankReview.records.flat().every(row=>!Object.keys(row).some(k=>["bank","ref","notes","text"].includes(k))));
     return true;
   });
   assert.deepEqual(local,beforeLocal);assert.deepEqual(remote,beforeRemote);assert.deepEqual(base,beforeBase);checks++;
  }
 }
}
rejected(side([txn(1,{name:"Gasolina"})]),side([txn(101,{name:"Compras"})]));
rejected(side([txn(1)]),side([txn(101,{amount:12.35})]));
rejected(side([txn(1)]),side([txn(101,{date:"2026-12-23"})]));
rejected(side([txn(1)]),side([txn(101,{method:"ACH"})]));
rejected(side([txn(1,{notes:"Recibo verificado"})]),side([txn(101,{notes:"Otra nota"})]));
rejected(side(transfer(1,1,2)),side(transfer(101,101,3)));
rejected(side(transfer(1,1,2)),side(transfer(101,101,2,b)));
assert.throws(()=>mergeModels(base,side(transfer(1,1,2)),side(transfer(101,101,3,b))),error=>{
  const [first,second]=error.bankReview.records;
  assert.deepEqual(first.map(row=>row.side),["Salida","Entrada"]);
  assert.deepEqual(second.map(row=>row.side),["Salida","Entrada"]);
  assert.deepEqual([first[1].account,second[1].account].sort(),["Cuenta QA 2","Cuenta QA 3"]);
  assert.deepEqual([first[1].sourceConfirmed,second[1].sourceConfirmed].sort(),[false,true]);
  return true;
});
rejected(side([txn(1)]),side(transfer(101,101,2)));
rejected(side(transfer(1,1,2)),side([transfer(101,101,2)[0]]));
const equiv=(left,right,transferMode=false)=>{
 const merged=mergeModels(base,left,right,[]),reversed=mergeModels(base,right,left,[]);
 for(const m of [merged,reversed]){
  const f=flow(m);assert.equal(f.totals.balanceBankTodayCents,transferMode?30000:28766);
  assert.equal(m.txns.length,transferMode?2:1);
  if(transferMode) {assert.deepEqual(f.edges.map(e=>[e.fromAccountId,e.toAccountId,e.cents]),[[1,2,1234]]);assert.equal(f.totals.transferOutCents,1234);}
  else assert.equal(f.totals.outCents,1234);
  assert.deepEqual(mergeModels(m,m,m,[]),m,"repeated sync is idempotent");checks++;
 }
};
equiv(side([txn(1)]),side([txn(101,{sortOrder:99})]));
equiv(side(transfer(1,1,2)),side(transfer(101,101,2).map(t=>({...t,name:"Etiqueta renombrada",sortOrder:90}))),true);
equiv(side(transfer(1,1,2,b)),side(transfer(101,101,2,b)),true);
// An actual exported row can vary only in letter case or whitespace. The
// fingerprint already treats both as the same bank source. Preserve each
// representative's original text; do not confuse the bank's description with
// editable user notes (which remain strict evidence).
const parsedBank=(description,cents=-12.34)=>{
 const {filas,malas}=leerFilas([{linea:1,celdas:["2026-12-22",description,String(cents)]}],
  {columnas:{fecha:0,texto:1,monto:2},orden:"md"});
 assert.deepEqual(malas,[]);assert.equal(filas.length,1);
 return {ref:filas[0].ref,text:filas[0].texto};
};
const caseBank=parsedBank("CAFÉ   NORTE"),caseBank2=parsedBank("Café norte");
assert.equal(caseBank.ref,caseBank2.ref);
assert.notEqual(caseBank.text,caseBank2.text);
const caseLeft=side([txn(1,{bank:caseBank,notes:"Mi recibo"})]);
const caseRight=side([txn(101,{bank:caseBank2,notes:"Mi recibo"})]);
equiv(caseLeft,caseRight);
for(const [local,remote] of [[caseLeft,caseRight],[caseRight,caseLeft]]){
 const merged=mergeModels(base,local,remote,[]);
 assert.ok([caseBank.text,caseBank2.text].includes(merged.txns[0].bank.text));
 assert.equal(merged.txns[0].bank.ref,caseBank.ref);
 assert.equal(merged.txns[0].notes,"Mi recibo");
}
const inBank=parsedBank("ABONO  NORTE",12.34),inBank2=parsedBank("Abono norte",12.34);
assert.equal(inBank.ref,inBank2.ref);
equiv(side(transfer(1,1,2,inBank).map(t=>({...t,bank:t.transferLeg==="out"?caseBank:inBank}))),
 side(transfer(101,101,2,inBank2).map(t=>({...t,bank:t.transferLeg==="out"?caseBank2:inBank2}))),true);
// A truly different source description with the same ref is corruption or a
// collision, not a harmless variant. Accents and punctuation remain evidence.
for(const text of ["CAFE NORTE","CAFÉ-NORTE","CAFÉ SUR"]){
 rejected(caseLeft,side([txn(101,{bank:{...caseBank2,text},notes:"Mi recibo"})]));
}
rejected(caseLeft,side([txn(101,{bank:caseBank2,notes:"MI RECIBO"})]));
rejected(caseLeft,side([txn(101,{bank:caseBank2,notes:"Otra nota"})]));
// Interleaving the legs with identical bank provenance must choose a whole group.
const interleaved=side([transfer(1,1,2,b)[0],transfer(101,101,2,b)[1],transfer(1,1,2,b)[1],transfer(101,101,2,b)[0]]);
const whole=dedupeBankRows(base,interleaved);assert.equal(whole.txns.length,2);assert.equal(new Set(whole.txns.map(t=>t.transferGroupId)).size,1);assert.equal(flow(whole).edges[0].cents,1234);checks++;
// Different references for the same amount/account/date are distinct. Same
// reference in another account is independent, since it is account-scoped.
const different=mergeModels(base,side([txn(1)]),side([txn(101,{bank:b}),txn(102,{accountId:2})]),[]);
assert.equal(different.txns.length,3);assert.equal(flow(different).totals.outCents,3702);checks++;
// The other device may have retained another transfer under the original
// shared numeric group, then deleted the first transfer. A concurrent edit
// of the original must preserve two complete, separate transfer events.
{
  const original=side(transfer(5,5,2,parsedBank("QA entrada A",7.25)).map((row,i)=>({
    ...row,amount:7.25,creationId:["a","b"][i].repeat(32),
    ...(i===0?{bank:parsedBank("QA salida A",-7.25)}:{})
  })));
  const other=side(transfer(5,5,3,parsedBank("QA entrada B",12.34)).map((row,i)=>({
    ...row,amount:12.34,creationId:["c","d"][i].repeat(32),
    ...(i===0?{bank:parsedBank("QA salida B",-12.34)}:{})
  })));
  const combined=mergeModels(base,other,original,[]);
  assert.equal(combined.txns.length,4);
  const remote={...combined,txns:combined.txns.filter(t=>["c","d"].includes(t.creationId[0]))};
  const edited={...original,txns:original.txns.map(t=>({...t,amount:8.25}))};
  const expect=(left,right,editedOriginal)=>{
    const model=mergeModels(original,left,right,[]);
    const groups=new Map();
    for(const row of model.txns){const rows=groups.get(row.transferGroupId)||[];rows.push(row);groups.set(row.transferGroupId,rows);}
    assert.equal(groups.size,editedOriginal?2:1);
    for(const rows of groups.values()){assert.equal(rows.length,2);assert.equal(rows[0].amount,rows[1].amount);assert.deepEqual(rows.map(t=>t.transferLeg).sort(),["in","out"]);}
    const f=flow(model);
    assert.equal(f.totals.balanceBankTodayCents,30000);
    assert.deepEqual(f.edges.map(e=>[e.fromAccountId,e.toAccountId,e.cents]).sort((a,b)=>a[1]-b[1]),editedOriginal?[[1,2,825],[1,3,1234]]:[[1,3,1234]]);
    assert.deepEqual(mergeModels(model,model,model,[]),model);
    checks++;
  };
  for(const [l,r] of [[edited,remote],[remote,edited]])expect(l,r,true);
  for(const [l,r] of [[original,remote],[remote,original]])expect(l,r,false);
}
console.log("PASS bank statement collision guard:",checks,"deterministic cases; exact cents, both device directions, retry, no source mutation, no ref exposure");

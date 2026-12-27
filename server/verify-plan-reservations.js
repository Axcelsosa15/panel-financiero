import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { clientApi, seedToModel } from "../src/clientStore.js";
import { mergeModels } from "../src/sync/merge.js";
import { normalizeImportModel } from "./importModel.js";
import { readReservation, resetReservation } from "./planReservations.js";
import { compute } from "./finance.js";

const storage=new Map();
globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
const today=new Date(2026,11,16);
const base=seedToModel(initialData(today));
base.accounts=[{id:1,name:"QA",kind:"banco",openingBalance:50,sortOrder:1}];
base.plans=[{id:1,name:"QA",section:"variable",amount:100,saved:0,dueDate:"2026-12-16",accountId:1,paidTxnId:null,paidDate:null,sortOrder:1}];
base.txns=[];
const branch=async (start,delta)=>{clientApi.applySyncedModel(start);await clientApi.setAsidePlan(1,delta);return clientApi.exportModel();};
const edit=async(start,saved)=>{clientApi.applySyncedModel(start);await clientApi.patchPlan(1,{saved});return clientApi.exportModel();};
const saved=m=>Math.round(m.plans[0].saved*100);
const phone=await branch(base,"10.01"),pc=await branch(base,"10.01");
assert.notEqual(phone.plans[0].reservationState.ops[0].id,pc.plans[0].reservationState.ops[0].id);
const merged=mergeModels(base,phone,pc);
assert.equal(saved(merged),2002);
assert.equal(saved(mergeModels(base,pc,phone)),2002);
assert.deepEqual(mergeModels(base,pc,phone).plans[0].reservationState,merged.plans[0].reservationState);
assert.equal(saved(mergeModels(base,phone,phone)),1001);
assert.equal(saved(mergeModels(base,phone,merged)),2002);
assert.equal(saved(mergeModels(base,merged,phone)),2002);
const third=await branch(base,"0.01");
const three=mergeModels(base,third,merged);
assert.equal(saved(three),2003);
assert.equal(saved(mergeModels(base,third,three)),2003);
assert.equal(three.txns.length,0);
assert.equal(compute(three,today).accounts.totalLiquidToday,50);
const restored=normalizeImportModel(JSON.parse(JSON.stringify(three)));
assert.deepEqual(restored.plans[0].reservationState,three.plans[0].reservationState);
assert.equal(saved(await branch(restored,"0.01")),2004);
console.log("PASS two legitimate 10.01 + retry + third device, exact 20.03 and no ledger writes");

const absolute=await edit(merged,"7.00");
const another=await branch(merged,"2.01");
const conflicts=[];
const disputed=mergeModels(merged,absolute,another,conflicts);
assert.equal(saved(disputed),700);
assert.equal(conflicts.length,1);
assert.deepEqual(conflicts[0].ruta,["saved"]);
assert.equal(conflicts[0].descartado,22.03);
assert.equal(readReservation(disputed.plans[0]).ops.length,0);
assert.equal(saved(await branch(disputed,"0.01")),701);
const zero=await edit(merged,"0");
assert.equal(saved(mergeModels(merged,zero,merged)),0);
const legacy=structuredClone(merged);delete legacy.plans[0].reservationState;
assert.equal(saved(mergeModels(merged,legacy,another)),2203);
const legacyChanged=structuredClone(merged);delete legacyChanged.plans[0].reservationState;legacyChanged.plans[0].saved=5;
const oldConflicts=[];
assert.equal(saved(mergeModels(merged,another,legacyChanged,oldConflicts)),2203);
assert.equal(oldConflicts.length,1);
console.log("PASS absolute edit, reset epoch, legacy unchanged/ambiguous absolute review");

const ten=await edit(base,"10.00");
const outA=await branch(ten,"-99"),outB=await branch(ten,"-8");
const emptied=mergeModels(ten,outA,outB);
assert.equal(saved(emptied),0);
assert.equal(saved(await branch(emptied,"0.01")),1);
const deposit=await branch(ten,"7");
assert.equal(saved(mergeModels(ten,outA,deposit)),700,"withdraw only what was available locally");
assert.equal(saved(mergeModels(ten,deposit,outA)),700);
const editedLabel=structuredClone(ten);editedLabel.plans[0].name="Nuevo";
const decorated=mergeModels(ten,deposit,editedLabel);
assert.equal(saved(decorated),1700);
assert.equal(decorated.plans[0].name,"Nuevo");
console.log("PASS concurrent withdrawals clamp, later deposit and independent fields");

for(const invalid of [m=>m.plans[0].saved=20.03,m=>m.plans[0].reservationState.ops.push(m.plans[0].reservationState.ops[0]),m=>m.plans[0].reservationState.ops[0].deltaCents=0.01]){
 const corrupt=structuredClone(merged);invalid(corrupt);
 assert.throws(()=>normalizeImportModel(corrupt),/apartad/i);
}
const maximum=await edit(base,"99999999.99");
await assert.rejects(branch(maximum,"0.02"),/demasiado grande/i);
const add1=await branch(maximum,"0.01"),add2=await branch(maximum,"0.01");
assert.throws(()=>mergeModels(maximum,add1,add2),/exceden/i);
console.log("PASS malformed backup and amount bounds rejected");

// Initial join may have no stored base. The identical creation ID plus the
// same proven epoch permits the union, but differing legacy amounts may not.
const shared=structuredClone(base);shared.plans[0].creationId="a".repeat(32);
const first=await branch(shared,10.01),second=await branch(shared,10.01);
assert.equal(saved(mergeModels(null,first,second)),2002);
const unknown=structuredClone(shared);unknown.plans[0].saved=7;
assert.throws(()=>mergeModels(null,first,unknown),/base común/);
const income=structuredClone(base);income.plans[0].section="ingreso";
assert.throws(()=>mergeModels(base,phone,income,[]),/cambió el plan a ingreso/);
console.log("PASS first join, conflicting initial amount, and incompatible plan type");

// Seeded integer reference on independent rounds, shuffled merge order and
// retries. The oracle computes only effective cent deltas then applies the
// documented order and the lower bound for each operation.
let seed=0x12345678, assertions=0;
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
for(let round=0;round<40;round++){
 const start=await edit(base,(rand(100000)/100).toFixed(2));
 const devices=[];
 for(let d=0;d<3;d++){
   let m=start;
   for(let step=0;step<6;step++){
     const cents=(rand(16000)-8000)||1;
     const expected=Math.max(0,saved(m)+cents);
     m=await branch(m,(cents/100).toFixed(2));assert.equal(saved(m),expected);assertions++;
   }
   devices.push(m);
 }
 const events=devices.flatMap(x=>x.plans[0].reservationState.ops).sort((a,b)=>a.seq-b.seq||a.id.localeCompare(b.id));
 const exact=events.reduce((total,op)=>Math.max(0,total+op.deltaCents),saved(start));
 const forward=mergeModels(start,mergeModels(start,devices[0],devices[1]),devices[2]);
 const reverse=mergeModels(start,devices[2],mergeModels(start,devices[1],devices[0]));
 assert.equal(saved(forward),exact); assert.equal(saved(reverse),exact);
 assert.deepEqual(forward.plans[0].reservationState,reverse.plans[0].reservationState);
 assert.equal(saved(mergeModels(start,devices[1],forward)),exact);assertions+=4;
}
console.log("PASS 40 synthetic portfolios, "+assertions+" exact-cent/retry assertions");

// Compact only by explicit absolute edit at the history limit. The value
// remains exact and a newly edited epoch cannot be silently joined to stale deltas.
const capped={id:1,saved:200,section:"variable",reservationState:{v:1,epoch:"legacy",baseCents:0,ops:Array.from({length:20000},(_,i)=>({id:(i+1).toString(16).padStart(32,"0"),seq:i+1,deltaCents:1}))}};
assert.equal(readReservation(capped).ops.length,20000);
const compacted=resetReservation(capped,{...capped},"f".repeat(32));
assert.equal(compacted.saved,200);assert.equal(readReservation(compacted).ops.length,0);
assert.equal(readReservation(compacted).epoch,"f".repeat(32));
console.log("PASS explicit history-limit restart preserves $200.00");

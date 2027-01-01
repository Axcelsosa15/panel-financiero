import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {reconciliationIndex,reconciliationFindings} from "../src/reconciliation.js";
import {activeReviewIndex,eligible,baseKey,hasKnownAccount,pairKey,bankDistinct,bankManualPairs} from "./reconciliationReviews.js";

const month={id:1,label:"Diciembre QA",year:2026,month:12};
const rows=n=>Array.from({length:n},(_,i)=>({id:i+1,monthId:1,week:4,section:"variable",name:"Duplicado QA",date:"2026-12-24",amount:25,accountId:1,sortOrder:i+1}));
const model=txns=>({ledger:[{month,transactions:txns}],accounts:{rows:[{id:1,kind:"banco"},{id:2,kind:"tarjeta"}]}});
const keys=pairs=>pairs.map(p=>p.map(t=>t.id));
function oracle(state) {
  const accounts=new Map(state.accounts.rows.map(a=>[a.id,a])), groups=new Map(),byId=new Map();
  for(const m of state.ledger)for(const t of m.transactions){
    byId.set(t.id,t);
    if(!eligible(t))continue;
    const key=baseKey(t),acc=hasKnownAccount(t,accounts)?t.accountId:null;
    if(!groups.has(key))groups.set(key,new Map());const g=groups.get(key);
    if(!g.has(acc))g.set(acc,[]);g.get(acc).push(t);
  }
  const active=activeReviewIndex(state.reconciliationReviews), conflicts=new Set(state.reconciliationConflictKeys||[]);
  const seen=new Set(),duplicate=[],reviewed=[];
  function add(a,b){const key=pairKey(a,b);if(seen.has(key))return;seen.add(key);(active.has(key)&&!conflicts.has(key)?reviewed:duplicate).push([a,b]);}
  for(const g of groups.values()){
    for(const v of g.values())for(let i=0;i<v.length;i++)for(let j=i+1;j<v.length;j++)if(!bankDistinct(v[i],v[j]))add(v[i],v[j]);
    for(const [acc,v] of g)if(acc!=null)for(const a of v)for(const b of g.get(null)||[])add(a,b);
  }
  for(const event of state.planConfirmationConflicts||[]){const [a,b]=event.ids.map(id=>byId.get(id));if(a&&b)add(a,b);}
  // PF-AUDIT-085: banco contra anotado a mano (mismo importe, pocos días, el
  // más cercano de cada lado), al final. Lo ya listado no se repite.
  const near=bankManualPairs([...byId.values()],accounts);
  for(const [a,b] of near)add(a,b);
  return {duplicate,reviewed};
}
for(let seed=1;seed<=80;seed++){
  const txns=rows(12+seed%51).map((t,i)=>({...t,name:"QA "+(i%5===0?"A":(i+seed)%3),accountId:[1,2,null,999][(i*7+seed)%4],amount:i%7===0?5:25,date:i%8===0?null:"2026-12-24",transferGroupId:i%11===0?i+1:null}));
  // Mix manual and bank rows (distinct and repeated refs), including orphan
  // account IDs, without losing the original randomized account/date fixtures.
  if(seed%2===0) for(let i=0;i<txns.length;i++)if((i+seed)%3!==0)txns[i].bank={ref:"ref-"+(i%5)};
  const st=model(txns);
  st.planConfirmationConflicts=[{ids:[1,2]},{ids:[3,4]},{ids:[1,2]}];
  const first=oracle(st).duplicate;
  st.reconciliationReviews={};st.reconciliationConflictKeys=[];
  for(let i=0;i<first.length;i+=3) {
    const pair=first[i],key=pairKey(...pair),[a,b]=pair.map(t=>t.id).sort((a,b)=>a-b);
    st.reconciliationReviews["00000000-0000-4000-8000-"+String(i+seed*1000).padStart(12,"0")]={action:"distinct",ids:[a,b],key,at:"2026-12-24T10:00:00Z"};
    if(i%9===0)st.reconciliationConflictKeys.push(key);
  }
  const before=JSON.stringify(st),expected=oracle(st),idx=reconciliationIndex(st);
  assert.equal(idx.duplicateCount,expected.duplicate.length);assert.equal(idx.reviewedCount,expected.reviewed.length);
  assert.deepEqual([...idx.duplicateIds].sort((a,b)=>a-b),[...new Set(expected.duplicate.flatMap(p=>p.map(t=>t.id)))].sort((a,b)=>a-b));
  for(const k of ["duplicate","reviewed"])for(let i=0;i<expected[k].length+5;i+=7)assert.deepEqual(keys(idx.page(k,i,7)),keys(expected[k].slice(i,i+7)));
  const full=reconciliationFindings(st);assert.deepEqual(keys(full.duplicatePairs),keys(expected.duplicate));assert.deepEqual(keys(full.reviewedPairs),keys(expected.reviewed));
  assert.equal(JSON.stringify(st),before);
}
for(const n of [80,512,3000]){
  const start=performance.now(),idx=reconciliationIndex(model(rows(n)));
  assert.equal(idx.duplicateCount,n*(n-1)/2);assert.equal(idx.duplicateIds.size,n);
  assert.equal(idx.page("duplicate",0,24).length,24);
  assert.deepEqual(keys(idx.page("duplicate",idx.duplicateCount-1,24)),[[n-1,n]]);
  assert.equal(idx.page("duplicate",idx.duplicateCount,24).length,0);
  console.log(JSON.stringify({records:n,pairs:idx.duplicateCount,ms:Math.round(performance.now()-start),pageSize:24,exact:true}));
}
// Explicit simultaneous plan confirmations remain reviewable even if bank
// refs differ (the normal candidate rule alone would hide this evidence).
{
  const txns=rows(2).map((t,i)=>({...t,bank:{ref:"different-"+i}}));
  const st=model(txns);st.planConfirmationConflicts=[{ids:[1,2]}];
  const index=reconciliationIndex(st);
  assert.equal(index.duplicateCount,1);assert.deepEqual(keys(index.page("duplicate")),[[1,2]]);
  assert.ok(index.planConflictKeys.has(pairKey(...txns)));
  st.reconciliationReviews={"00000000-0000-4000-8000-000000000001":{action:"distinct",ids:[1,2],key:pairKey(...txns),at:"2026-12-24T12:00:00Z"}};
  const reviewed=reconciliationIndex(st);
  assert.equal(reviewed.duplicateCount,0);assert.deepEqual(keys(reviewed.page("reviewed")),[[1,2]]);
}
for(const n of [80,512,3000]){
  const bankRows=rows(n).map((t,i)=>({...t,bank:{ref:"unique-"+i}}));
  const start=performance.now(),idx=reconciliationIndex(model(bankRows));
  assert.equal(idx.duplicateCount,0);assert.equal(idx.duplicateIds.size,0);
  assert.deepEqual(idx.page("duplicate",0,24),[]);
  const mixed=reconciliationIndex(model([...bankRows,{...rows(1)[0],id:n+1}]));
  assert.equal(mixed.duplicateCount,n);assert.equal(mixed.duplicateIds.size,n+1);
  assert.deepEqual(keys(mixed.page("duplicate",n-1,24)),[[n,n+1]]);
  console.log(JSON.stringify({bankRecords:n,distinctPairs:idx.duplicateCount,mixedPairs:mixed.duplicateCount,ms:Math.round(performance.now()-start),exact:true}));
}
console.log("PASS 80 deterministic differential models (including bank refs), reviewed/conflicts/extras and random-access pages");

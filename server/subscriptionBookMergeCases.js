import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientModel.js";
import { mergeModels } from "../src/sync/merge.js";
import { normalizeSubscriptionBook, appendSubscriptionPrice } from "./subscriptionBook.js";
import { mergeSubscriptionBooks, BOOK_CONFLICT } from "./subscriptionBookMerge.js";

const id="a".repeat(32),id2="b".repeat(32),id3="c".repeat(32);
const contract=(creationId,name="QA")=>({creationId,name,currency:"USD",anchorDate:"2027-01-31",
 intervalUnit:"month",intervalCount:1,calendarPolicy:"last-day",terms:[{effectiveFrom:"2027-01-31",amountMinor:999}],pauses:[],trialUntil:null,cancelAt:null});
const book=(contracts)=>normalizeSubscriptionBook({version:1,contracts:Object.fromEntries(contracts.map(c=>[c.creationId,c]))});
const settings=(value)=>({subscriptionsV1:value});
const merge=(b,l,r)=>mergeSubscriptionBooks(b&&settings(b),l&&settings(l),r&&settings(r));
const isConflict=e=>e instanceof Error && "code" in e && e.code===BOOK_CONFLICT;
const rejected=(b,l,r)=>{const before=JSON.stringify([b,l,r]);for(const [x,y] of [[l,r],[r,l]])assert.throws(()=>merge(b,x,y),isConflict);assert.equal(JSON.stringify([b,l,r]),before);};

export function verifySubscriptionBookMerge(){
  assert.equal(merge(null,null,null),undefined);
  const a=contract(id),b=contract(id2),c=contract(id3);
  const base=book([a]),left=book([a,b]),right=book([a,c]);
  assert.deepEqual(merge(base,left,right),book([a,b,c]));
  assert.deepEqual(merge(base,right,left),book([a,b,c]));
  assert.deepEqual(merge(null,book([a]),book([b])),book([a,b]));
  rejected(null,book([a]),book([{...a,name:"another"}]));
  rejected(base,book([]),base);rejected(base,null,base);
  const leftMeta=book([{...a,name:"renamed"}]),rightMeta=book([{...a,provider:"QA provider"}]);
  assert.deepEqual(merge(base,leftMeta,rightMeta),book([{...a,name:"renamed",provider:"QA provider"}]));
  rejected(base,book([{...a,name:"one"}]),book([{...a,name:"two"}]));
  const lprice=appendSubscriptionPrice(base,id,{effectiveFrom:"2027-03-01",amountMinor:1001},"2027-02-01");
  const rprice=appendSubscriptionPrice(base,id,{effectiveFrom:"2027-03-01",amountMinor:1002},"2027-02-01");
  assert.deepEqual(merge(base,lprice,lprice),lprice);
  rejected(base,lprice,rprice);
  const later=appendSubscriptionPrice(base,id,{effectiveFrom:"2027-04-01",amountMinor:1002},"2027-02-01");
  rejected(base,lprice,later);
  assert.deepEqual(merge(base,lprice,rightMeta),book([{...lprice.contracts[id],provider:"QA provider"}]));
  rejected(base,book([{...a,anchorDate:"2027-02-28"}]),base);
  const lp=book([{...a,pauses:[{from:"2027-04-01",until:"2027-05-01"}]}]);
  const rp=book([{...a,pauses:[{from:"2027-04-15",until:null}]}]);
  rejected(base,lp,rp);
  const retroPause=book([{...a,pauses:[{from:"2027-02-01",until:"2027-03-01"},...lp.contracts[id].pauses]}]);
  rejected(lp,retroPause,lp);
  const laterPause=book([{...a,pauses:[...lp.contracts[id].pauses,{from:"2027-06-01",until:null}]}]);
  assert.deepEqual(merge(lp,laterPause,lp),laterPause);
  rejected(base,book([{...a,trialUntil:"2027-02-15"}]),base);
  const archived=book([{...a,cancelAt:"2027-06-01",archivedAt:"2027-06-02"}]);
  rejected(archived,book([{...a,cancelAt:"2027-06-01",archivedAt:null}]),archived);
  rejected(base,book([{...a,cancelAt:"2027-08-01"}]),book([{...a,cancelAt:"2027-09-01"}]));
  assert.throws(()=>mergeSubscriptionBooks(settings(base),{subscriptionsV1:{version:3,contracts:{}}},settings(base)),isConflict);

  // Actual household merge, not only the adapter. Existing account records
  // and financial changes survive; new books never become a second ledger.
  const raw=seedToModel(initialData(new Date("2027-01-01T12:00:00")));
  const initial={...raw,settings:{...raw.settings,subscriptionsV1:base}};
  const L={...structuredClone(initial),settings:{...initial.settings,subscriptionsV1:left}};
  const R={...structuredClone(initial),settings:{...initial.settings,subscriptionsV1:right,emergencyFund:12.34}};
  const before=JSON.stringify([initial,L,R]);
  const joined=mergeModels(initial,L,R);
  assert.deepEqual(joined.settings.subscriptionsV1,book([a,b,c]));
  assert.equal(joined.settings.emergencyFund,12.34);
  assert.deepEqual(joined.txns,raw.txns);
  assert.equal(JSON.stringify([initial,L,R]),before);
  const reverse=mergeModels(initial,R,L);
  assert.deepEqual(reverse.settings.subscriptionsV1,joined.settings.subscriptionsV1);
  const retry=mergeModels(initial,joined,R);
  assert.deepEqual(retry.settings.subscriptionsV1,joined.settings.subscriptionsV1);
  rejected(base,book([{...a,terms:[{effectiveFrom:"2027-01-31",amountMinor:1}]}]),base);
  const sameLegacy=mergeModels(raw,raw,raw);assert.equal(Object.hasOwn(sameLegacy.settings,"subscriptionsV1"),false);
  assert.throws(()=>mergeModels(initial,{...initial,settings:{...raw.settings}},R),isConflict);

  const large=Array.from({length:40},(_,i)=>{
    const key=(i+500).toString(16).padStart(32,"0");
    const terms=Array.from({length:240},(_,j)=>({
      effectiveFrom:new Date(Date.UTC(2027,0,1+j)).toISOString().slice(0,10),amountMinor:100+j
    }));
    return {...contract(key),terms};
  });
  assert.throws(()=>book(large),/límite de almacenamiento/,"bounded complete household metadata");
  let cases=0;
  for(let i=0;i<80;i++){
    const x=(i+10).toString(16).padStart(32,"0"),y=(i+150).toString(16).padStart(32,"0");
    const l=book([a,contract(x,"QA L")]),r=book([a,contract(y,"QA R")]),snapshot=JSON.stringify([base,l,r]);
    const lr=merge(base,l,r),rl=merge(base,r,l);
    assert.deepEqual(lr,rl);assert.equal(Object.keys(lr.contracts).length,3);
    assert.deepEqual(merge(base,lr,r),lr);
    assert.equal(JSON.stringify([base,l,r]),snapshot);
    cases++;
  }
  console.log(`PASS subscription sync merge: ${cases} independent device-order/retry cases, atomic conflicts, no ledger mutation`);
}

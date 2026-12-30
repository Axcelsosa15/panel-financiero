/** Three-way merge for a versioned, immutable-evidence subscription book.
 * Unlike generic settings merge, a conflicting calendar or price is never
 * silently selected from this device. No writes or network; callers may
 * explicitly surface a conflict before committing a full household.
 */
import { readSubscriptionBook, assertSubscriptionBookPreserved, normalizeSubscriptionBook, SUBSCRIPTION_BOOK_KEY } from "./subscriptionBook.js";

export const BOOK_CONFLICT="SUBSCRIPTION_BOOK_CONFLICT";
function conflict() {
  throw Object.assign(new Error("Hay cambios incompatibles en Suscripciones. No se sincronizaron; conserva ambos respaldos y revisa los contratos antes de volver a intentar."),{code:BOOK_CONFLICT});
}
const has=(o,k)=>Object.hasOwn(o,k);
const ordered=v=>Array.isArray(v)?v.map(ordered):v&&typeof v==="object"
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const equal=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));

function mergeField(base,local,remote){
  if(equal(local,remote))return local;
  if(equal(base,local))return remote;
  if(equal(base,remote))return local;
  // Terms/pauses are effective histories. Two incompatible changes to the
  // same contract need review, not an inferred order from the device clock.
  return conflict();
}

function mergeContract(base,local,remote){
  if(!base){
    if(!local)return remote;
    if(!remote||equal(local,remote))return local;
    return conflict(); // Two independently created contracts with the same identity.
  }
  if(!local||!remote)return conflict(); // No implicit deletion.
  const out={};
  const keys=new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)]);
  for(const k of keys) {
    const value=mergeField(base[k],local[k],remote[k]);
    if(value!==undefined)out[k]=value;
  }
  return out;
}

export function withoutSubscriptions(model){
  if(!model?.settings||!has(model.settings,SUBSCRIPTION_BOOK_KEY))return model;
  const settings={...model.settings};
  delete settings[SUBSCRIPTION_BOOK_KEY];
  return {...model,settings};
}

/** Returns undefined only when all three snapshots are legacy (no namespace). */
export function mergeSubscriptionBooks(baseSettings,localSettings,remoteSettings){
  const settings=[baseSettings??{},localSettings??{},remoteSettings??{}];
  // Legacy households never pay a behavioral penalty for a namespace they
  // don't contain. Other existing validators keep handling legacy settings.
  if(!settings.some(s=>has(s,SUBSCRIPTION_BOOK_KEY)))return undefined;
  const [base,local,remote]=settings.map(readSubscriptionBook);
  if(!base.ok||!local.ok||!remote.ok)return conflict();
  try{
    // Preserve every contract, original calendar identity, and prior terms.
    assertSubscriptionBookPreserved(baseSettings??{},localSettings??{});
    assertSubscriptionBookPreserved(baseSettings??{},remoteSettings??{});
  }catch{return conflict();}
  const b=base.book.contracts,l=local.book.contracts,r=remote.book.contracts;
  const records={};
  for(const id of [...new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])].sort()){
    const row=mergeContract(b[id],l[id],r[id]);
    if(row)records[id]=row;
  }
  try{
    const out=normalizeSubscriptionBook({version:1,contracts:records});
    // No merge can accidentally erase evidence from either device.
    assertSubscriptionBookPreserved(localSettings??{},{[SUBSCRIPTION_BOOK_KEY]:out});
    assertSubscriptionBookPreserved(remoteSettings??{},{[SUBSCRIPTION_BOOK_KEY]:out});
    return out;
  }catch{return conflict();}
}

/** Guard a known same-owner replacement even when mergeModels is bypassed
 * (clean device pull, same-revision push). No cross-owner adoption here. */
export function protectSubscriptionTransition(prior,next){
  if(![prior?.settings,next?.settings].some(s=>s&&has(s,SUBSCRIPTION_BOOK_KEY)))return;
  try{assertSubscriptionBookPreserved(prior?.settings??{},next?.settings??{});}
  catch{return conflict();}
}

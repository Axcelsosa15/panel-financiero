import { createContext } from "react";
import { getHouseholdGeneration, HOUSEHOLD_GENERATION_KEY } from "../clientStore.js";

/** Reading position is transient, per actual navigation entry. Never save
 * detail state, labels, records or amounts in the financial model or storage. */
export const DetailHistoryContext = createContext(null);
const entries = new Map();
const MAX_ENTRIES = 80;
let activeScope=null;
function scoped(value){
  // Do not retain an old household’s transient source hrefs after replacement.
  if(activeScope!==value){entries.clear();activeScope=value;}
  return value;
}

/** Existing household epoch, read-only. If unavailable/invalid, no
 * remembered detail can safely identify a source in the current household. */
export function detailHouseholdScope() {
  try {
    const value=getHouseholdGeneration();
    if(typeof value!=="string")return scoped(null);
    const parts=JSON.parse(value);
    if(!Array.isArray(parts)||parts.length!==2||!Number.isSafeInteger(parts[0])||parts[0]<0||(parts[1]!==null&&typeof parts[1]!=="string"))return scoped(null);
    if(typeof window==="undefined"||window.localStorage?.getItem(HOUSEHOLD_GENERATION_KEY)!==parts[1])return scoped(null);
    return scoped(value);
  }catch{return scoped(null);}
}

function entryKey(scope) {
  const current=detailHouseholdScope();
  if (current==null||(scope!==undefined&&scope!==current)) return null;
  const native = Reflect.get(window, "navigation")?.currentEntry?.key;
  const marker = window.history.state?.panelFinancieroScrollEntry;
  const entry=native?`native:${native}`:marker?.hash===window.location.hash&&typeof marker.id==="string"
    ? `history:${marker.scrollId??marker.id}`:null;
  return entry==null?null:JSON.stringify([current,entry]);
}
// Route-level heading focus must not replace the exact source focus just
// restored by a disclosure. Claims are bounded to the same history entry.
const returnFocus = new WeakMap();
/** @param {Element|null} target
 * @param {((target: Element) => void)|null} [reveal] */
export function markDetailReturnFocus(target,reveal=null){
  const entry=entryKey();
  if(target&&entry)returnFocus.set(target,{entry,until:performance.now()+1500,reveal});
}
/** @param {Element|null} target */
export function hasDetailReturnFocus(target){
  if(!target)return false;
  const mark=returnFocus.get(target);
  return !!mark&&mark.entry===entryKey()&&performance.now()<=mark.until;
}

/** Restore a missing source’s safe fallback after route scroll has landed.
 * Existing source links keep the exact reading position. Consume the optional
 * reveal once; the route must never chase the reader after they scroll. */
export function settleDetailReturnFocus(target){
  if(!hasDetailReturnFocus(target))return false;
  const mark=returnFocus.get(target);
  const reveal=mark.reveal;mark.reveal=null;
  reveal?.(target);
  return true;
}

function read(key,scope) {
  const entry=entryKey(scope);
  return entry==null?{}:entries.get(entry)?.get(key) ?? {};
}
function write(key,scope,update) {
  const entry=entryKey(scope);
  if(entry==null)return;
  const cards=entries.get(entry)??new Map();
  const next=update(cards.get(key)??{});
  if(next==null)cards.delete(key);else cards.set(key,next);
  entries.delete(entry);
  if(cards.size)entries.set(entry,cards);
  if(entries.size>MAX_ENTRIES)entries.delete(entries.keys().next().value);
}

/** Only explicit, unique screen/card keys opt in. A new visit is collapsed;
 * Back/Forward restores the existing evidence position without storage. */
export function detailHistory(key,scope) {
  const initial=read(key,scope);
  return {
    initial,
    opened(open){write(key,scope,old=>open?{...old,open:true}:null);},
    page(label){return read(key,scope).pages?.[label]??0;},
    setPage(label,page){write(key,scope,old=>old.open?{...old,pages:{...old.pages,[label]:page}}:null);},
    sources(){return read(key,scope).sources===true;},
    setSources(sources){write(key,scope,old=>old.open?{...old,sources}:null);},
    follow(href,sources){write(key,scope,old=>({...old,open:true,focusHref:href,...(sources?{sources:true}:{})}));},
    clearFocus(){write(key,scope,old=>old.open?{...old,focusHref:null}:null);},
  };
}

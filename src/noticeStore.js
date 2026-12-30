import { preferenciasHorario } from "../supabase/functions/ritmo-push/horarioCierre.js";
/** Device-local UI preferences only. Never reads/writes the financial model. */
export const NOTICE_PREFS_KEY="panel-financiero-notice-prefs-v1";
const MODES=new Set(["session","day","24h"]),POLICIES=new Set(["hide","compact","never"]),LEVELS=new Set(["info","caution","warn","critical"]);
const ID=/^[A-Za-z][A-Za-z0-9:_-]{0,95}$/,TOKEN=/^[a-f0-9]{16}-\d+$/,LIMIT=160,DAY=86400000;
function canonical(value,seen=new Set()){
 if(value===undefined)return "u";if(value===null)return "n";
 if(typeof value==="string")return "s"+JSON.stringify(value);
 if(typeof value==="boolean")return value?"b1":"b0";
 if(typeof value==="number"&&Number.isFinite(value))return "d"+String(value);
 if(typeof value!=="object"||seen.has(value))throw Error("invalid evidence");
 if(!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)throw Error("invalid evidence");
 seen.add(value);
 const out=Array.isArray(value)?"a["+value.map(v=>canonical(v,seen)).join(",")+"]":"o{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+canonical(value[k],seen)).join(",")+"}";
 seen.delete(value);return out;
}
/** Opaque deterministic token, not encryption; never persist source text. */
export function noticeRevision(value){
 try{if(value===undefined)return null;const raw=canonical(value);let hash=0xcbf29ce484222325n;
 for(let i=0;i<raw.length;i++){hash^=BigInt(raw.charCodeAt(i));hash=BigInt.asUintN(64,hash*0x100000001b3n);}
 return hash.toString(16).padStart(16,"0")+"-"+raw.length;}catch{return null;}
}
export function makeNotice({id,title,detail="",href=null,level="info",policy="hide",evidence}={}){
 const revision=noticeRevision(evidence);
 if(typeof id!=="string"||!ID.test(id)||typeof title!=="string"||!title.trim())return null;
 return {id,title,detail:typeof detail==="string"?detail:"",href:typeof href==="string"&&href.startsWith("#/")?href:null,
 level:LEVELS.has(level)?level:"info",policy:POLICIES.has(policy)&&revision?policy:"never",revision};
}
const empty=()=>Object.create(null),visible=()=>({hidden:false,hiddenUntil:null,hiddenMode:null});
const eligible=n=>n&&ID.test(n.id)&&TOKEN.test(n.revision||"")&&["hide","compact"].includes(n.policy)&&n.level!=="critical";
const deadline=(mode,at)=>{if(mode==="session")return null;if(mode==="24h")return at+DAY;const end=new Date(at);end.setHours(24,0,0,0);return end.getTime();};
function valid(record,mode,at){
 return record&&TOKEN.test(record.revision||"")&&MODES.has(record.mode)&&Number.isFinite(record.createdAt)&&record.createdAt>=0&&record.createdAt<=at&&
 (mode==="session"?record.mode==="session"&&record.until===null:record.mode!=="session"&&Number.isFinite(record.until)&&record.until>at&&record.until<=record.createdAt+26*3600000&&record.until===deadline(record.mode,record.createdAt));
}
export function createNoticeStore({local=null,session=null,now=()=>Date.now(),scope="local"}={}){
 const key=typeof scope==="string"&&/^[A-Za-z0-9:_-]{1,100}$/.test(scope)?NOTICE_PREFS_KEY+":"+scope:null;
 const listeners=new Set();let version=0,timer=null,lastHidden=null;
 const readKey=key?key+":read":null,displayKey=key?key+":display":null;
 // A failed removal must never leave the old mode silently effective in this
 // session. The caller sees false, and the affected source stays visible.
 const failed=new Set();
 function read(storage,mode){
  if(!key||!storage)return empty();
  try{const doc=JSON.parse(storage.getItem(key)||"null"),out=empty(),at=now();
   if(doc?.version!==1||!doc.entries||typeof doc.entries!=="object"||Array.isArray(doc.entries))return out;
   for(const id of Object.keys(doc.entries).slice(0,LIMIT))if(ID.test(id)&&valid(doc.entries[id],mode,at))out[id]=doc.entries[id];return out;
  }catch{return empty();}
 }
 function write(storage,entries){
  if(!key||!storage)return false;
  try{
   if(!Object.keys(entries).length){storage.removeItem(key);return storage.getItem(key)===null;}
   const value=JSON.stringify({version:1,entries});storage.setItem(key,value);
   return storage.getItem(key)===value;
  }catch{return false;}
 }
 // Read marks and display preferences belong to the same account/device,
 // never to a financial model. Keep only opaque revisions and booleans.
 function readMarks(){
  const marks=empty();if(!readKey||!local)return marks;
  try{const doc=JSON.parse(local.getItem(readKey)||"null");if(doc?.version!==1||!doc.marks||typeof doc.marks!=="object")return marks;
   for(const id of Object.keys(doc.marks).slice(0,LIMIT))if(ID.test(id)&&TOKEN.test(doc.marks[id]||""))marks[id]=doc.marks[id];
  }catch{/* storage unavailable: unread */}
  return marks;
 }
 function writeDoc(target,doc){
  if(!target||!local)return false;
  try{const value=JSON.stringify(doc);local.setItem(target,value);return local.getItem(target)===value;}catch{return false;}
 }
 function isRead(notice){return Boolean(notice&&TOKEN.test(notice.revision||"")&&readMarks()[notice.id]===notice.revision);}
 function markRead(notice){
  if(!notice||!ID.test(notice.id)||!TOKEN.test(notice.revision||""))return false;
  const marks=readMarks();if(!Object.hasOwn(marks,notice.id)&&Object.keys(marks).length>=LIMIT)delete marks[Object.keys(marks)[0]];
  marks[notice.id]=notice.revision;const ok=writeDoc(readKey,{version:1,marks});if(ok)emit();return ok;
 }
 function displayPrefs(){
  try{const doc=JSON.parse(displayKey&&local?.getItem(displayKey)||"null");if(doc?.version!==1)return {showAmounts:false,draftRules:null};
   const rules=doc.draftRules&&typeof doc.draftRules==="object"&&!Array.isArray(doc.draftRules)?({...Object.fromEntries(Object.entries(doc.draftRules).filter(([id,value])=>ID.test(id)&&typeof value==="boolean"&&!id.startsWith("hora-")).slice(0,30)),...preferenciasHorario(doc.draftRules)}):null;
   return {showAmounts:doc.showAmounts===true,draftRules:rules};
  }catch{return {showAmounts:false,draftRules:null};}
 }
 function saveDisplayPrefs(patch){
  const previous=displayPrefs(),next={...previous,...patch};
  const draftRules=next.draftRules&&typeof next.draftRules==="object"&&!Array.isArray(next.draftRules)?({...Object.fromEntries(Object.entries(next.draftRules).filter(([id,value])=>ID.test(id)&&typeof value==="boolean"&&!id.startsWith("hora-")).slice(0,30)),...preferenciasHorario(next.draftRules)}):null;
  const ok=writeDoc(displayKey,{version:1,showAmounts:next.showAmounts===true,draftRules});if(ok)emit();return ok;
 }
 function reset(){
  const hidden=restoreAll();let ok=hidden;
  for(const target of [readKey,displayKey])if(target&&local){try{local.removeItem(target);if(local.getItem(target)!==null)ok=false;}catch{ok=false;}}
  emit();return ok;
 }
 function schedule(){
  clearTimeout(timer);timer=null;if(!listeners.size)return;
  const deadlines=Object.values(read(local,"durable")).map(r=>r.until);
  if(deadlines.length){timer=setTimeout(emit,Math.max(1,Math.min(...deadlines)-now()+1));timer.unref?.();}
 }
 function emit(){version++;for(const listener of listeners)listener();schedule();}
 function visibility(n){
  if(!eligible(n)||failed.has(n.id))return visible();
  const record=[read(session,"session")[n.id],read(local,"durable")[n.id]].find(r=>r?.revision===n.revision);
  return record?{hidden:true,hiddenUntil:record.until,hiddenMode:record.mode}:visible();
 }
 function hide(n,mode="day"){
  if(!key||!eligible(n)||!MODES.has(mode))return false;const at=now();if(!Number.isFinite(at)||at<0)return false;
  const storage=mode==="session"?session:local,other=mode==="session"?local:session;
  const entries=read(storage,mode==="session"?"session":"durable"),rest=read(other,mode==="session"?"durable":"session");
  if(!Object.hasOwn(entries,n.id)&&Object.keys(entries).length>=LIMIT)return false;
  // Switching mode: remove opposite record first; never claim success while
  // an old session or longer expiration can still hide the notice.
  if(Object.hasOwn(rest,n.id)){delete rest[n.id];if(!write(other,rest)){failed.add(n.id);emit();return false;}}
  entries[n.id]={revision:n.revision,mode,createdAt:at,until:deadline(mode,at)};
  if(!write(storage,entries)){failed.add(n.id);emit();return false;}
  failed.delete(n.id);lastHidden={id:n.id,revision:n.revision};emit();return true;
 }
 function hideAll(notices,mode="day"){if(!MODES.has(mode))return 0;let total=0;for(const n of Array.isArray(notices)?notices:[])if(!visibility(n).hidden&&hide(n,mode))total++;return total;}
 function restore(id){
  if(!ID.test(id||""))return false;let changed=false,ok=true;
  for(const [storage,mode] of [[local,"durable"],[session,"session"]]){
   const entries=read(storage,mode);if(Object.hasOwn(entries,id)){delete entries[id];if(write(storage,entries))changed=true;else ok=false;}
  }
  if(!ok)failed.add(id);else failed.delete(id);
  if(changed&&ok&&lastHidden?.id===id)lastHidden=null;
  if(changed||!ok)emit();return changed&&ok;
 }
 function restoreAll(){
  const ids=[...Object.keys(read(local,"durable")),...Object.keys(read(session,"session"))];
  const a=write(local,empty()),b=write(session,empty());
  if(!a||!b)for(const id of ids)failed.add(id);else {failed.clear();lastHidden=null;}
  emit();return a&&b;
 }
 function reconcile(notices,resolvedIds=new Set()){
  // Missing from a mounted route is not proof of resolution. Only a
  // complete, explicitly assessed condition or changed/protected evidence
  // can retire a preference.
  const current=new Map((notices||[]).filter(n=>n?.id).map(n=>[n.id,n]));
  let changed=false;
  for(const [storage,mode] of [[local,"durable"],[session,"session"]]){
   const entries=read(storage,mode);const stale=Object.keys(entries).filter(id=>{
    const notice=current.get(id);
    return notice?!eligible(notice)||notice.revision!==entries[id].revision:resolvedIds.has(id);
   });
   for(const id of stale)delete entries[id];
   if(stale.length){if(write(storage,entries))changed=true;else for(const id of stale){if(!failed.has(id)){failed.add(id);changed=true;}}}
  }
  const marks=readMarks();const staleMarks=Object.keys(marks).filter(id=>current.has(id)?current.get(id).revision!==marks[id]:resolvedIds.has(id));
  if(staleMarks.length){for(const id of staleMarks)delete marks[id];if(writeDoc(readKey,{version:1,marks}))changed=true;}
  if(changed)emit();return changed;
 }
 const storageChanged=e=>{if(e.key===key||e.key===readKey||e.key===displayKey||e.key===null)emit();};
 function subscribe(fn){if(!listeners.size)globalThis.addEventListener?.("storage",storageChanged);listeners.add(fn);schedule();return ()=>{listeners.delete(fn);if(!listeners.size)globalThis.removeEventListener?.("storage",storageChanged);schedule();};}
 return {scope,visibility,hide,hideAll,restore,restoreAll,reconcile,lastHidden:()=>lastHidden,isRead,markRead,displayPrefs,saveDisplayPrefs,reset,subscribe,snapshot:()=>version};
}
let activeStore=null;
export function setActiveNoticeStore(store){activeStore=store;return()=>{if(activeStore===store)activeStore=null;};}
export function resetNoticeScope(expectedScope){return activeStore&&(!expectedScope||activeStore.scope===expectedScope)?activeStore.reset():false;}

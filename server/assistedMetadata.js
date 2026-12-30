import { mergeEvidenceMap, mergeEvidenceRow } from "./immutableEvidence.js";
/** Additive household metadata. Ordinary plans stay income/expense only;
 * old clients ignore these transfers/templates rather than treating them as
 * expenses. Nothing here creates a booked transaction. */
import { AMOUNT_MAX } from "./fieldParsers.js";
import { isTransfer } from "./ledgerRules.js";
import { transferEvidenceGroups, transferEvidenceLookups, verifiedTransferPair } from "../src/transferEvidence.js";
const ID=/^[a-f0-9]{32}$/;
const validId=id=>Number.isSafeInteger(id)&&id>0;
const failDefault=message=>{throw Error(message);};
const dateOk=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const cents=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=AMOUNT_MAX&&Math.abs(n*100-Math.round(n*100))<=1e-6?Math.round(n*100):null;
const sections=new Set(["ingreso","fijo","variable","ahorro","deuda","transferencia"]);
const cadences=new Set(["weekly","biweekly","monthly"]);
const plain=o=>o&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const basic=r=>plain(r)&&typeof r.name==="string"&&r.name.trim()&&r.name===r.name.trim()&&r.name.length<=300&&sections.has(r.section)&&cents(r.amount)!=null&&
 (r.accountId==null||validId(r.accountId))&&(r.category==null||typeof r.category==="string"&&r.category.length<=300)&&(r.deleted==null||typeof r.deleted==="boolean");
const pairIds=r=>r.section==="transferencia"?validId(r.accountId)&&validId(r.toAccountId)&&r.accountId!==r.toAccountId&&cents(r.amount)>0:r.toAccountId==null;
const linkValid=e=>plain(e)&&validId(e.outId)&&validId(e.inId)&&e.outId!==e.inId&&
 (e.outCreationId==null||ID.test(e.outCreationId))&&(e.inCreationId==null||ID.test(e.inCreationId))&&
 Number.isSafeInteger(e.cents)&&e.cents>0&&e.cents<=AMOUNT_MAX*100&&dateOk(e.date)&&
 validId(e.accountId)&&validId(e.toAccountId)&&e.accountId!==e.toAccountId&&(e.revoked==null||typeof e.revoked==="boolean")&&(e.invalidated==null||typeof e.invalidated==="boolean");
const transferValid=r=>basic(r)&&r.section==="transferencia"&&pairIds(r)&&dateOk(r.dueDate)&&
 (r.links==null||plain(r.links)&&Object.keys(r.links).length<=100&&Object.entries(r.links).every(([id,e])=>ID.test(id)&&linkValid(e)));
const templateValid=r=>basic(r)&&pairIds(r)&&dateOk(r.date)&&cadences.has(r.cadence);
export function normalizeAssistedMetadata(raw,fail=failDefault){
 if(raw==null)return null;
 if(!plain(raw)||raw.version!==1||!plain(raw.transfers)||!plain(raw.templates)||Object.keys(raw.transfers).length>5000||Object.keys(raw.templates).length>500){fail("Configuración de planificación asistida no válida");return null;}
 if(!Object.entries(raw.transfers).every(([id,r])=>ID.test(id)&&transferValid(r))||!Object.entries(raw.templates).every(([id,r])=>ID.test(id)&&templateValid(r))){fail("Datos de transferencia o plantilla prevista no válidos");return null;}
 return {version:1,transfers:{...raw.transfers},templates:{...raw.templates}};
}
const blank=()=>({version:1,transfers:{},templates:{}});
export function readAssistedMetadata(raw){
 try{return normalizeAssistedMetadata(raw)||blank();}catch{return null;}
}
export const occurrenceFor=(id,date)=>ID.test(id)&&dateOk(date)?(BigInt("0x"+id)^((3n<<64n)|BigInt(date.replaceAll("-","")))).toString(16).padStart(32,"0"):null;
const same=(a,b)=>["section","name","amount","accountId","toAccountId","category"].every(k=>(a[k]??null)===(b[k]??null));
const sameTransfer=(a,b)=>same(a,b)&&a.dueDate===b.dueDate;
const sameTemplate=(a,b)=>same(a,b)&&a.date===b.date&&a.cadence===b.cadence;
function validateAccounts(r,accounts,fail){
 const lookup=transferEvidenceLookups(accounts||[],[]);
 if(r.accountId!=null&&!lookup.accountFor({accountId:r.accountId}))fail("Cuenta de origen no confirmada");
 if(r.section==="transferencia"&&!lookup.accountFor({accountId:r.toAccountId}))fail("Cuenta de destino no confirmada");
}
export function addAssistedMetadata(model,transfers,templates,allEntries,fail=failDefault) {
 const prior=normalizeAssistedMetadata(model.settings?.assistedPlanning,fail)||blank();
 const next={version:1,transfers:{...prior.transfers},templates:{...prior.templates}};
 for(const raw of transfers){
  const {creationId,name,amount,section,accountId,toAccountId,dueDate}=raw;
  const record={name,amount,section,accountId,toAccountId,dueDate,category:null};
  if(!ID.test(creationId)||!transferValid(record))fail("Transferencia prevista no válida");
  validateAccounts(record,model.accounts,fail);
  const saved=next.transfers[creationId];
  if(saved){if(!sameTransfer(saved,record))fail("La transferencia de este borrador cambió después de guardarse");continue;}
  next.transfers[creationId]=record;
 }
 if(!Array.isArray(templates)||templates.length>240)fail("Plantillas no válidas");
 for(const input of templates){
   const {id,name,amount,section,accountId,toAccountId,date,cadence,category}=input||{};
   const record={name,amount,section,accountId:accountId??null,toAccountId:toAccountId??null,date,cadence,category:category??null};
   if(!ID.test(id)||!templateValid(record)||!allEntries.some(e=>e.creationId===occurrenceFor(id,e.dueDate)&&same(e,record)))fail("La plantilla necesita una partida aprobada con la misma identidad");
   validateAccounts(record,model.accounts,fail);
   const saved=next.templates[id];
   if(saved){if(saved.deleted||!sameTemplate(saved,record))fail("Esta plantilla cambió o fue retirada. Copia la fila para crear otra regla.");continue;}
   next.templates[id]=record;
 }
 return normalizeAssistedMetadata(next,fail);
}
export function retireAssistedRecord(raw,kind,id,fail=failDefault){
 const metadata=normalizeAssistedMetadata(raw,fail);
 if(!metadata||!["transfers","templates"].includes(kind)||!ID.test(id||"")||!metadata[kind][id])fail("Partida o plantilla no encontrada");
 const next={...metadata,[kind]:{...metadata[kind],[id]:{...metadata[kind][id],deleted:true}}};
 return next;
}
function recordedPairs(accounts,txns){
 const lookup=transferEvidenceLookups(accounts||[],txns||[]);
 return [...transferEvidenceGroups(txns||[],isTransfer).values()].map(legs=>verifiedTransferPair(legs,{...lookup,validDate:dateOk})).filter(Boolean);
}
const linkEntries=r=>Object.entries(r.links||{}).filter(([,event])=>event.revoked!==true);
const sameLink=(e,p)=>e.invalidated!==true&&e.outId===p.out.id&&e.inId===p.inn.id&&ID.test(e.outCreationId||"")&&e.outCreationId===p.out.creationId&&ID.test(e.inCreationId||"")&&e.inCreationId===p.inn.creationId&&e.cents===p.amount&&e.date===p.out.date&&e.accountId===p.a.id&&e.toAccountId===p.b.id;
export function projectAssistedTransfers(raw,accounts,txns,today){
 const metadata=readAssistedMetadata(raw);if(!metadata)return {rows:[],pending:[],unavailable:true};
 const pairs=recordedPairs(accounts,txns),claims=new Map(),lookup=transferEvidenceLookups(accounts||[],[]);
 for(const [id,r] of Object.entries(metadata.transfers)){if(r.deleted)continue;for(const [,e] of linkEntries(r)){const key=e.outId+":"+e.inId,set=claims.get(key)||new Set();set.add(id);claims.set(key,set);}}
 const rows=Object.entries(metadata.transfers).filter(([,r])=>!r.deleted).map(([id,r])=>{
  const a=lookup.accountFor({accountId:r.accountId}),b=lookup.accountFor({accountId:r.toAccountId}),links=linkEntries(r);
  const unique=new Set(links.map(([,e])=>e.outId+":"+e.inId));let uncertain=!a||!b||unique.size>1;
  for(const [,e] of links)if(claims.get(e.outId+":"+e.inId)?.size!==1||!pairs.some(p=>sameLink(e,p)&&p.out.date<=today&&p.amount===cents(r.amount)&&p.a.id===r.accountId&&p.b.id===r.toAccountId))uncertain=true;
  const sourceLiquid=["banco","efectivo"].includes(a?.kind),destinationLiquid=["banco","efectivo"].includes(b?.kind);
  const possibleRecorded=!links.length&&pairs.some(p=>p.a.id===r.accountId&&p.b.id===r.toAccountId&&p.amount===cents(r.amount)&&p.out.date<=today&&Math.abs(Date.parse(p.out.date)-Date.parse(r.dueDate))<=45*86400000);
  return {id,creationId:id,...r,paid:links.length>0&&!uncertain,uncertain,possibleRecorded,liquidDelta:!a||!b||uncertain?null:(Number(destinationLiquid)-Number(sourceLiquid))*r.amount,sourceName:a?.name??"Origen por confirmar",destinationName:b?.name??"Destino por confirmar",
   liquidBoundary:!a||!b||["banco","efectivo"].includes(a.kind)!==["banco","efectivo"].includes(b.kind)};
 }).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.id.localeCompare(b.id));
 return {rows,pending:rows.filter(r=>!r.paid),unavailable:false};
}
export function candidateTransferPairs(record,model,today,{strictAmount=true}={}){
 const data=readAssistedMetadata(model.settings?.assistedPlanning);if(!data)return [];
 const used=new Set(Object.values(data.transfers).filter(r=>!r.deleted).flatMap(r=>linkEntries(r).map(([,e])=>e.outId+":"+e.inId)));
 return recordedPairs(model.accounts,model.txns).filter(p=>p.a.id===record.accountId&&p.b.id===record.toAccountId&&(!strictAmount||p.amount===cents(record.amount))&&p.out.date<=today&&!used.has(p.out.id+":"+p.inn.id));
}
export function linkAssistedTransfer(model,request,today,makeId,fail=failDefault){
 const {id,outId,inId,date,amount}=request||{},metadata=normalizeAssistedMetadata(model.settings?.assistedPlanning,fail);
 const r=metadata?.transfers?.[id];if(!r||r.deleted||!validId(outId)||!validId(inId)||!dateOk(date)||cents(amount)==null)fail("Transferencia prevista no disponible");
 const rows=projectAssistedTransfers(metadata,model.accounts,model.txns,today).rows;
 const current=rows.find(row=>row.id===id);
 if(current?.paid&&linkEntries(r).some(([,e])=>e.outId===outId&&e.inId===inId))return metadata;
 if(current?.paid||current?.uncertain||linkEntries(r).length)fail("Revisa primero el vínculo de transferencia existente");
 const pair=candidateTransferPairs(r,model,today).find(p=>p.out.id===outId&&p.inn.id===inId);
 if(!pair||pair.out.date!==date||pair.amount!==cents(amount)||!ID.test(pair.out.creationId||"")||!ID.test(pair.inn.creationId||""))fail("Las dos patas registradas no coinciden o cambiaron");
 const operation=makeId();if(!ID.test(operation)||r.links?.[operation])fail("Identidad de vínculo no válida");
 const event={outId,inId,outCreationId:ID.test(pair.out.creationId||"")?pair.out.creationId:null,inCreationId:ID.test(pair.inn.creationId||"")?pair.inn.creationId:null,cents:pair.amount,date,accountId:r.accountId,toAccountId:r.toAccountId};
 return {...metadata,transfers:{...metadata.transfers,[id]:{...r,links:{...r.links,[operation]:event}}}};
}
export function unlinkAssistedTransfer(raw,id,operation,expectedOutId,expectedInId,fail=failDefault){
 const metadata=normalizeAssistedMetadata(raw,fail),r=metadata?.transfers?.[id],event=r?.links?.[operation];
 if(!event||event.outId!==expectedOutId||event.inId!==expectedInId)fail("Cambió el vínculo de transferencia");
 return {...metadata,transfers:{...metadata.transfers,[id]:{...r,links:{...r.links,[operation]:{...event,revoked:true}}}}};
}
export function invalidateAssistedTransferLinks(raw,ids){
 const metadata=readAssistedMetadata(raw);if(!metadata||raw==null)return raw;
 const affected=new Set(ids.map(String));let changed=false;
 const transfers=Object.fromEntries(Object.entries(metadata.transfers).map(([id,r])=>{
  if(!Object.values(r.links||{}).some(e=>e.invalidated!==true&&(affected.has(String(e.outId))||affected.has(String(e.inId)))))return [id,r];
  changed=true;return [id,{...r,links:Object.fromEntries(Object.entries(r.links).map(([op,e])=>[op,affected.has(String(e.outId))||affected.has(String(e.inId))?{...e,invalidated:true}:e]))}];
 }));
 return changed?{...metadata,transfers}:raw;
}
export function remapAssistedMetadata(raw,key,moves){
 const metadata=readAssistedMetadata(raw);if(!metadata||!moves.size)return raw;
 const mapField=(o,fields)=>{let next=o;for(const field of fields)if(moves.has(String(o[field])))next={...next,[field]:moves.get(String(o[field]))};return next;};
 const remap=r=>{
  let next=key==="accounts"?mapField(r,["accountId","toAccountId"]):r;
  if(r.links)next={...next,links:Object.fromEntries(Object.entries(r.links).map(([id,e])=>[id,mapField(e,key==="accounts"?["accountId","toAccountId"]:["outId","inId"])]))};
  return next;
 };
 return {...metadata,transfers:Object.fromEntries(Object.entries(metadata.transfers).map(([id,r])=>[id,remap(r)])),templates:Object.fromEntries(Object.entries(metadata.templates).map(([id,r])=>[id,key==="accounts"?remap(r):r]))};
}

/** Metadata is independent of the old plan list; older devices may omit it.
 * The only way to retire a record or link is its explicit tombstone. */
export function mergeAssistedMetadata(base,local,remote,sameValue){
 const [b,l,r]=[base,local,remote].map(value=>normalizeAssistedMetadata(value));
 if(!b&&!l&&!r)return null;
 const transfer=(b,l,r)=>{
   const row=mergeEvidenceRow(b,l,r,sameValue,{refs:["accountId","toAccountId"],flags:["deleted"],nested:["links"]});
   const links=mergeEvidenceMap(b?.links,l?.links,r?.links,(b,l,r)=>mergeEvidenceRow(b,l,r,sameValue,{refs:["outId","inId","accountId","toAccountId"],flags:["revoked","invalidated"]}));
   return Object.keys(links).length?{...row,links}:row;
 };
 const templates=mergeEvidenceMap(b?.templates,l?.templates,r?.templates,(b,l,r)=>mergeEvidenceRow(b,l,r,sameValue,{refs:["accountId","toAccountId"],flags:["deleted"]}));
 return normalizeAssistedMetadata({version:1,transfers:mergeEvidenceMap(b?.transfers,l?.transfers,r?.transfers,transfer),templates});
}

/** Transferencias y plantillas previstas (no retiradas) que usan una cuenta.
 * Borrar esa cuenta dejaría el previsto apuntando a un id que la siguiente
 * cuenta nueva puede recibir. */
export function assistedRecordsUsingAccount(raw,accountId){
 if(!raw||typeof raw!=="object")return 0;
 const id=Number(accountId);
 return [...Object.values(raw.transfers||{}),...Object.values(raw.templates||{})]
  .filter(r=>r&&!r.deleted&&(r.accountId===id||r.toAccountId===id)).length;
}

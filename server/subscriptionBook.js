/** Versioned subscription metadata; no writes to the actual ledger or cloud.
 * Stable global creation identities are keys, never numeric account IDs.
 * Validate exact stored inputs; unknown schema or malformed evidence fails.
 */
import { subscriptionScheduleError } from "./subscriptionSchedule.js";
import { validDate } from "../src/financialMap.js";

export const SUBSCRIPTION_BOOK_KEY="subscriptionsV1";
// Bound metadata before copying/merging it alongside the rest of a household.
export const SUBSCRIPTION_BOOK_MAX_CHARS=250_000;
const ID=/^[a-f0-9]{32}$/;
const has=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!=null&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const keysOnly=(o,allowed)=>plain(o)&&Object.keys(o).every(k=>allowed.includes(k));
const date=v=>validDate(v)&&v>="1900-01-01"&&v<="9998-12-31";
// PostgreSQL JSONB accepts Unicode scalars, not NUL or isolated UTF-16
// surrogates. Count code points consistently with PostgreSQL char_length.
const label=(v,max)=>{
  if(typeof v!=="string"||v!==v.trim())return false;
  const chars=Array.from(v);
  return chars.length>0&&chars.length<=max&&chars.every(c=>{const n=c.codePointAt(0);return n!==0&&!(n>=0xd800&&n<=0xdfff);});
};
const optionalLabel=(v,max)=>v===undefined||v===null||label(v,max);
const scheduleKeys=["creationId","currency","anchorDate","intervalUnit","intervalCount","calendarPolicy","cancelAt","trialUntil","pauses","terms"];
const contractKeys=[...scheduleKeys,"name","provider","notes","category","accountCreationId","priority","archivedAt"];
const failDefault=message=>{throw new Error(message);};

export function normalizeSubscriptionBook(value,fail=failDefault) {
  const reject=why=>{const message="Suscripciones: "+why;fail(message);throw new Error(message);};
  if(!keysOnly(value,["version","contracts"])||value.version!==1||!plain(value.contracts))reject("versión o libro no válidos");
  if(Object.keys(value.contracts).length>200)reject("demasiados contratos");
  for(const [id,c] of Object.entries(value.contracts)){
    if(!ID.test(id)||!keysOnly(c,contractKeys)||c.creationId!==id)reject("identidad o campos no válidos");
    const why=subscriptionScheduleError(c);if(why)reject(why);
    if(!label(c.name,100)||!optionalLabel(c.provider,100)||!optionalLabel(c.notes,500)||!optionalLabel(c.category,100))reject("nombre o texto no válido");
    if(c.accountCreationId!==undefined&&c.accountCreationId!==null&&(typeof c.accountCreationId!=="string"||!ID.test(c.accountCreationId)))reject("referencia de cuenta no válida");
    if(c.priority!==undefined&&!["esencial","opcional"].includes(c.priority))reject("prioridad no válida");
    if(c.archivedAt!=null&&(!date(c.archivedAt)||!c.cancelAt||c.archivedAt<c.cancelAt))reject("no se archiva un contrato aún activo");
    if(c.terms.some(t=>!keysOnly(t,["effectiveFrom","amountMinor"]))||c.pauses.some(p=>!keysOnly(p,["from","until"])))reject("campos de términos o pausa no válidos");
  }
  // Never let a large book consume an entire local backup/sync payload.
  // Reject explicitly; the previous value stays intact.
  if(JSON.stringify(value).length>SUBSCRIPTION_BOOK_MAX_CHARS)reject("el libro supera el límite de almacenamiento");
  // Preserve exact valid metadata; do not normalize away any evidence.
  return structuredClone(value);
}

export function readSubscriptionBook(settings) {
  if(!plain(settings))return {ok:false,reason:"ajustes-invalidos"};
  if(!has(settings,SUBSCRIPTION_BOOK_KEY))return {ok:true,absent:true,book:{version:1,contracts:{}}};
  try{return {ok:true,absent:false,book:normalizeSubscriptionBook(settings[SUBSCRIPTION_BOOK_KEY])};}
  catch(error){return {ok:false,reason:error instanceof Error?error.message:"libro-invalido"};}
}

export function addSubscription(book,contract) {
  const old=normalizeSubscriptionBook(book);
  if(!contract||typeof contract.creationId!=="string"||!ID.test(contract.creationId)||has(old.contracts,contract.creationId))throw new Error("Suscripciones: identidad repetida o no válida");
  return normalizeSubscriptionBook({...old,contracts:{...old.contracts,[contract.creationId]:contract}});
}

export function appendSubscriptionPrice(book,id,term,today) {
  const next=normalizeSubscriptionBook(book),contract=next.contracts[id];
  if(typeof id!=="string"||!ID.test(id)||!has(next.contracts,id)||!date(today)||!plain(term)||!date(term.effectiveFrom)||term.effectiveFrom<today||
    contract.terms.some(t=>t.effectiveFrom>=term.effectiveFrom))throw new Error("Suscripciones: el nuevo precio debe ser posterior y no retroactivo");
  contract.terms.push(term);
  return normalizeSubscriptionBook(next);
}

/** Guard replacement of a household by a stale backup. Metadata may change,
 * but a missing record, changed calendar identity or missing previous price
 * would erase the basis for historical occurrences. More complex restore
 * operations must have their own explicit preview and recovery contract. */
export function assertSubscriptionBookPreserved(previousSettings,nextSettings) {
  const before=readSubscriptionBook(previousSettings),after=readSubscriptionBook(nextSettings);
  if(!before.ok||!after.ok)throw new Error("Suscripciones: hay evidencia ilegible; no se reemplazaron los datos.");
  for(const [id,c] of Object.entries(before.book.contracts)){
    const n=after.book.contracts[id];
    if(!n)throw new Error("Suscripciones: el modelo nuevo omite contratos guardados. No se reemplazaron los datos.");
    if(["anchorDate","calendarPolicy","currency","intervalUnit","intervalCount"].some(k=>n[k]!==c[k])||
      c.terms.some((term,i)=>n.terms[i]?.effectiveFrom!==term.effectiveFrom||n.terms[i]?.amountMinor!==term.amountMinor)||
      c.pauses.some((pause,i)=>n.pauses[i]?.from!==pause.from||n.pauses[i]?.until!==pause.until)||
      (c.cancelAt!=null&&n.cancelAt!==c.cancelAt)||
      (c.trialUntil??null)!==(n.trialUntil??null)||
      (c.archivedAt!=null&&n.archivedAt!==c.archivedAt))
      throw new Error("Suscripciones: el modelo nuevo cambia evidencia histórica. No se reemplazaron los datos.");
  }
}

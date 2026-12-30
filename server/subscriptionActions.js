/** Explicit metadata-only operations. No financial transactions are created or
 * modified. All edits operate on current persisted evidence; a stale editor
 * cannot overwrite another device's changed contract. No hard deletion. */
import { readSubscriptionBook, addSubscription, appendSubscriptionPrice, normalizeSubscriptionBook, assertSubscriptionBookPreserved, SUBSCRIPTION_BOOK_KEY } from "./subscriptionBook.js";
import { validDate } from "../src/financialMap.js";

const ID=/^[a-f0-9]{32}$/;
const plain=o=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
const only=(o,keys)=>plain(o)&&Object.keys(o).every(k=>keys.includes(k));
const canonical=v=>Array.isArray(v)?v.map(canonical):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const date=v=>validDate(v)&&v>="1900-01-01"&&v<="9998-12-31";
const stop=message=>{throw new Error("Suscripciones: "+message);};
function accountReference(model,id){
  if(id==null)return;
  if(typeof id!=="string"||!ID.test(id)||!(Array.isArray(model.accounts))||model.accounts.filter(a=>typeof a.creationId==="string"&&a.creationId.toLowerCase()===id).length!==1||!model.accounts.some(a=>a.creationId===id))stop("elige una cuenta con identidad confirmada.");
}
function referenceChanged(model,previous,next){
  if(next.accountCreationId!==previous?.accountCreationId)accountReference(model,next.accountCreationId);
}

/** Return a validated replacement book, or no change for exact retried action.
 * Only metadata is returned. Runtime must save it atomically. */
export function applySubscriptionAction(model,body,today) {
  if(!date(today)||!plain(body)||typeof body.action!=="string")stop("solicitud inválida.");
  const read=readSubscriptionBook(model?.settings);
  if(!read.ok)stop("el libro necesita revisión; no se modificó.");
  const {book}=read;
  if(body.action==="create"){
    if(!only(body,["action","contract"]))stop("campos de alta no válidos.");
    const c=body.contract;
    if(!plain(c)||typeof c.creationId!=="string"||!ID.test(c.creationId))stop("identidad no válida.");
    const current=book.contracts[c.creationId];
    if(current){
      if(same(current,c))return {book,changed:false};
      stop("la identidad ya existe con otro contenido.");
    }
    if(c.cancelAt!=null||c.archivedAt!=null||!Array.isArray(c.pauses)||c.pauses.length)stop("un contrato nuevo no puede estar cancelado, archivado o pausado.");
    // Start tracking at or after today, or explicitly capture the initial known
    // price on a past cycle. Do not infer price from transactions or defaults.
    if(!Array.isArray(c.terms)||c.terms.length!==1||c.terms[0].effectiveFrom!==today)stop("el precio inicial debe corresponder a hoy.");
    referenceChanged(model,undefined,c);
    return {book:addSubscription(book,c),changed:true};
  }
  const permitted={price:["term"],metadata:["patch"],pause:["pause"],cancel:["cancelAt"],archive:["archivedAt"]};
  if(!Object.hasOwn(permitted,body.action)||!only(body,["action","id","expected",...permitted[body.action]])||typeof body.id!=="string"||!ID.test(body.id))stop("acción o identidad no válidas.");
  const current=book.contracts[body.id];
  if(!current)stop("no se encontró el contrato.");
  if(!plain(body.expected)||body.expected.creationId!==body.id)stop("falta la versión revisada del contrato.");
  // Exact replays are harmless, even after another metadata edit; never
  // overwrite the later value. A conflicting replay is still rejected.
  if(body.action==="price"&&current.terms.some(t=>same(t,body.term)))return {book,changed:false};
  if(body.action==="pause"&&current.pauses.some(p=>same(p,body.pause)))return {book,changed:false};
  if(body.action==="cancel"&&current.cancelAt!==null&&current.cancelAt!==undefined&&current.cancelAt===body.cancelAt)return {book,changed:false};
  if(body.action==="archive"&&current.archivedAt!=null&&current.archivedAt===body.archivedAt)return {book,changed:false};
  if(!same(current,body.expected))stop("el contrato cambió desde que lo abriste; revisa la versión actual.");
  if(current.archivedAt!=null)stop("el contrato está archivado.");
  let next=normalizeSubscriptionBook(book),c=next.contracts[body.id];
  switch(body.action){
    case "price":
      if(c.cancelAt!=null&&body.term?.effectiveFrom>=c.cancelAt)stop("el precio empieza después de la cancelación.");
      next=appendSubscriptionPrice(book,body.id,body.term,today);break;
    case "metadata":
      if(!only(body.patch,["name","provider","notes","category","priority","accountCreationId"])||!Object.keys(body.patch).length)stop("metadatos no válidos.");
      Object.assign(c,body.patch);referenceChanged(model,current,c);break;
    case "pause":
      if(!only(body.pause,["from","until"])||!date(body.pause.from)||!date(body.pause.until)||body.pause.from<today||body.pause.from<c.anchorDate||body.pause.until<=body.pause.from||(c.cancelAt!=null&&body.pause.until>c.cancelAt))stop("elige una pausa futura con inicio y fin válidos.");
      // Append only: existing pauses are historical evidence, not editable.
      if(c.pauses.length&&(c.pauses.at(-1).until===null||body.pause.from<c.pauses.at(-1).until))stop("la pausa se solapa o precede una pausa guardada.");
      c.pauses.push(body.pause);break;
    case "cancel":
      if(c.cancelAt!=null||!date(body.cancelAt)||body.cancelAt<today||body.cancelAt<c.anchorDate)stop("la cancelación debe ser futura y no puede reemplazar una anterior.");
      c.cancelAt=body.cancelAt;break;
    case "archive":
      if(!c.cancelAt||!date(body.archivedAt)||body.archivedAt!==today||body.archivedAt<c.cancelAt)stop("archiva solo después de la fecha efectiva de cancelación.");
      c.archivedAt=body.archivedAt;break;
  }
  next=normalizeSubscriptionBook(next);
  assertSubscriptionBookPreserved(model.settings,{...model.settings,[SUBSCRIPTION_BOOK_KEY]:next});
  return {book:next,changed:!same(book,next)};
}

/** Personal labels only: no credentials, financial amounts or independent card balances. */
import { transferEvidenceLookups } from "../src/transferEvidence.js";
const empty = () => ({ version: 1, institutions: [], assignments: [], cards: [] });
const bad = message => { const error = new Error(message); error.status = 400; throw error; };
const object = v => v != null && typeof v === "object" && !Array.isArray(v);
const fields = (v, allowed) => object(v) && Object.keys(v).length === allowed.length && allowed.every(k => Object.hasOwn(v, k));
const id = v => {
  if (typeof v !== "string" || !/^(?:[A-Za-z][A-Za-z0-9_-]{0,79}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(v))
    bad("Identificador del mapa bancario no válido");
  // Identifiers are opaque labels, not account or card numbers.
  const withoutUuid=v.replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/ig,"");
  if (/\d{13,}/.test(v) || (withoutUuid.match(/\d/g)||[]).length>=12) bad("Usa un identificador sin números de tarjeta");
  return v;
};
const name = (v, card = false) => {
  if (typeof v !== "string") bad("Pon un nombre o alias");
  const result = v.trim().normalize("NFKC");
  const digits = (result.match(/\p{Nd}/gu) || []).length;
  const credential = /\b(?:cvv2?|cvc2?|pin|security code|c[oó]digo de seguridad)\b/i.test(result) && digits > 0;
  if (card && (digits >= 4 || credential)) bad("No guardes números ni últimos cuatro de la tarjeta, CVV ni PIN. Usa solo un nombre.");
  if (!result || result.length > 80 || !/\p{L}/u.test(result) || /[\p{Cc}\p{Cf}]/u.test(result))
    bad("Usa un nombre o alias de 1 a 80 caracteres");
  if (digits >= 12 || credential)
    bad("No guardes números de tarjeta, CVV ni PIN. Usa solo un alias.");
  return result;
};
const accountId = v => {
  if (!Number.isSafeInteger(v) || v <= 0) bad("Cuenta del mapa bancario no válida");
  return v;
};
const rows = (values, label, normalize, key) => {
  if (!Array.isArray(values) || values.length > 5000) bad(`Lista de ${label} no válida`);
  const result = values.map(normalize), seen = new Set();
  for (const row of result) {
    if (seen.has(row[key])) bad(`Hay ${label} duplicadas en el mapa bancario`);
    seen.add(row[key]);
  }
  return result.sort((a,b) => typeof a[key] === "number" ? a[key]-b[key] : a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);
};

export function normalizeBankDirectory(value, accounts) {
  if (value === undefined || value === null) return empty();
  if (!fields(value, ["version","institutions","assignments","cards"]) || value.version !== 1) bad("Versión o campos del mapa bancario no válidos");
  const institutions = rows(value.institutions, "instituciones", row => {
    if (!fields(row, ["id","name"])) bad("Institución no válida");
    return { id:id(row.id), name:name(row.name) };
  }, "id");
  const known = new Set(institutions.map(row => row.id));
  const assignments = rows(value.assignments, "asignaciones", row => {
    if (!fields(row, ["accountId","institutionId"]) || !known.has(row.institutionId)) bad("Selecciona una institución que exista");
    return { accountId:accountId(row.accountId), institutionId:id(row.institutionId) };
  }, "accountId");
  const cards = rows(value.cards, "tarjetas", row => {
    if (!fields(row, ["id","name","accountId"])) bad("Tarjeta no válida. Guarda solo su alias y la cuenta.");
    return { id:id(row.id), name:name(row.name,true), accountId:accountId(row.accountId) };
  }, "id");
  if (accounts !== undefined) {
    const existing = new Set(accounts.map(row => row.id));
    if ([...assignments,...cards].some(row => !existing.has(row.accountId))) bad("Una cuenta del mapa ya no existe");
  }
  return { version:1, institutions, assignments, cards };
}
export const bankDirectorySignature = value => JSON.stringify(normalizeBankDirectory(value));
export function saveBankDirectory(current, body, accounts) {
  if (!body || typeof body.expected !== "string" || !Object.hasOwn(body,"directory") || body.directory == null) bad("Faltan los datos del mapa bancario");
  if (body.expected !== bankDirectorySignature(current)) {
    const error = new Error("El mapa bancario cambió en otro lugar. Actualiza antes de volver a guardar.");
    error.status = 409; throw error;
  }
  const next=normalizeBankDirectory(body.directory, accounts);
  if(accounts!==undefined){
    const before=normalizeBankDirectory(current),lookup=transferEvidenceLookups(accounts,[]);
    const oldAssignments=new Map(before.assignments.map(row=>[row.accountId,row]));
    const oldCards=new Map(before.cards.map(row=>[row.id,row]));
    const changed=(old,row)=>!old||JSON.stringify(old)!==JSON.stringify(row);
    const unsafe=(old,row)=>changed(old,row)&&!lookup.accountFor({accountId:row.accountId});
    // Existing metadata stays available for repair. A new or changed link
    // must not target an account with a repeated numeric/typed identity.
    if(next.assignments.some(row=>unsafe(oldAssignments.get(row.accountId),row))||
      next.cards.some(row=>unsafe(oldCards.get(row.id),row)))bad("Confirma la identidad de la cuenta antes de cambiar su institución o alias de tarjeta");
  }
  return next;
}
export function unlinkBankDirectoryAccount(value, accountId) {
  const dir = normalizeBankDirectory(value);
  return { ...dir, assignments:dir.assignments.filter(row=>row.accountId!==accountId), cards:dir.cards.filter(row=>row.accountId!==accountId) };
}
export function remapBankDirectoryAccounts(value, moves) {
  const dir = normalizeBankDirectory(value);
  const remap = row => ({...row,accountId:moves.get(String(row.accountId)) ?? row.accountId});
  return normalizeBankDirectory({...dir,assignments:dir.assignments.map(remap),cards:dir.cards.map(remap)});
}

/** Independently created opaque IDs can collide even offline; retain both and
 * remap incoming references before resolving edits by stable identity. */
export function mergeBankDirectory(base, local, remote) {
  const b=normalizeBankDirectory(base), l=normalizeBankDirectory(local), r=normalizeBankDirectory(remote);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const collisions=(before,here,there)=>{
    const known=new Set(before.map(x=>x.id)), local=new Map(here.map(x=>[x.id,x])), used=new Set([...before,...here,...there].map(x=>x.id)), moves=new Map();
    // Generate a new opaque identity instead of appending to the source ID:
    // a valid source label near the digit/length limit could otherwise turn
    // into a forbidden card-number-like identifier and block the whole sync.
    let n=1;
    for (const row of there) if (!known.has(row.id) && local.has(row.id) && !same(local.get(row.id),row)) {
      let next; do { next=`remote-${n++}`; } while(used.has(next));
      used.add(next); moves.set(row.id,next);
    }
    return moves;
  };
  const institutions=collisions(b.institutions,l.institutions,r.institutions);
  const cards=collisions(b.cards,l.cards,r.cards);
  r.institutions=r.institutions.map(row=>({...row,id:institutions.get(row.id)??row.id}));
  r.assignments=r.assignments.map(row=>({...row,institutionId:institutions.get(row.institutionId)??row.institutionId}));
  r.cards=r.cards.map(row=>({...row,id:cards.get(row.id)??row.id}));
  let conflict=false;
  const mergeRows=(key,identity,fields,preferRemote)=>{
    const maps=[b,l,r].map(d=>new Map(d[key].map(row=>[row[identity],row])));
    const ids=new Set([...maps[1].keys(),...maps[2].keys()]);
    const out=[];
    for (const id of ids) {
      const [old,mine,theirs]=maps.map(m=>m.get(id));
      if (same(mine,theirs)) { if(mine)out.push(mine); continue; }
      if (same(mine,old)) { if(theirs)out.push(theirs); continue; }
      if (same(theirs,old)) { if(mine)out.push(mine); continue; }
      // Concurrent remove/edit: retain the changed item rather than silently lose it.
      if (!mine || !theirs) { out.push(mine||theirs); continue; }
      const row={[identity]:id};
      for (const field of fields) {
        if (same(mine[field],theirs[field]) || same(theirs[field],old?.[field])) row[field]=mine[field];
        else if (same(mine[field],old?.[field])) row[field]=theirs[field];
        else { conflict=true; row[field]=(preferRemote?theirs:mine)[field]; }
      }
      out.push(row);
    }
    return out;
  };
  const build=preferRemote=>{
    const result={version:1,institutions:mergeRows("institutions","id",["name"],preferRemote),assignments:mergeRows("assignments","accountId",["institutionId"],preferRemote),cards:mergeRows("cards","id",["name","accountId"],preferRemote)};
    // Preserve an institution if a concurrent assignment survives its deletion.
    const available=new Map([...r.institutions,...l.institutions].map(row=>[row.id,row]));
    for(const row of result.assignments) if(!result.institutions.some(i=>i.id===row.institutionId)) {
      const parent=available.get(row.institutionId); if(parent)result.institutions.push(parent);
    }
    return normalizeBankDirectory(result);
  };
  const directory=build(false);
  return {directory, alternate:conflict?build(true):null};
}

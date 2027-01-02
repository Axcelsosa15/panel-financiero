/** Shared validation of a recorded transfer: no inferred matching or edits.
 * Callers provide their account and transaction identity indexes; every
 * consumer requires the same positive, exact-cent, two-leg evidence.
 */
export function exactTransferCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const scaled = value * 100, rounded = Math.round(scaled);
  return Number.isSafeInteger(rounded) && Math.abs(scaled-rounded) <= 1e-5 ? rounded || 0 : null;
}
const validId = value => Number.isSafeInteger(value) && value > 0;
// Numeric-looking strings only contaminate the identity they resemble; they
// are never upgraded to valid IDs. Objects/arrays are not coerced at all.
export function transferIdentityKey(value) {
  if(typeof value!=="number"&&typeof value!=="string")return null;
  const number=Number(value);
  return validId(number)?String(number):String(value);
}

export function verifiedTransferPair(legs, { accountFor, duplicateTxn, validDate }) {
  if (legs.length !== 2) return null;
  const out = legs.find(t => t.transferLeg === "out"), inn = legs.find(t => t.transferLeg === "in");
  if (!out || !inn || out.section !== "transferencia" || inn.section !== "transferencia"
    || !validId(out.transferGroupId) || out.transferGroupId !== inn.transferGroupId
    || legs.some(t=>t.transfer_group_id!=null&&t.transfer_group_id!==t.transferGroupId)
    || !validId(out.id) || !validId(inn.id) || out.id === inn.id || duplicateTxn(out) || duplicateTxn(inn)) return null;
  const a = accountFor(out), b = accountFor(inn), amount = exactTransferCents(out.amount);
  if (!a || !b || a.identityUncertain===true || b.identityUncertain===true || !validId(a.id) || !validId(b.id) || a.id === b.id
    || amount == null || amount <= 0 || amount !== exactTransferCents(inn.amount)
    || !validDate(out.date) || out.date !== inn.date) return null;
  return { out, inn, a, b, amount };
}

/** Creation IDs are optional on old rows. Repeated immutable identities
 * invalidate evidence without deleting or identifying either original row.
 * Hex case aliases count only for ambiguity, never upgrade a legacy value. */
export function duplicateCreationIdentity(txns) {
  const key=t=>typeof t?.creationId==="string"&&/^[a-f0-9]{32}$/i.test(t.creationId)?t.creationId.toLowerCase():null;
  const counts=new Map();
  for(const txn of txns){const id=key(txn);if(id!=null)counts.set(id,(counts.get(id)||0)+1);}
  return txn=>{const id=key(txn);return id!=null&&counts.get(id)>1;};
}

/** Same numeric/string identity index used by Mapa financiero and Mapa bancario.
 * A duplicate ID or a mismatched typed reference is not verified evidence. */
export function transferEvidenceLookups(accounts, txns) {
  const keyOf = transferIdentityKey;
  const duplicateCreation=duplicateCreationIdentity(txns);
  const duplicateAccountCreation=duplicateCreationIdentity(accounts);
  const accountIndex = new Map(), duplicateAccounts = new Set(), txnCounts = new Map();
  for (const account of accounts) {
    const key = keyOf(account?.id);
    if (key == null || accountIndex.has(key)) duplicateAccounts.add(key);
    else accountIndex.set(key, account);
  }
  for (const txn of txns) {
    const key = keyOf(txn?.id);
    txnCounts.set(key,(txnCounts.get(key)||0)+1);
  }
  return {
    accountFor(txn) {
      const key=keyOf(txn?.accountId), row=accountIndex.get(key);
      return row && validId(row.id) && row.id===txn?.accountId && !duplicateAccounts.has(key) && row.identityUncertain!==true && !duplicateAccountCreation(row) ? row : null;
    },
    duplicateTxn(txn) {
      const key=keyOf(txn?.id);
      return !validId(txn?.id) || key==null || txnCounts.get(key)!==1 || duplicateCreation(txn);
    },
  };
}

/** Every orphan remains a distinct review item. Numeric and string aliases
 * of a group are considered together; the strict pair predicate then rejects
 * malformed or extra legs instead of certifying a partial group. */
export function transferEvidenceGroups(txns, isTransfer) {
  // Connect all references before grouping rows. A contradictory alias can
  // contaminate both identities; keep one review group, never count a leg twice.
  const parents=new Map(),entries=[];
  function root(key){
    if(!parents.has(key))parents.set(key,key);
    let r=key;while(parents.get(r)!==r)r=parents.get(r);
    while(parents.get(key)!==key){const next=parents.get(key);parents.set(key,r);key=next;}
    return r;
  }
  txns.forEach((txn,i)=>{
    if(!isTransfer(txn)&&txn.transfer_group_id==null)return;
    const refs=[...new Set([txn.transferGroupId,txn.transfer_group_id].map(transferIdentityKey).filter(id=>id!=null))];
    if(refs.length>1){const a=root(refs[0]),b=root(refs[1]);if(a!==b)parents.set(b,a);}
    entries.push([txn,refs[0]??null,i]);
  });
  const groups=new Map();
  for(const [txn,ref,i] of entries){
    const key=ref==null?"orphan:"+i:"group:"+root(ref);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(txn);
  }
  return groups;
}

/** Removal verifies identity, not balance evidence: an incomplete but
 * unambiguous two-leg transfer can still be explicitly removed in Cuentas. */
export function transferDeletionPairIdentity(legs, id, lookup) {
  const out = legs.find(t=>t.transferLeg==="out"), inn = legs.find(t=>t.transferLeg==="in");
  return validId(id) && legs.length===2 && out!=null && inn!=null && out.id!==inn.id &&
    legs.every(t=>t.section==="transferencia" && t.transferGroupId===id &&
      (t.transfer_group_id==null || t.transfer_group_id===id) && validId(t.id) && !lookup.duplicateTxn(t));
}

/** Resolve exact IDs before deletion. Aliases connect every potentially
 * related row, so a reused id cannot delete only a misleading subset either.
 * A single explicitly identified orphan is removable; never infer a partner.
 * @param {{ groupId?: number|string, txn?: { transferGroupId?: number|string } }} selection
 */
export function transferDeletionIds(txns, selection = {}, fail) {
  const { groupId, txn } = selection;
  const rows = (Array.isArray(txns) ? txns : []).filter(Boolean);
  const id = txn ? txn.transferGroupId : Number(groupId);
  if (!txn && !validId(id)) return [];
  const wanted = transferIdentityKey(id);
  const groups = transferEvidenceGroups(rows,transferRelated);
  const legs = [...groups.values()].find(parts=>txn ? parts.includes(txn) : parts.some(t=>
    [t.transferGroupId,t.transfer_group_id].some(ref=>ref!=null && transferIdentityKey(ref)===wanted)));
  if (!legs) return [];
  return deletionIdsForLegs(legs,id,txn,transferEvidenceLookups([],rows),fail);
}

function deletionIdsForLegs(legs,id,txn,lookup,fail) {
  if (legs.length===1 && !lookup.duplicateTxn(legs[0]) && (txn===legs[0] ||
      (legs[0].section==="transferencia" && legs[0].transferGroupId===id &&
        (legs[0].transfer_group_id==null || legs[0].transfer_group_id===id)))) return [legs[0].id];
  if (!transferDeletionPairIdentity(legs,id,lookup)) fail("La identidad de la transferencia es ambigua. Revisa sus movimientos; no se borró nada.");
  return legs.map(t=>t.id);
}

const transferRelated = row => row?.section === "transferencia" || row?.transferGroupId != null || row?.transfer_group_id != null;

/** Resolve the selected transaction before any rows are removed. If the
 * selected ID also denotes a transfer leg, an ordinary row cannot bypass the
 * transfer identity fence. The only removal targets are these exact IDs. */
export function txnDeletionIdentity(txns, txn, fail) {
  return resolveTxnDeletion(txn,fail,
    key=>txns.some(row=>row!==txn && transferRelated(row) && transferIdentityKey(row.id)===key),
    ()=>transferDeletionIds(txns,{txn},fail));
}

function resolveTxnDeletion(txn,fail,hasRelatedAlias,idsFor) {
  const grouped = txn.transferGroupId != null || txn.transfer_group_id != null;
  if (!transferRelated(txn)) {
    if (hasRelatedAlias(transferIdentityKey(txn.id)))
      fail("La identidad de la transferencia es ambigua. Revisa sus movimientos; no se borró nada.");
    return { txn, grouped:false, ids:[txn.id] };
  }
  const ids = idsFor();
  if (!ids.length) fail("No encontré esa transferencia",404);
  return { txn, grouped, ids };
}

/** One lazy identity index for one unchanged ledger snapshot. Every selected
 * row still uses the same alias-connected group and strict pair predicate
 * as single deletion. Never reuse the resolver across ledger mutations. */
export function txnDeletionResolver(txns) {
  let relatedIds,byRow,lookup;
  return (txn,fail)=>resolveTxnDeletion(txn,fail,key=>{
    if(!relatedIds)relatedIds=new Set(txns.filter(transferRelated).map(row=>transferIdentityKey(row.id)));
    return relatedIds.has(key);
  },()=>{
    if(!byRow){
      const rows=(Array.isArray(txns)?txns:[]).filter(Boolean);
      const groups=transferEvidenceGroups(rows,transferRelated);
      byRow=new Map();
      for(const legs of groups.values())for(const row of legs)if(!byRow.has(row))byRow.set(row,legs);
      lookup=transferEvidenceLookups([],rows);
    }
    const legs=byRow.get(txn);
    return legs?deletionIdsForLegs(legs,txn.transferGroupId,txn,lookup,fail):[];
  });
}

/** Preflight against the unchanged ledger, then dedupe only identical
 * resolved sets. Both explicit legs of one valid pair count as one removal. */
export function txnDeletionPlan(txns, selectedRows, fail) {
  const unique = new Map(), resolve=txnDeletionResolver(txns);
  for (const row of selectedRows) {
    const resolved = resolve(row,fail);
    const key = JSON.stringify(resolved.ids.slice().sort((a,b)=>a-b));
    if (!unique.has(key)) unique.set(key,resolved);
  }
  return [...unique.values()];
}

/** Editing requires the same unambiguous target identity as deletion. */
export function txnEditIdentity(txns, txn, fail) {
  return txnDeletionIdentity(txns,txn,(message,status)=>fail(message.replace("no se borró nada","no se cambió nada"),status));
}

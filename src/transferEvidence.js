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

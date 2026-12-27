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

export function verifiedTransferPair(legs, { accountFor, duplicateTxn, validDate }) {
  if (legs.length !== 2) return null;
  const out = legs.find(t => t.transferLeg === "out"), inn = legs.find(t => t.transferLeg === "in");
  if (!out || !inn || out.section !== "transferencia" || inn.section !== "transferencia"
    || !validId(out.transferGroupId) || out.transferGroupId !== inn.transferGroupId
    || !validId(out.id) || !validId(inn.id) || out.id === inn.id || duplicateTxn(out) || duplicateTxn(inn)) return null;
  const a = accountFor(out), b = accountFor(inn), amount = exactTransferCents(out.amount);
  if (!a || !b || !validId(a.id) || !validId(b.id) || a.id === b.id
    || amount == null || amount <= 0 || amount !== exactTransferCents(inn.amount)
    || !validDate(out.date) || out.date !== inn.date) return null;
  return { out, inn, a, b, amount };
}

/** Same numeric/string identity index used by Mapa financiero and Mapa bancario.
 * A duplicate ID or a mismatched typed reference is not verified evidence. */
export function transferEvidenceLookups(accounts, txns) {
  const keyOf = value => value == null ? null : String(value);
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
      return row && row.id===txn?.accountId && !duplicateAccounts.has(key) ? row : null;
    },
    duplicateTxn(txn) {
      const key=keyOf(txn?.id);
      return key==null || txnCounts.get(key)!==1;
    },
  };
}

/** Every orphan remains a distinct review item. Numeric and string aliases
 * of a group are considered together; the strict pair predicate then rejects
 * malformed or extra legs instead of certifying a partial group. */
export function transferEvidenceGroups(txns, isTransfer) {
  const groups=new Map();
  txns.forEach((txn,i)=>{
    if(!isTransfer(txn))return;
    const key=txn.transferGroupId==null ? "orphan:"+i : "group:"+String(txn.transferGroupId);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(txn);
  });
  return groups;
}

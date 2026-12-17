/**
 * One reconciliation view model for the health audit and Movimientos.
 * Candidate matches are hints, never authorization to modify/delete a transaction.
 */
const isTransfer = t => t.section === "transferencia" || t.transferGroupId != null;
const hasAmount = t => t.amount != null && t.amount !== "";
const baseKey = t => JSON.stringify([t.date, t.section, String(t.name).trim().toLowerCase(), t.amount]);

export function reconciliationFindings(state) {
  const accounts = new Map((state.accounts?.rows || []).map(a => [a.id, a]));
  const rows = (state.ledger || []).flatMap(m =>
    (m.transactions || []).map(t => ({ ...t, monthId: m.month.id }))
  );
  const hasAccount = t => t.accountId != null && accounts.has(t.accountId);
  const withoutAccount = rows.filter(t => !isTransfer(t) && hasAmount(t) && !hasAccount(t));
  const withoutDate = rows.filter(t => hasAmount(t) && !t.date);
  const buckets = new Map();
  for (const t of rows) {
    if (isTransfer(t) || !t.date || !String(t.name || "").trim() || !hasAmount(t)) continue;
    const key = baseKey(t);
    if (!buckets.has(key)) buckets.set(key, new Map());
    const accountKey = hasAccount(t) ? t.accountId : null;
    const bucket = buckets.get(key);
    if (!bucket.has(accountKey)) bucket.set(accountKey, []);
    bucket.get(accountKey).push(t);
  }
  const duplicatePairs = [];
  for (const bucket of buckets.values()) {
    // Preserve the existing representative-pair behavior within each account.
    // Two equal movements can be legitimate; different known accounts are not
    // compared directly. An unresolved account, however, could be either one.
    for (const list of bucket.values()) {
      for (const t of list.slice(1)) duplicatePairs.push([list[0], t]);
    }
    const unassigned = bucket.get(null) || [];
    for (const [accountId, list] of bucket) {
      if (accountId == null) continue;
      for (const t of unassigned) duplicatePairs.push([list[0], t]);
    }
  }
  const duplicateIds = new Set(duplicatePairs.flatMap(pair => pair.map(t => t.id)));
  return { rows, accounts, withoutAccount, withoutDate, duplicatePairs, duplicateIds };
}

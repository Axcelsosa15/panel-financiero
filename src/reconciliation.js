/**
 * One reconciliation view model for the health audit and Movimientos.
 * Candidate matches are hints, never authorization to modify/delete a transaction.
 */
import { isTransfer, hasAmount, baseKey, eligible, hasKnownAccount, pairKey, activeReviewIndex, bankDistinct } from "../server/reconciliationReviews.js";

export function reconciliationFindings(state) {
  const accounts = new Map((state.accounts?.rows || []).map(a => [a.id, a]));
  const rows = (state.ledger || []).flatMap(m =>
    (m.transactions || []).map(t => ({ ...t, monthId: m.month.id, monthLabel: m.month.label, monthYear: m.month.year, monthNum: m.month.month }))
  );
  const hasAccount = t => hasKnownAccount(t, accounts);
  const withoutAccount = rows.filter(t => !isTransfer(t) && hasAmount(t) && !hasAccount(t));
  const withoutDate = rows.filter(t => hasAmount(t) && !t.date);
  const buckets = new Map();
  for (const t of rows) {
    if (!eligible(t)) continue;
    const key = baseKey(t);
    if (!buckets.has(key)) buckets.set(key, new Map());
    const accountKey = hasAccount(t) ? t.accountId : null;
    const bucket = buckets.get(key);
    if (!bucket.has(accountKey)) bucket.set(accountKey, []);
    bucket.get(accountKey).push(t);
  }
  const active = activeReviewIndex(state.reconciliationReviews ?? state.settings?.reconciliationReviews);
  const conflicts = new Set(state.reconciliationConflictKeys || []);
  const duplicatePairs = [], reviewedPairs = [];
  const seen=new Set(),planConflictKeys=new Set();
  function add(a,b) {
    const pair = [a,b];
    const key = pairKey(a,b);
    if(seen.has(key))return;seen.add(key);
    (active.has(key) && !conflicts.has(key) ? reviewedPairs : duplicatePairs).push(pair);
  }
  for (const bucket of buckets.values()) {
    // Compare every pair: dismissing A/B may never conceal a genuine B/C duplicate.
    for (const list of bucket.values()) {
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) if (!bankDistinct(list[i], list[j])) add(list[i], list[j]);
    }
    const unassigned = bucket.get(null) || [];
    for (const [accountId, list] of bucket) {
      if (accountId == null) continue;
      for (const a of list) for (const t of unassigned) add(a,t);
    }
  }
  const byId=new Map(rows.map(t=>[t.id,t]));
  for(const event of state.planConfirmationConflicts||[]){
    const [a,b]=event.ids.map(id=>byId.get(id));if(!a||!b)continue;
    planConflictKeys.add(pairKey(a,b));add(a,b);
  }
  const duplicateIds = new Set(duplicatePairs.flatMap(pair => pair.map(t => t.id)));
  return { rows, accounts, withoutAccount, withoutDate, duplicatePairs, reviewedPairs, duplicateIds,planConflictKeys };
}

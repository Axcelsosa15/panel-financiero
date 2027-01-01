import { batchAccountEligible, batchIdentityIndex, signature } from "./batch.js";
import { reconciliationFindings, reconciliationIndex } from "./reconciliation.js";
import { pairKey, isCandidate, isBankManualPair } from "../server/reconciliationReviews.js";

// batch.signature protects stored values involved in assignment. Review also
// captures evidence that can change a duplicate decision without changing it.
const reviewEvidence = t => JSON.stringify([signature(t), t.week ?? null, t.time ?? null,
  t.method ?? null, t.notes ?? null, t.mood ?? null, Boolean(t.paid), t.sortOrder ?? null]);

/** Snapshot only eligible rows. Invalid orphan IDs and bank references require individual repair. */
export function makeAssignmentPreview(findings, account, scope = null) {
  const trustedAccount=batchIdentityIndex(findings.accountRows).get(account.id);
  if(!trustedAccount)throw Error("La cuenta cambió o su identidad es ambigua.");
  const byId=batchIdentityIndex(findings.rows);
  const rows = findings.withoutAccount.filter(t => t.accountId == null && byId.get(t.id)===t && batchAccountEligible(t) && (!scope || scope.has(t.id))).map(t => ({
    ...t, signature: signature(t), evidence: reviewEvidence(t), duplicate: findings.duplicateIds.has(t.id),
  }));
  const eligible = new Set(rows.map(row=>row.id));
  const pairs = findings.duplicatePairs.filter(pair=>pair.some(row=>eligible.has(row.id))).map(pair=>({
    pair: pair.map(row=>({...row})),
    confirmationConflict: findings.planConflictKeys.has(pairKey(...pair)),
  }));
  return { account: { id: account.id, name: account.name, kind: account.kind }, rows, pairs };
}

export function grossAmount(rows) {
  return rows.reduce((sum,t)=>sum + Math.abs(Math.round(Number(t.amount)*100)),0)/100;
}

/** Check saved evidence again (e.g. another tab assigned a row or added a similar one).
 * The Node fallback can legitimately change pair evidence during its own
 * sequential run. Account for already confirmed changes, but no other edits.
 */
export function verifyAssignmentPreview(state, preview, ids, applied = []) {
  const findings = reconciliationFindings(state);
  const account = batchIdentityIndex(findings.accountRows).get(preview.account.id);
  if (!account || account.name !== preview.account.name || account.kind !== preview.account.kind)
    throw Error("La cuenta cambió. Cancela y revisa el grupo de nuevo.");
  const expected = preview.rows.filter(row => ids.has(row.id));
  if (!expected.length || expected.length !== ids.size) throw Error("La selección ya no es válida.");
  const current = batchIdentityIndex(findings.rows);
  const changed = new Set(applied);
  for (const row of expected) {
    const fresh = current.get(row.id);
    if (!fresh || fresh.accountId != null || !batchAccountEligible(fresh) || reviewEvidence(fresh) !== row.evidence)
      throw Error("El grupo cambió. Cancela y revisa las filas de nuevo.");
    const expectedPairs = preview.pairs.filter(({pair})=>pair.some(t=>t.id===row.id)).flatMap(({pair,confirmationConflict})=>{
      const adjusted=pair.map(t=>changed.has(t.id)?{...t,accountId:account.id}:t);
      return confirmationConflict || isCandidate(...adjusted,findings.accounts) || isBankManualPair(...adjusted,findings.accounts) ? [pairKey(...adjusted)] : [];
    }).sort();
    const actualPairs=findings.duplicatePairs.filter(pair=>pair.some(t=>t.id===row.id)).map(pair=>pairKey(...pair)).sort();
    if(JSON.stringify(expectedPairs)!==JSON.stringify(actualPairs))
      throw Error("Las coincidencias cambiaron. Cancela y vuelve a revisar el grupo.");
  }
  return expected.map(({id,signature})=>({id,signature}));
}

/** A later exclusion can remove a row from active ledger without changing its
 * stored signature. Undo must not silently reactivate that decision. */
export function verifyAssignmentUndo(state, inverse) {
  const rows=batchIdentityIndex(reconciliationIndex(state).rows);
  if (!inverse.length || inverse.some(e=>!rows.get(e.id) || !batchAccountEligible(rows.get(e.id)) || signature(rows.get(e.id))!==e.signature))
    throw Error("El grupo cambió. Recarga para revisarlo.");
  return inverse;
}

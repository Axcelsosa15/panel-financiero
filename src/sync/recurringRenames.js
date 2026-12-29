import { occurrenceIdentity } from "../../server/recurring.js";
import { isTransfer } from "../../server/ledgerRules.js";

const byId = (model, key, id) => {
  const rows = (model[key] || []).filter(row => row.id === id);
  return rows.length === 1 ? rows[0] : undefined;
};

/** A pending occurrence may be renamed on one device while confirmed on
 * another. Link the newly recorded payment to the *same* renamed parent only
 * with shared draft/rule/transaction operation identities. Do not reinterpret
 * an independently reclassified or historical transaction by its text.
 * @param {any} base
 * @param {any} local
 * @param {any} remote
 * @param {any} merged
 */
export function reconcileRecurringDraftRenames(base, local, remote, merged) {
  const names = new Map();
  for (const draft of merged.recurringDrafts || []) {
    const shared = byId(base, "recurringDrafts", draft.id);
    const left = byId(local, "recurringDrafts", draft.id);
    const right = byId(remote, "recurringDrafts", draft.id);
    if (!shared?.creationId || shared.status !== "pending" || draft.status !== "confirmed" ||
        !shared.name || !draft.name || shared.name === draft.name) continue;
    const same = row => row && row.creationId === shared.creationId && row.recurringId === shared.recurringId &&
      row.date === shared.date && row.section === shared.section;
    if (!same(draft) || !same(left) || !same(right)) continue;
    const [renamedSide, confirmedSide, renamed, confirmed] = left.status === "pending"
      ? [local, remote, left, right] : [remote, local, right, left];
    if (renamed.status !== "pending" || renamed.txnId != null || renamed.name !== draft.name ||
        confirmed.status !== "confirmed" || confirmed.name !== shared.name || confirmed.txnId !== draft.txnId) continue;
    const rule = byId(base, "recurring", shared.recurringId);
    const newRule = byId(renamedSide, "recurring", shared.recurringId);
    const oldRule = byId(confirmedSide, "recurring", shared.recurringId);
    if (!rule?.creationId || occurrenceIdentity(rule, shared.date, "draft") !== shared.creationId ||
        newRule?.creationId !== rule.creationId || oldRule?.creationId !== rule.creationId ||
        (rule.category || rule.name) !== shared.name || (newRule.category || newRule.name) !== draft.name ||
        (oldRule.category || oldRule.name) !== shared.name) continue;
    const identity = occurrenceIdentity(rule, shared.date, "txn");
    const captured = byId(confirmedSide, "txns", draft.txnId);
    const txn = byId(merged, "txns", draft.txnId);
    if (!identity || captured?.creationId !== identity || txn?.creationId !== identity ||
        captured.name !== shared.name || txn.name !== shared.name || captured.section !== shared.section ||
        txn.section !== shared.section || (merged.txns || []).filter(row=>row.creationId===identity).length !== 1) continue;
    const key = shared.section === "deuda" ? "debts" : "categories";
    const sameSection = row => row && (shared.section === "deuda" || row.group === shared.section);
    const parents = (base[key] || []).filter(row => sameSection(row) && row.name === shared.name);
    if (parents.length !== 1) continue;
    const id = parents[0].id;
    const oldParent = byId(confirmedSide, key, id), newParent = byId(renamedSide, key, id), mergedParent = byId(merged, key, id);
    if (!sameSection(oldParent) || !sameSection(newParent) || !sameSection(mergedParent) ||
        oldParent.name !== shared.name || newParent.name !== draft.name || mergedParent.name !== draft.name) continue;
    names.set(txn.id, draft.name);
  }
  return names.size ? {...merged, txns: merged.txns.map(txn => names.has(txn.id) ? {...txn, name:names.get(txn.id)} : txn)} : merged;
}

/** A recorded transaction is evidence of a confirmed occurrence, even when
 * another device marked that shared pending draft skipped. Never invent a
 * transaction or reinterpret a text match; only the stable occurrence and
 * its exact linked transaction can resolve this specific status conflict.
 * @param {any} base
 * @param {any} local
 * @param {any} remote
 * @param {any} merged
 * @param {any[]} [choques]
 */
export function reconcileRecurringDraftResolutions(base,local,remote,merged,choques=null){
  const resolved=new Map();
  for(const d of merged.recurringDrafts||[]){
    const b=byId(base,"recurringDrafts",d.id),l=byId(local,"recurringDrafts",d.id),r=byId(remote,"recurringDrafts",d.id);
    if(!b?.creationId||b.status!=="pending"||b.txnId!=null)continue;
    const same=x=>x&&x.creationId===b.creationId&&x.recurringId===b.recurringId&&x.date===b.date&&x.section===b.section;
    if(!same(d)||!same(l)||!same(r))continue;
    const [skipped,confirmed,source]=l.status==="skipped"?[l,r,remote]:[r,l,local];
    if(skipped.status!=="skipped"||skipped.txnId!=null||confirmed.status!=="confirmed"||!Number.isSafeInteger(confirmed.txnId)||confirmed.txnId<1)continue;
    const rule=byId(base,"recurring",b.recurringId),identity=occurrenceIdentity(rule,b.date,"txn");
    if(!identity||occurrenceIdentity(rule,b.date,"draft")!==b.creationId)continue;
    const captured=byId(source,"txns",confirmed.txnId),txn=byId(merged,"txns",confirmed.txnId);
    if(captured?.creationId!==identity||txn?.creationId!==identity||isTransfer(captured)||isTransfer(txn)||
       (merged.txns||[]).filter(row=>row.creationId===identity).length!==1)continue;
    resolved.set(d.id,confirmed.txnId);
  }
  if(!resolved.size)return merged;
  // Generic status alternatives would recreate a skipped draft linked to
  // an actual transaction. Remove only that exact conflict; other edits
  // (including amount, name, notes) retain the usual conflict handling.
  if(choques)for(let i=choques.length-1;i>=0;i--){
    const c=choques[i];
    if(c.lista==="recurringDrafts"&&resolved.has(c.fila)&&c.ruta?.length===1&&c.ruta[0]==="status"&&
       new Set([c.queda,c.descartado]).has("confirmed")&&new Set([c.queda,c.descartado]).has("skipped"))choques.splice(i,1);
  }
  return {...merged,recurringDrafts:merged.recurringDrafts.map(d=>resolved.has(d.id)?{...d,status:"confirmed",txnId:resolved.get(d.id)}:d)};
}

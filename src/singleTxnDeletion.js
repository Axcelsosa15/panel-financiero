import {getHouseholdGeneration} from "./clientStore.js";
import {batchSnapshotIndex,batchTxnSnapshot,selectedTxnEvidence,expectedTxnEvidence,yieldReviewedWriteTurn} from "./batchTxnEvidence.js";

// Modern creation IDs survive ordinary edits. A legacy row has no stable
// creation proof, so a changed visible financial identity needs reselection.
export const txnRecordIdentity = (txn) => JSON.stringify(
  typeof txn.creationId === "string" && /^[a-f0-9]{32}$/i.test(txn.creationId)
    ? [txn.id, txn.creationId.toLowerCase()]
    : [txn.id, txn.creationId ?? null, txn.monthId, txn.date, txn.section, txn.name ?? null, txn.amount ?? null, txn.notes ?? null]
);
export {reviewedPatchExpectation} from "./batchTxnEvidence.js";
export const txnDraftIdentity = txn => JSON.stringify([getHouseholdGeneration(),txnRecordIdentity(txn)]);

/** Capture what the person saw before opening a confirmation or queueing
 * a destructive write. No later refresh may reinterpret a reused ID. */
export function captureTxnDeletion(state,txn) {
  const generation=getHouseholdGeneration(),id=txn.id;
  const index=batchSnapshotIndex((state.ledger||[]).flatMap(block=>block.transactions||[]),state.settings,
    {plans:state.storedPlans,recurringDrafts:state.recurringDrafts,debts:state.debts?.rows});
  const current=index.byId.get(id);
  const evidence=current&&JSON.stringify(batchTxnSnapshot(current))===JSON.stringify(batchTxnSnapshot(txn))
    ?selectedTxnEvidence(index,id):null;
  const records=new Map([[id,evidence]]);
  return async ()=>{
    await yieldReviewedWriteTurn();
    if(getHouseholdGeneration()!==generation)throw Error("El hogar cambió. Revisa el movimiento; no se cambió nada.");
    return expectedTxnEvidence(records,[id]);
  };
}

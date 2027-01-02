import {useState,useMemo,useEffect,useCallback} from "react";
import {getHouseholdGeneration} from "./clientStore.js";
import {batchSnapshotIndex,selectedTxnEvidence,selectionStillCurrent,expectedTxnEvidence,yieldReviewedWriteTurn} from "./batchTxnEvidence.js";
const EMPTY=new Map();

// Capture selection evidence at the gesture, not after a remote refresh.
// A reused ID cannot inherit a checked box, even after changing households.
export function useLedgerSelection(state){
  const generation=getHouseholdGeneration();
  const [selection,setSelection]=useState(()=>({generation,records:new Map()}));
  const reviews=state.settings?.reconciliationReviews,assistedPlanning=state.settings?.assistedPlanning,plans=state.storedPlans,recurringDrafts=state.recurringDrafts,debts=state.debts?.rows;
  const index=useMemo(()=>batchSnapshotIndex((state.ledger||[]).flatMap(block=>block.transactions||[]),{reconciliationReviews:reviews,assistedPlanning},{plans,recurringDrafts,debts}),[state.ledger,reviews,assistedPlanning,plans,recurringDrafts,debts]);
  const valid=useMemo(()=>selection.generation===generation?selectionStillCurrent(selection.records,index):EMPTY,[selection,generation,index]);
  const selected=useMemo(()=>new Set(valid.keys()),[valid]);
  useEffect(()=>setSelection(previous=>{
    const records=previous.generation===generation?selectionStillCurrent(previous.records,index):new Map();
    return previous.generation===generation&&records===previous.records?previous:{generation,records};
  }),[generation,index]);
  const setSelected=useCallback(update=>setSelection(previous=>{
    const current=previous.generation===generation?selectionStillCurrent(previous.records,index):EMPTY;
    const ids=typeof update==="function"?update(new Set(current.keys())):update;
    const next=new Map();
    for(const id of ids){const evidence=current.get(id)||selectedTxnEvidence(index,id);if(evidence)next.set(id,evidence);}
    return {generation,records:next};
  }),[generation,index]);
  const expectedFor=async ids=>{
    await yieldReviewedWriteTurn();
    // A save may have been queued before a backup/household replacement.
    if(getHouseholdGeneration()!==generation)throw Error("El hogar cambió. Revisa la selección; no se cambió nada.");
    return expectedTxnEvidence(valid,ids);
  };
  return [selected,setSelected,expectedFor];
}

import { deletedDebtPaymentLookup } from "../../server/deletedDebtPayments.js";
import { accountsById, countsTowardDebtPaid, debtPaymentView } from "../../server/ledgerRules.js";

/**
 * AUD-119: the generic merge keeps an edited debt over a simultaneous
 * deletion, but the deletion's payment marks can still win separately.
 * Do not apply that contradictory snapshot. Without a stable debt identity
 * and an explicit atomic conflict policy we cannot decide which deletion
 * marks to remove (an earlier same-name debt may have been deleted).
 * This is a read-only boundary: preserve both versions for review.
 */
export function protectDebtDeletionPaymentConflict(base, local, remote, merged) {
  if (!Array.isArray(base?.debts) || !Array.isArray(merged?.debts)) return;
  const debtIn=(model,id)=>(model?.debts||[]).find(row=>row?.id===id);
  const possible=base.debts.flatMap(previous=>{
    const l=debtIn(local,previous.id),r=debtIn(remote,previous.id),alive=debtIn(merged,previous.id);
    if(!alive || Boolean(l)===Boolean(r))return [];
    return [{previous,alive,deleted:l?remote:local}];
  });
  if(!possible.length)return;
  const oldExcluded=deletedDebtPaymentLookup(base.settings);
  const nowExcluded=deletedDebtPaymentLookup(merged.settings);
  const accounts=accountsById(merged.accounts);
  const payments=debtPaymentView(merged.txns,{debts:merged.debts,accounts:merged.accounts}).filter(row=>countsTowardDebtPaid(row,accounts));
  for(const {previous,alive,deleted} of possible){
    const named=new Set([previous.name,alive.name].filter(Boolean));
    const deletedExcluded=deletedDebtPaymentLookup(deleted?.settings);
    const newlyExcluded=(row,kind)=>nowExcluded(row,kind)&&deletedExcluded(row,kind)&&!oldExcluded(row,kind);
    if(payments.some(row=>named.has(row.name)&&newlyExcluded(row,"txn"))||
        (merged.manualPayments||[]).some(row=>named.has(row.debtName)&&newlyExcluded(row,"pay"))){
      throw Object.assign(new Error("Una deuda fue borrada y editada en dos aparatos. Sus pagos no se pueden unir con seguridad. Ambos historiales se conservaron; descarga un respaldo antes de revisar el conflicto."),{code:"PANEL_SYNC_DEBT_DELETION_PAYMENT_CONFLICT"});
    }
  }
}

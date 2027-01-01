/** Confidence in the cash evidence used by Cheque, not an extra balance
 * calculation. Actual cash and future projection are separate: a doubtful
 * future record must not invalidate an independent confirmed cash balance. */
import { calidadSaldos } from "./trazaCuentas.js";
import { exactTransferCents, transferEvidenceLookups } from "./transferEvidence.js";
import { validDate, shiftDay } from "./financialMap.js";
import { isTransfer, FLOW_SECTIONS } from "../server/ledgerRules.js";
import { AMOUNT_MAX } from "../server/fieldParsers.js";
import { planIdentityEvidence } from "./planIdentityEvidence.js";

const liquidKind=row=>["banco","efectivo"].includes(row?.kind);
const meaningful=t=>t&&(t.name||t.notes||t.amount!=null&&t.amount!=="");
export function paycheckCashConfidence(state) {
  const accounts=state?.accounts?.rows||[],liquid=accounts.filter(liquidKind);
  const quality=calidadSaldos(state),reasons=new Set(liquid.flatMap(row=>quality.get(row.id)||[]));
  const projectionReasons=new Set(),rows=(state?.ledger||[]).flatMap(block=>block.transactions||[]);
  const {accountFor,duplicateTxn}=transferEvidenceLookups(accounts,rows);
  if(!liquid.length)reasons.add("Sin cuentas de banco o efectivo");
  if(!validDate(state?.today))reasons.add("Fecha de referencia por confirmar");
  if(!rows.length&&Number(state?.accounts?.withoutAccount)>0)reasons.add("Movimientos sin cuenta");
  const limit=validDate(state?.today)?shiftDay(state.today,365):null;
  for(const txn of rows){
    if(!meaningful(txn)||(!FLOW_SECTIONS.has(txn.section)&&!isTransfer(txn)))continue;
    const account=accountFor(txn),dated=validDate(txn.date),future=dated&&txn.date>state?.today;
    if(account&&!liquidKind(account))continue;
    if(future&&limit&&txn.date>limit)continue;
    const target=future?projectionReasons:reasons;
    if(!account)target.add("Movimientos sin cuenta inequívoca");
    if(duplicateTxn(txn))target.add("Identidad de movimientos por confirmar");
    const amount=exactTransferCents(txn.amount);
    if(amount==null||amount<0||amount>AMOUNT_MAX*100)target.add("Importes de movimientos por confirmar");
    if(!dated)target.add("Fechas de movimientos por confirmar");
  }
  if(state?.debts?.previousCycleUnconfirmedCount)projectionReasons.add("Atrasos de ciclos anteriores por confirmar en Pasivos");
  if(state?.debts?.rows?.some(row=>row.overdueProvisional))projectionReasons.add("Atrasos con pagos por revisar en Pasivos");
  const transfers=state?.plans?.transfers;
  if(transfers?.unavailable||transfers?.pending?.some(t=>(t.uncertain||t.liquidBoundary)&&(!limit||!validDate(t.dueDate)||t.dueDate<=limit)))projectionReasons.add("Transferencias previstas con saldo líquido por revisar");
  const ambiguousPlan=planIdentityEvidence(state);
  const futurePlans=Array.isArray(state?.plans?.pending)?state.plans.pending:state?.plans?.rows||[];
  if(futurePlans.some(row=>row&&!row.paid&&row.paidTxnId==null&&FLOW_SECTIONS.has(row.section)&&
    (!limit||!validDate(row.dueDate)||row.dueDate<=limit)&&ambiguousPlan(row)))projectionReasons.add("Identidades de previstos por confirmar");
  return {provisional:reasons.size>0,reasons:[...reasons],projectionProvisional:projectionReasons.size>0,projectionReasons:[...projectionReasons]};
}

import { isTransfer } from "../../server/ledgerRules.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";
import { validDate } from "../financialMap.js";
import { exactTransferCents, transferEvidenceLookups } from "../transferEvidence.js";

/** Civil-day record evidence, never changing the ledger or the journal. */
export function evidenciaCierre(state, date) {
  const rows = [], pending = [];
  let income = 0, expense = 0, largest = null;
  const categories = new Map();
  if (!validDate(date)) return {rows,pending,categories:[],income:null,expense:null,net:null,largest};
  const plans = (Array.isArray(state?.ledger) ? state.ledger : []).filter(row => row?.month?.kind === "plan");
  const all = plans.flatMap(row => Array.isArray(row.transactions) ? row.transactions : []);
  const { duplicateTxn } = transferEvidenceLookups([], all);
  for (const bucket of plans) {
    const monthKey = `${bucket.month.year}-${String(bucket.month.month).padStart(2,"0")}`;
    for (const txn of Array.isArray(bucket.transactions) ? bucket.transactions : []) {
      if (!txn || isTransfer(txn) || txn.transferLeg != null || txn.transfer_leg != null ||
          !["ingreso","fijo","variable","ahorro","deuda"].includes(txn.section)) continue;
      if (!txn.name && !txn.notes && txn.amount == null) continue;
      const relevant = txn.date === date;
      if (!relevant && !(monthKey === date.slice(0,7) && !validDate(txn.date))) continue;
      const cents = exactTransferCents(txn.amount);
      if (!relevant || monthKey !== date.slice(0,7) || cents == null || Math.abs(cents) > AMOUNT_MAX*100 || cents < 0 || duplicateTxn(txn)) {
        pending.push(txn);continue;
      }
      const next = txn.section === "ingreso" ? income+cents : expense+cents;
      if (!Number.isSafeInteger(next)) {pending.push(txn);continue;}
      rows.push({txn,cents});
      if (txn.section === "ingreso") income=next;
      else {
        expense=next;
        const category=txn.name || "Sin categoría";
        categories.set(category,(categories.get(category)||0)+cents);
        if(cents>0&&["fijo","variable"].includes(txn.section)&&(!largest||cents>largest.cents)) largest={txn,cents};
      }
    }
  }
  return {rows,pending,categories:[...categories].map(([name,cents])=>({name,cents})).sort((a,b)=>b.cents-a.cents),
    income:income/100,expense:expense/100,net:rows.length && !pending.length ? (income-expense)/100 : null,largest};
}

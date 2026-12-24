import { leerBank } from "../server/bankTxn.js";

// A statement reference is scoped to its bank account. An automatic group
// assignment or inverse must never detach or reassign that provenance, even
// if a malformed or orphan reference somehow survives in a local model.
export const bankProtected = t => t?.bank != null;
function bankEvidence(t) {
  const bank = leerBank(t.bank);
  return bank ? [bank.ref, bank.text] : bankProtected(t) ? ["invalid"] : null;
}
export const signature=t=>JSON.stringify([t.id,t.monthId,t.name,t.date,t.section,t.amount,t.accountId,t.transferGroupId,bankEvidence(t)]);
export function assignBatch(model,expected,accountId){
  if(!expected.length || new Set(expected.map(e=>e.id)).size!==expected.length ||
    (accountId!==null && !model.accounts.some(a=>a.id===accountId))) throw Error("Selección o cuenta inválida");
  const targets=expected.map(e=>{
    const row=model.txns.find(t=>t.id===e.id);
    if(!row || signature(row)!==e.signature || bankProtected(row) || row.transferGroupId!=null || row.section==="transferencia" ||
      row.amount==null || (accountId!==null && row.accountId!=null)) throw Error("El grupo cambió. Recarga para revisarlo.");
    return row;
  });
  targets.forEach(t=>{t.accountId=accountId});
  return targets.map(t=>({id:t.id,signature:signature(t)}));
}

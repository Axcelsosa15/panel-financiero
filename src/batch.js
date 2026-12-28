import { leerBank } from "../server/bankTxn.js";
import { isTransfer } from "../server/ledgerRules.js";
import { exactTransferCents, duplicateCreationIdentity } from "./transferEvidence.js";

// A numeric string alias is evidence of an ambiguous identity, not another
// independently writable row. Keep only one canonical positive numeric ID.
export function batchIdentityIndex(rows) {
  const index=new Map(), repeated=duplicateCreationIdentity(rows||[]);
  for(const row of rows||[]) {
    const raw=row?.id;
    if(typeof raw!=="number"&&typeof raw!=="string")continue;
    const id=Number(raw);
    if(!Number.isSafeInteger(id)||id<=0)continue;
    index.set(id,index.has(id)||raw!==id||repeated(row)?null:row);
  }
  return index;
}
export const batchTransfer = t => isTransfer(t)||t?.transferLeg!=null||t?.transfer_leg!=null;
export const batchAccountEligible = t => Boolean(t)&&!bankProtected(t)&&!batchTransfer(t)&&
  exactTransferCents(t.amount)!=null&&t.account_id==null;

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
  const accounts=batchIdentityIndex(model.accounts), rows=batchIdentityIndex(model.txns);
  if(!Array.isArray(expected)||!expected.length||expected.some(e=>!e||!Number.isSafeInteger(e.id)||e.id<=0||typeof e.signature!=="string")||
    new Set(expected.map(e=>e.id)).size!==expected.length ||
    (accountId!==null && !accounts.get(accountId))) throw Error("Selección o cuenta inválida");
  const targets=expected.map(e=>{
    const row=rows.get(e.id);
    if(!row || signature(row)!==e.signature || !batchAccountEligible(row) || (accountId!==null && row.accountId!=null)) throw Error("El grupo cambió. Recarga para revisarlo.");
    return row;
  });
  targets.forEach(t=>{t.accountId=accountId});
  return targets.map(t=>({id:t.id,signature:signature(t)}));
}

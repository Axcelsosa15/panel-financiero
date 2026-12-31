import { isTransfer } from "../server/ledgerRules.js";
import { filterTxns } from "./ledgerFilter.js";

/** Use the same verified pairs as Cuentas, but require both real legs in
 * this exact day's ledger. A raw record with uncertain identity is never
 * promoted to a pair, to a number, or to a writable/editable row. */
export function dayTransferRows(records, transfers, query, section){
  if(section!=="all"&&section!=="transferencia")return {confirmed:[],uncertain:0};
  const day=records.filter(isTransfer);
  const matched=new Set(filterTxns(day,{query,sectionId:"transferencia"}));
  const byId=new Map(),duplicates=new Set(),confirmed=[],consumed=new Set();
  for(const txn of day){
    if(byId.has(txn.id))duplicates.add(txn.id);
    else byId.set(txn.id,txn);
  }
  for(const pair of transfers||[]){
    if(!pair.complete||!Number.isSafeInteger(pair.outId)||!Number.isSafeInteger(pair.inId)||
      pair.outId===pair.inId||duplicates.has(pair.outId)||duplicates.has(pair.inId))continue;
    const out=byId.get(pair.outId),inn=byId.get(pair.inId);
    if(!out||!inn||out.monthId!==inn.monthId||out.monthId!==pair.monthId||
      out.date!==inn.date||out.date!==pair.date||out.transferGroupId!==pair.groupId||inn.transferGroupId!==pair.groupId||
      consumed.has(out)||consumed.has(inn))continue;
    if(matched.has(out)||matched.has(inn))confirmed.push(pair);
    consumed.add(out);consumed.add(inn);
  }
  return {confirmed,uncertain:[...matched].filter(txn=>!consumed.has(txn)).length};
}

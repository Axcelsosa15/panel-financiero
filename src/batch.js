export const signature=t=>JSON.stringify([t.id,t.monthId,t.name,t.date,t.section,t.amount,t.accountId,t.transferGroupId]);
export function assignBatch(model,expected,accountId){
  if(!expected.length || new Set(expected.map(e=>e.id)).size!==expected.length ||
    (accountId!==null && !model.accounts.some(a=>a.id===accountId))) throw Error("Selección o cuenta inválida");
  const targets=expected.map(e=>{
    const row=model.txns.find(t=>t.id===e.id);
    if(!row || signature(row)!==e.signature || row.transferGroupId!=null || row.section==="transferencia" ||
      row.amount==null || (accountId!==null && row.accountId!=null)) throw Error("El grupo cambió. Recarga para revisarlo.");
    return row;
  });
  targets.forEach(t=>{t.accountId=accountId});
  return targets.map(t=>({id:t.id,signature:signature(t)}));
}

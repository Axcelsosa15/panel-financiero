/** Ephemeral, read-only review of the first blocked bank collision.
 * Never include bank refs, imported descriptions, free notes or full rows. */
const label = value => typeof value === "string" ? value.normalize("NFKC").replace(/\p{Nd}(?:[ .-]*\p{Nd}){3,}/gu,"••••").slice(0,80) : null;
const sections = {ingreso:"Ingreso",variable:"Gasto variable",fijo:"Gasto fijo",deuda:"Deuda",ahorro:"Ahorro",transferencia:"Transferencia"};
export function bankSyncReview(model, first, second, reason) {
  const describe = row => {
    const account = id => label((model.accounts||[]).find(a=>a.id===id)?.name)||"Cuenta sin nombre";
    const summary = leg => ({
      side:leg.transferLeg==="out"?"Salida":leg.transferLeg==="in"?"Entrada":null,
      account:account(leg.accountId),
      amount:typeof leg.amount==="number"&&Number.isFinite(leg.amount)?leg.amount:null,
      date:/^\d{4}-\d{2}-\d{2}$/.test(leg.date||"")?leg.date:null,
      classification:sections[leg.section]||"Sin categoría",
      category:leg.section==="transferencia"?null:label(leg.name),
      sourceConfirmed:Boolean(leg.bank?.ref),
    });
    if (!row) return [];
    if(row.transferGroupId==null)return [summary(row)];
    return model.txns.filter(t=>t.transferGroupId===row.transferGroupId).slice(0,2).sort((a,b)=>a.transferLeg==="out"?-1:b.transferLeg==="out"?1:0).map(summary);
  };
  const incomplete=row=>row?.transferGroupId!=null && model.txns.filter(t=>t.transferGroupId===row.transferGroupId).length!==2;
  return {reason,records:[describe(first),describe(second)],incomplete:[incomplete(first),incomplete(second)]};
}

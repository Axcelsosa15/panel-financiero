import {useState} from "react";
import {api} from "./api";
import {bankProtected,signature} from "./batch";
import {money} from "./format";
export default function BatchAccount({rows,accounts,save}){
  const [id,setId]=useState("");
  const [undo,setUndo]=useState(null);
  const [busy,setBusy]=useState(false);
  if(!api.batchAccount || (!rows.length&&!undo))return null;
  const eligible=rows.filter(t=>t.accountId==null&&t.amount!=null&&t.section!=="transferencia"&&t.transferGroupId==null&&!bankProtected(t));
  const account=accounts.find(a=>String(a.id)===id);
  async function apply(reverse){
    if(!confirm(reverse?"¿Deshacer la asignación completa?":"¿Asignar "+eligible.length+" movimientos a "+account.name+" y recalcular saldos?"))return;
    setBusy(true);
    try{
      const result=await save(()=>api.batchAccount(reverse?undo:eligible.map(t=>({id:t.id,signature:signature(t)})),reverse?null:account.id));
      setUndo(reverse?null:result.inverse);
    }catch{/* App shows errors */}finally{setBusy(false)}
  }
  return <section className="pay-box">
    {undo && <button disabled={busy} onClick={()=>apply(true)}>Deshacer última asignación ({undo.length})</button>}
    {!!rows.length && <details><summary>Asignar cuenta · {eligible.length} de {rows.length}</summary>
      <p>Solo movimientos sin cuenta. Se excluyen transferencias, filas sin importe y movimientos vinculados al banco; estos últimos se corrigen individualmente.</p>
      {rows.map(t=><p key={t.id}>#{t.id} {t.name} · {money(t.amount,{digits:2})} · {eligible.includes(t)?"Asignar":"Excluido"}</p>)}
      <p>Total bruto {money(eligible.reduce((n,t)=>n+Math.abs(t.amount),0),{digits:2})}</p>
      <select className="edit" aria-label="Cuenta del grupo" value={id} onChange={e=>setId(e.target.value)}><option value="">Elegir cuenta</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <button disabled={busy||!account||!eligible.length} onClick={()=>apply(false)}>Aplicar al grupo</button>
    </details>}
  </section>;
}

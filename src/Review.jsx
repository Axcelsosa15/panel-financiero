import { findDuplicates } from "./clientStore.js";
import { money } from "./format";
import { api } from "./api";

export function Review({state, anchor, save}) {
  const rows = state.ledger.flatMap(m => m.transactions.map(t => ({...t, monthId:m.month.id})));
  const groups = [
    ["duplicados","Pares similares",findDuplicates(rows)],
    ["sin-cuenta","Sin cuenta",rows.filter(t=>t.amount!=null && t.accountId==null && t.section!=="transferencia" && t.transferGroupId==null).map(t=>[t])],
    ["sin-fecha","Sin fecha",rows.filter(t=>t.amount!=null && !t.date).map(t=>[t])]
  ];
  const active = groups.find(([id])=>id===anchor);
  if (!active && !groups.some(g=>g[2].length)) return null;
  const accounts = state.accounts.rows;
  return <section className="pay-box" id={active?.[0]}>
    <h2>Conciliación · todos los meses</h2>
    <nav style={{display:"flex",gap:16,flexWrap:"wrap"}}>{groups.map(([id,label,list])=>
      <a key={id} href={"#/detalle#"+id}>{label} ({list.length})</a>)}</nav>
    {!!groups[1][2].length && <p role="status">Disponible provisional hasta asignar las cuentas.</p>}
    {active && <><h3>{active[1]}</h3>
      {!active[2].length && <p>Sin pendientes en este filtro.</p>}
      {active[2].map(pair=><div key={pair.map(t=>t.id).join("-")} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:12,borderBottom:"1px solid currentColor",paddingBlock:12}}>
        {pair.map(t=><div key={t.id} style={{overflowWrap:"anywhere"}}>
          <strong>#{t.id} · {t.name} · {money(t.amount,{digits:2})}</strong>
          <p>{t.date || "Sin fecha"} · {accounts.find(a=>a.id===t.accountId)?.name || "Sin cuenta"} · {t.notes}</p>
          {anchor==="sin-cuenta" && <select className="edit" aria-label={"Asignar cuenta a "+t.id} value="" onChange={e=>{
            const accountId=Number(e.target.value);
            if(e.target.value && confirm("¿Aplicar el movimiento #"+t.id+" a "+accounts.find(a=>a.id===accountId).name+" y recalcular el saldo?"))
              save(()=>api.patchTxn(t.id,{accountId})).catch(()=>{});
          }}><option value="">Asignar cuenta</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>}
          {" "}<a href={"#/mes/"+t.monthId+"#mov-"+t.id}>Editar #{t.id}</a>
        </div>)}
      </div>)}
    </>}
  </section>;
}

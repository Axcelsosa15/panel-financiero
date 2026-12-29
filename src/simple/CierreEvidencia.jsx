import { useState } from "react";
import { evidenciaCierre } from "./cierreEvidencia.js";
import { money } from "./simpleModel.js";

export default function CierreEvidencia({state,date}) {
  const [expanded,setExpanded]=useState(false);
  const {rows,pending,categories,income,expense,net,largest}=evidenciaCierre(state,date);
  const recorded=(amount,hasRows)=>hasRows?(pending.length?"Registrado ":"")+money(amount,{cents:true}):"Sin registros confirmados";
  return <div className="s-stack-sm s-cierre-evidencia">
    <div className="s-cierre-totales">
      <div><small>Entró</small><strong>{recorded(income,rows.some(row=>row.txn.section==="ingreso"))}</strong></div>
      <button type="button" className="s-ghost" aria-expanded={expanded} aria-controls="s-cierre-desglose" onClick={()=>setExpanded(v=>!v)}><small>Salió</small><strong>{recorded(expense,rows.some(row=>row.txn.section!=="ingreso"))} {expanded?"⌃":"⌄"}</strong></button>
      <div><small>Resultado registrado</small><strong>{net==null?"Por confirmar":money(net,{cents:true})}</strong></div>
    </div>
    {!rows.length&&!pending.length ? <p className="s-muted">Sin movimientos registrados. No significa que no hayas gastado.</p>:null}
    {pending.length ? <p className="s-muted" role="status">{pending.length} {pending.length===1?"movimiento por confirmar":"movimientos por confirmar"} (fecha, monto o identidad). El resultado no está confirmado.</p>:null}
    {expanded?<div id="s-cierre-desglose" className="s-stack-sm">
      <h3>Categorías del día</h3>
      {categories.length?<ul className="s-list">{categories.map(c=><li key={c.name}><span>{c.name}</span><strong>{money(c.cents/100,{cents:true})}</strong></li>)}</ul>:<p className="s-muted">Sin salidas confirmadas.</p>}
      <p className="s-muted">{largest ? `Mayor gasto registrado: ${largest.txn.name||"Sin categoría"} · ${money(largest.cents/100,{cents:true})}` : "No hay gastos fijos o variables confirmados."}</p>
      <h3>Movimientos registrados</h3>
      <ul className="s-list">{rows.map(({txn,cents})=><li key={txn.id}><span>{txn.name||"Sin categoría"} <small>{txn.section}</small></span><strong>{txn.section==="ingreso"?"+":"−"}{money(cents/100,{cents:true})}</strong></li>)}
        {pending.map((txn,i)=><li key={`pendiente-${i}`}><span>{txn.name||"Sin categoría"}</span><small>Por confirmar</small></li>)}</ul>
    </div>:null}
    <a className="s-link" href="#/plan/movimientos">Revisar movimientos →</a>
  </div>;
}

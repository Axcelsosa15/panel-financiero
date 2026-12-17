import { useState } from "react";
import { findDuplicates } from "./clientStore.js";
import { fecha, money } from "./format";
import { api } from "./api";
import { reviewGroups, pendingCount, monthRange } from "./movimientosStats.js";

export function Review({state, anchor, save, showClear = false}) {
  const [bulkAccount, setBulkAccount] = useState("");
  const [dates, setDates] = useState({});
  const groups = reviewGroups(state, findDuplicates);
  const active = groups.find(([id])=>id===anchor);
  const pending = pendingCount(groups);
  if (!active && !pending) return showClear && <p className="rev-clear" role="status">Conciliación al día: sin pares repetidos, sin movimientos sin cuenta y sin movimientos sin fecha.</p>;
  const accounts = state.accounts.rows;
  const nameOf = id => accounts.find(a=>a.id===id)?.name || "Sin cuenta";
  const unassigned = groups[1][2].map(p=>p[0]);
  const assignAll = () => {
    const accountId = Number(bulkAccount);
    if (!accountId || !unassigned.length) return;
    if (!confirm("¿Asignar "+unassigned.length+" movimientos sin cuenta a "+nameOf(accountId)+" y recalcular el saldo?")) return;
    save(async()=>{ let result; for (const t of unassigned) result = await api.patchTxn(t.id,{accountId}); return result; }).then(()=>setBulkAccount("")).catch(()=>{});
  };
  const setDate = t => {
    const date = dates[t.id];
    if (!date) return;
    save(()=>api.patchTxn(t.id,{date})).then(()=>setDates(d=>({...d,[t.id]:""}))).catch(()=>{});
  };
  return <section className="pay-box rev-box" id={active?.[0]}>
    <h2>Conciliación · todos los meses <small>{pending ? pending+" por revisar" : "al día"}</small></h2>
    <nav className="rev-nav" aria-label="Filtros de conciliación">{groups.map(([id,label,list])=>
      <a key={id} href={"#/detalle#"+id} aria-current={anchor===id?"true":undefined} className={"rev-tab"+(anchor===id?" rev-tab-on":"")+(list.length?"":" rev-tab-empty")}>{label} <b>{list.length}</b></a>)}</nav>
    {!active && <p className="hint">Toca un filtro para ver y arreglar esos movimientos.</p>}
    {!!unassigned.length && <p role="status" className="rev-note">El disponible es provisional hasta que asignes cuenta a {unassigned.length === 1 ? "1 movimiento" : unassigned.length+" movimientos"} ({money(unassigned.reduce((s,t)=>s+(Number(t.amount)||0),0))}).</p>}
    {active && <><h3>{active[1]}</h3>
      {active[0]==="duplicados" && !!active[2].length && <p className="hint">Mismo día, nombre, monto y cuenta. Si uno sobra, ábrelo con «Editar» y bórralo ahí.</p>}
      {active[0]==="sin-cuenta" && unassigned.length>1 && accounts.length>0 && <div className="rev-bulk">
        <select className="edit" aria-label="Cuenta para todos" value={bulkAccount} onChange={e=>setBulkAccount(e.target.value)}><option value="">Elegir cuenta para todos</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <button type="button" className="ghost" disabled={!bulkAccount} onClick={assignAll}>Asignar los {unassigned.length}</button>
      </div>}
      {active[0]==="sin-cuenta" && !accounts.length && <p className="hint">Primero <a href="#/cuentas#nueva-cuenta">agrega una cuenta</a> para poder asignarla.</p>}
      {!active[2].length && <p>Sin pendientes en este filtro.</p>}
      {active[2].map(pair=><div key={pair.map(t=>t.id).join("-")} className="rev-row">
        {pair.map(t=><div key={t.id} className="rev-item">
          <strong>{t.name || "Sin nombre"} · {money(t.amount,{digits:2})}</strong>
          <p>#{t.id} · {t.monthLabel} · {t.date ? fecha(t.date) : "Sin fecha"} · {nameOf(t.accountId)}{t.notes ? " · "+t.notes : ""}</p>
          <div className="rev-actions">
          {anchor==="sin-cuenta" && accounts.length>0 && <select className="edit" aria-label={"Asignar cuenta a "+t.id} value="" onChange={e=>{
            const accountId=Number(e.target.value);
            if(e.target.value && confirm("¿Aplicar el movimiento #"+t.id+" a "+nameOf(accountId)+" y recalcular el saldo?"))
              save(()=>api.patchTxn(t.id,{accountId})).catch(()=>{});
          }}><option value="">Asignar cuenta</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>}
          {anchor==="sin-fecha" && <><input type="date" className="edit" {...monthRange(t.monthYear,t.monthNum)} aria-label={"Fecha para "+t.id} value={dates[t.id]||""} onChange={e=>setDates(d=>({...d,[t.id]:e.target.value}))}/><button type="button" className="ghost" disabled={!dates[t.id]} onClick={()=>setDate(t)}>Poner fecha</button></>}
          <a href={"#/mes/"+t.monthId+"#mov-"+t.id}>Editar #{t.id}</a>
          </div>
        </div>)}
      </div>)}
    </>}
  </section>;
}

import { useEffect, useRef, useState } from "react";
import { useDraftGuard } from "./draftGuard.js";
import { makeAssignmentPreview, grossAmount, verifyAssignmentPreview, verifyAssignmentUndo } from "./reconciliationBatch.js";
import "./reconciliationBatch.css";
import { pairKey, exclusionBlocker } from "../server/reconciliationReviews.js";
import { reconciliationFindings } from "./reconciliation.js";
import { money, fecha, hora12 } from "./format";
import { api } from "./api";
import { monthRange } from "./movimientosStats.js";

export function Review({state, anchor, save, showClear = false}) {
  const [pending, setPending] = useState(null);
  const [bulkAccount, setBulkAccount] = useState("");
  const [bulkPreview, setBulkPreview] = useState(null);
  const [bulkSelected, setBulkSelected] = useState(new Set());
  const [bulkAcknowledged, setBulkAcknowledged] = useState(false);
  const [bulkUndo, setBulkUndo] = useState(null);
  const [bulkFeedback, setBulkFeedback] = useState(null);
  const bulkLock = useRef(false);
  const atomic = typeof api.batchAccount === "function";
  useDraftGuard(Boolean(bulkPreview || pending === "bulk"));
  useEffect(()=>{
    if (anchor !== "sin-cuenta" && bulkPreview && !bulkLock.current) {
      setBulkPreview(null); setBulkSelected(new Set()); setBulkAcknowledged(false); setBulkFeedback(null);
    }
  },[anchor,bulkPreview]);
  const [dates, setDates] = useState({});
  const [selection,setSelection] = useState(null);
  const [reason,setReason] = useState("");
  const findings = reconciliationFindings(state);
  const { duplicatePairs, reviewedPairs, duplicateIds, withoutAccount, withoutDate,planConflictKeys } = findings;
  const unresolvedIds = new Set(withoutAccount.map(t => t.id));
  const exclusions = state.reconciliationExclusions || [];
  const groups = [
    ["duplicados", "Pares similares", duplicatePairs],
    ["revisados", "Son distintos", reviewedPairs],
    ["excluidos", "Exclusiones", exclusions],
    ["sin-cuenta", "Sin cuenta", withoutAccount.map(t => [t])],
    ["sin-fecha", "Sin fecha", withoutDate.map(t => [t])]
  ];
  const active = groups.find(([id]) => id === anchor);
  // Lo que falta revisar: coincidencias abiertas, sin cuenta y sin fecha (no las ya decididas).
  const toReview = duplicatePairs.length + withoutAccount.length + withoutDate.length;
  if (!active && !groups.some(g => g[2].length)) return showClear && <p className="rev-clear" role="status">Conciliación al día: sin pares repetidos, sin movimientos sin cuenta y sin movimientos sin fecha.</p>;
  const accounts = state.accounts.rows;
  const eligibleBulk = withoutAccount.filter(t => t.accountId == null);
  const selectedRows = bulkPreview?.rows.filter(t=>bulkSelected.has(t.id)) || [];
  const flaggedRows = selectedRows.filter(t=>t.duplicate);
  const nameOf = id => findings.accounts.get(id)?.name || (id == null ? "Sin cuenta" : "Cuenta no disponible");

  function openBulkPreview() {
    const account = accounts.find(a => String(a.id) === bulkAccount);
    if (!save || pending !== null || !account || !eligibleBulk.length) return;
    const preview = makeAssignmentPreview(findings,account);
    setBulkPreview(preview);
    // Candidate duplicates are never checked by default.
    setBulkSelected(new Set(preview.rows.filter(t=>!t.duplicate).map(t=>t.id)));
    setBulkAcknowledged(false);
    setBulkFeedback(null);
  }

  function cancelBulk() {
    setBulkPreview(null);
    setBulkSelected(new Set());
    setBulkAcknowledged(false);
    setBulkFeedback(null);
  }

  function toggleBulk(id) {
    setBulkSelected(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setBulkAcknowledged(false);
    setBulkFeedback(null);
  }

  async function assignAll() {
    if (!save || pending !== null || bulkLock.current || !bulkPreview || !selectedRows.length || (flaggedRows.length && !bulkAcknowledged)) return;
    const preview = bulkPreview;
    const ids = new Set(bulkSelected);
    bulkLock.current = true;
    setPending("bulk");
    setBulkFeedback(null);
    const applied = [];
    try {
      const result = await save(async () => {
        const expected = verifyAssignmentPreview(await api.state(), preview, ids);
        if (atomic) return api.batchAccount(expected,preview.account.id);
        // Node has no atomic/conditional batch endpoint. Revalidate every row
        // before patching and stop at the first error; report committed IDs.
        let result;
        for (const row of expected) {
          verifyAssignmentPreview(await api.state(), preview, new Set([row.id]), applied);
          result = await api.patchTxn(row.id,{accountId:preview.account.id});
          applied.push(row.id);
        }
        return result;
      });
      setBulkUndo(atomic ? result.inverse : null);
      cancelBulk();
      setBulkAccount("");
      setBulkFeedback({ text: `Cuenta asignada a ${selectedRows.length} movimiento${selectedRows.length===1?"":"s"}.`, error: false });
    } catch (error) {
      if (atomic) {
        setBulkFeedback({ text: error.message + " No se aplicó ningún movimiento.", error: true });
      } else {
        const remaining = [...ids].filter(id=>!applied.includes(id));
        // Refresh through the existing save path so already applied rows don't
        // appear to remain pending when the last HTTP request failed.
        if (applied.length) {
          try { await save(() => api.state()); } catch { /* Keep explicit IDs in the report. */ }
        }
        cancelBulk();
        setBulkFeedback({ text: `El proceso se detuvo. Confirmados: ${applied.length ? applied.map(id=>"#"+id).join(", ") : "ninguno"}. No confirmados: ${remaining.map(id=>"#"+id).join(", ")}. Revisa antes de reintentar. ${error.message}`, error: true });
      }
    } finally {
      bulkLock.current = false;
      setPending(null);
    }
  }

  async function undoBulk() {
    if (!save || pending !== null || bulkLock.current || !atomic || !bulkUndo) return;
    if (!confirm("¿Deshacer la asignación de las " + bulkUndo.length + " filas completas?")) return;
    bulkLock.current = true;
    setPending("bulk");
    setBulkFeedback(null);
    try {
      await save(async () => api.batchAccount(verifyAssignmentUndo(await api.state(),bulkUndo),null));
      setBulkFeedback({ text: "Asignación deshecha. Los movimientos vuelven a estar sin cuenta.", error: false });
      setBulkUndo(null);
    } catch (error) {
      setBulkFeedback({ text: error.message + " No se deshizo ningún movimiento.", error: true });
    } finally {
      bulkLock.current = false;
      setPending(null);
    }
  }

  function setDate(t) {
    const date = dates[t.id];
    if (!save || pending !== null || !date) return;
    setPending(t.id);
    save(() => api.patchTxn(t.id, { date })).then(() => setDates(d => ({ ...d, [t.id]: "" }))).catch(() => {}).finally(() => setPending(null));
  }

  async function assign(t, rawId) {
    const account = accounts.find(a => String(a.id) === rawId);
    if (!account || pending !== null) return;
    const possibleDuplicate = duplicateIds.has(t.id);
    const message = "¿Aplicar el movimiento #" + t.id + " (" +
      money(t.amount, {digits:2}) + ") a " + account.name + " y recalcular el saldo?";
    if (!confirm(message + (possibleDuplicate
      ? "\n\nTiene una coincidencia pendiente. Confirma primero que son movimientos diferentes; asignarlo podría duplicar el efecto en el saldo."
      : ""))) return;
    setPending(t.id);
    try { await save(() => api.patchTxn(t.id, { accountId: account.id })); }
    catch { /* App displays the error; do not hide the review item. */ }
    finally { setPending(null); }
  }

  async function decide(pair, action) {
    if (!save || pending !== null) return;
    const message = action === "distinct"
      ? "¿Confirmas que estos dos registros son movimientos distintos? Ambos seguirán incluidos en tus saldos y podrás reabrir la revisión."
      : "¿Volver a revisar esta coincidencia? No se modificará ningún movimiento.";
    if (!confirm(message)) return;
    setPending(pairKey(...pair));
    try { await save(() => api.reviewDuplicate({ action, ids: pair.map(t => t.id), key: pairKey(...pair) })); }
    catch { /* App displays the error. */ }
    finally { setPending(null); }
  }

  function beginExclusion(pair, keepId) {
    setSelection({key:pairKey(...pair),keepId});
    setReason("");
  }

  function blockerFor(pair, keepId) {
    const keep = pair.find(t=>t.id===keepId), exclude = pair.find(t=>t.id!==keepId);
    const blocker = exclusionBlocker(keep,exclude,accounts,state.plans?.rows || []);
    if (blocker) return blocker;
    if (exclusions.some(e=>e.status !== "stale" && (e.keepId === exclude.id || e.excludeId === keep.id || e.excludeId === exclude.id)))
      return "Primero restaura la exclusión relacionada.";
    return null;
  }

  async function confirmExclusion(pair) {
    if (!save || pending !== null || !selection || selection.key !== pairKey(...pair) || !reason.trim() || blockerFor(pair,selection.keepId)) return;
    setPending(selection.key);
    try {
      await save(()=>api.reviewDuplicate({action:"exclude",ids:pair.map(t=>t.id),key:selection.key,
        keepId:selection.keepId,excludeId:pair.find(t=>t.id!==selection.keepId).id,reason:reason.trim()}));
      setSelection(null); setReason("");
    } catch { /* App displays error, keep the confirmation open. */ }
    finally { setPending(null); }
  }

  async function restore(event) {
    if (!save || pending !== null) return;
    const message = event.status === "conflict" ? "¿Cancelar las exclusiones incompatibles relacionadas? Ningún movimiento se eliminará." :
      "¿Cancelar esta exclusión? Si estaba aplicada, el movimiento volverá a contar en todos los totales.";
    if (!confirm(message)) return;
    setPending(event.eventIds[0]);
    try { await save(()=>api.reviewDuplicate({action:"restore",eventIds:event.eventIds})); }
    catch { /* App displays error. */ }
    finally { setPending(null); }
  }

  function exclusionPreview(pair) {
    if (selection?.key !== pairKey(...pair)) return null;
    const excluded = pair.find(t=>t.id!==selection.keepId);
    const month = state.ledger.find(m=>m.month.id===excluded.monthId);
    const account = findings.accounts.get(excluded.accountId);
    const amount = Number(excluded.amount);
    const flowDelta = excluded.section === "ingreso" ? -amount : amount;
    const accountDelta = account?.kind === "tarjeta" && ["ingreso","fijo","variable"].includes(excluded.section) ? -amount : flowDelta;
    const blocker = blockerFor(pair,selection.keepId);
    return <div className="pay-box" style={{marginTop:12,padding:12}}>
      <h4>Conservar #{selection.keepId} · Excluir #{excluded.id}</h4>
      <p>El registro excluido se conserva como evidencia, pero no participa en los cálculos.</p>
      {month && <p>Flujo de {month.month.label}: <strong>{money(month.flow,{digits:2})} → {money(month.flow+flowDelta,{digits:2})}</strong></p>}
      {account ? <p>Saldo registrado · {account.name}: <strong>{money(account.balance,{digits:2})} → {money(account.balance+accountDelta,{digits:2})}</strong></p> : <p>Sin cuenta válida: el saldo de cuenta no cambia.</p>}
      <label>Motivo de la exclusión<textarea className="edit" style={{display:"block",width:"100%",boxSizing:"border-box"}} rows={2} maxLength={300} value={reason}
        placeholder="Ej. Se importó dos veces el mismo comprobante" onChange={e=>setReason(e.target.value)}/></label>
      {blocker && <p role="alert">{blocker}</p>}
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}>
        <button type="button" className="btn" disabled={pending !== null || !reason.trim() || !!blocker} onClick={()=>confirmExclusion(pair)}>Confirmar exclusión</button>
        <button type="button" className="btn" disabled={pending !== null} onClick={()=>{setSelection(null);setReason("");}}>Cancelar</button>
      </div>
    </div>;
  }

  return <section className="pay-box rev-box" id={active?.[0]}>
    <h2>Conciliación · todos los meses <small>{toReview ? toReview+" por revisar" : "al día"}</small></h2>
    <nav className="rev-nav" aria-label="Alertas de conciliación">
      {groups.map(([id,label,list]) => <a key={id} href={"#/detalle#"+id}
        aria-current={active?.[0] === id ? "page" : undefined}
        className={"rev-tab"+(active?.[0]===id?" rev-tab-on":"")+(list.length?"":" rev-tab-empty")}>{label} <b>{list.length}</b></a>)}
    </nav>
    {!active && <p className="hint">Toca un filtro para ver y arreglar esos movimientos.</p>}
    {!!withoutAccount.length && <p role="status" className="rev-note">El disponible es provisional hasta que asignes cuenta a {withoutAccount.length === 1 ? "1 movimiento" : withoutAccount.length+" movimientos"} ({money(withoutAccount.reduce((s,t)=>s+(Number(t.amount)||0),0))}).</p>}
    {!active && !!duplicatePairs.length && <p>Revisa las coincidencias antes de asignar cuentas o corregir registros.</p>}
    {active && <>
      <h3>{active[1]}</h3>
      {anchor === "duplicados" && <p>Coinciden datos del libro o se confirmó el mismo previsto desde dos dispositivos. Son candidatos, no duplicados confirmados. Compara el comprobante, hora y método; no se elimina nada automáticamente.</p>}
      {anchor === "revisados" && <p>Confirmaste que estos movimientos son distintos. Ambos cuentan en tus saldos; puedes reabrir cualquier coincidencia.</p>}
      {anchor === "excluidos" && <p>Una exclusión conserva ambos registros. Si cambia la evidencia o hay conflicto, el registro vuelve a contar hasta resolverlo.</p>}
      {anchor === "sin-cuenta" && save && (eligibleBulk.length > 1 || bulkPreview || bulkUndo || bulkFeedback) && <section className="rev-batch" aria-label="Asignar cuenta en grupo">
        {bulkUndo && <button type="button" className="ghost" disabled={pending !== null || Boolean(bulkPreview)} onClick={undoBulk}>Deshacer asignación del grupo ({bulkUndo.length})</button>}
        {!bulkPreview && eligibleBulk.length > 1 && accounts.length > 0 && <div className="rev-bulk">
          <select className="edit" aria-label="Cuenta para todos" value={bulkAccount} disabled={pending !== null} onChange={e=>setBulkAccount(e.target.value)}><option value="">Elegir cuenta para el grupo</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button type="button" className="ghost" disabled={!bulkAccount || pending !== null} onClick={openBulkPreview}>Revisar grupo ({eligibleBulk.length})</button>
        </div>}
        {withoutAccount.length > eligibleBulk.length && <p className="hint">Los movimientos con una referencia de cuenta inválida deben corregirse por separado.</p>}
        {bulkPreview && <>
          <h4>Revisar asignación a {bulkPreview.account.name}</h4>
          <p className="hint">Selecciona las filas que pertenecen realmente a esta cuenta. No se crean ni borran movimientos.</p>
          <dl className="rev-batch-summary">
            <div><dt>Movimientos seleccionados</dt><dd>{selectedRows.length} de {bulkPreview.rows.length}</dd></div>
            <div><dt>Importe bruto (no es saldo neto)</dt><dd>{money(grossAmount(selectedRows),{digits:2})}</dd></div>
            <div><dt>Coincidencias seleccionadas</dt><dd>{flaggedRows.length}</dd></div>
          </dl>
          {bulkPreview.rows.some(row=>row.duplicate) && <p className="hint warn-text">Las posibles coincidencias se apartan por defecto. <a href="#/detalle#duplicados">Revisar pares similares</a></p>}
          <div className="rev-batch-list">
            {bulkPreview.rows.map(row=><label key={row.id} className="rev-batch-item">
              <input type="checkbox" aria-label={`Seleccionar #${row.id}`} checked={bulkSelected.has(row.id)} disabled={pending !== null} onChange={()=>toggleBulk(row.id)}/>
              <span><strong>#{row.id} · {row.name || "Sin concepto"} · {money(row.amount,{digits:2})}</strong>
                <small>{row.date ? fecha(row.date) : "Sin fecha"} · {row.section}{row.duplicate ? " · Posible duplicado" : ""}</small></span>
            </label>)}
          </div>
          {flaggedRows.length > 0 && <label className="rev-batch-item"><input type="checkbox" checked={bulkAcknowledged} disabled={pending !== null} onChange={e=>setBulkAcknowledged(e.target.checked)}/> <span>Confirmo que revisé las coincidencias y que son movimientos distintos.</span></label>}
          {!atomic && <p className="hint warn-text">En este servidor se guardan las filas una por una. Si alguna falla, las anteriores pueden quedar aplicadas. No hay deshacer del grupo.</p>}
          <div className="rev-bulk">
            <button type="button" className="ghost" disabled={pending !== null} onClick={cancelBulk}>Cancelar asignación</button>
            <button type="button" disabled={pending !== null || !selectedRows.length || (flaggedRows.length > 0 && !bulkAcknowledged)} onClick={assignAll}>{pending === "bulk" ? "Guardando…" : "Aplicar asignación ("+selectedRows.length+")"}</button>
          </div>
        </>}
        {bulkFeedback && <p className={bulkFeedback.error?"warn-text":"hint"} role={bulkFeedback.error?"alert":"status"}>{bulkFeedback.text}</p>}
      </section>}
      {!active[2].length && <p>Sin pendientes en este filtro.</p>}
      {anchor === "excluidos" ? exclusions.map(event=><div key={event.eventIds[0]} style={{borderBottom:"1px solid currentColor",paddingBlock:12}}>
        <strong>{event.status === "active" ? "Excluido de los totales" : "En revisión · no se aplica"} · #{event.excludeId}</strong>
        <p>{event.exclude?.name || "Registro no disponible"} · {event.exclude?.date ? fecha(event.exclude.date) : "Sin fecha"} · {event.exclude ? money(event.exclude.amount,{digits:2}) : "Sin importe"} · Conservado #{event.keepId}</p>
        <p>Motivo: {event.reason} · {fecha(event.at.slice(0,10))}</p>
        {event.blocker && <p role="alert">{event.blocker}</p>}
        {event.keep && <a href={"#/mes/"+event.keep.monthId+"#mov-"+event.keep.id}>Ver registro conservado</a>}
        {" "}{save && <button type="button" className="btn" disabled={pending !== null} onClick={()=>restore(event)}>{event.status === "conflict" ? "Cancelar exclusiones en conflicto" : event.status === "active" ? "Restaurar movimiento" : "Cancelar decisión"}</button>}
      </div>) : active[2].map(pair => <div key={pair.map(t => t.id).join("-")} className="rev-row" style={{display:"block"}}>
        {pair.length === 2 && <p><strong>{planConflictKeys.has(pairKey(...pair))?"Confirmaciones simultáneas del mismo previsto":pair.some(t => unresolvedIds.has(t.id)) ? "Coincidencia con cuenta por resolver" : "Coincidencia en la misma cuenta"}</strong></p>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:12}}>
          {pair.map(t => <div key={t.id} style={{overflowWrap:"anywhere"}}>
            <strong>#{t.id} · {t.name || "Sin concepto"} · {money(t.amount,{digits:2})}</strong>
            <p>{t.monthLabel ? t.monthLabel+" · " : ""}{t.date ? fecha(t.date) : "Sin fecha"} {hora12(t.time)} · {t.section || "Sin sección"} · {nameOf(t.accountId)}</p>
            <p>Método: {t.method || "Sin registrar"} · Nota: {t.notes || "Sin nota"}</p>
            {unresolvedIds.has(t.id) && anchor !== "duplicados" && duplicateIds.has(t.id) &&
              <p><a href="#/detalle#duplicados">Comparar coincidencia antes de asignar →</a></p>}
            {unresolvedIds.has(t.id) && (accounts.length
              ? <select className="edit" aria-label={"Asignar cuenta a "+t.id} value=""
                  disabled={pending !== null || Boolean(bulkPreview)} onChange={e => assign(t,e.target.value)}>
                  <option value="">{pending === t.id ? "Guardando…" : "Asignar cuenta"}</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              : <p>Primero <a href="#/cuentas#nueva-cuenta">agrega una cuenta</a> para poder asignarla.</p>)}
            {anchor === "sin-fecha" && save && <><input type="date" className="edit" {...monthRange(t.monthYear,t.monthNum)} aria-label={"Fecha para "+t.id} value={dates[t.id]||""} onChange={e=>setDates(d=>({...d,[t.id]:e.target.value}))}/>
              <button type="button" className="ghost" disabled={!dates[t.id] || pending !== null} onClick={()=>setDate(t)}>{pending === t.id ? "Guardando…" : "Poner fecha"}</button></>}
            {" "}<a href={"#/mes/"+t.monthId+"#mov-"+t.id}>Editar #{t.id}</a>
          </div>)}
        </div>
        {pair.length === 2 && save && <button type="button" className="btn" style={{marginTop:12}} disabled={pending !== null}
          onClick={() => decide(pair, anchor === "revisados" ? "reopen" : "distinct")}>
          {pending === pairKey(...pair) ? "Guardando…" : anchor === "revisados" ? "Reabrir revisión" : "Son distintos"}
        </button>}
        {anchor === "duplicados" && pair.length === 2 && save && <>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:8}}>
            {pair.map(keep=><button key={keep.id} type="button" className="btn" disabled={pending !== null || !!blockerFor(pair,keep.id)}
              title={blockerFor(pair,keep.id) || "Seleccionar el registro correcto"} onClick={()=>beginExclusion(pair,keep.id)}>Conservar #{keep.id} y excluir #{pair.find(t=>t.id!==keep.id).id}</button>)}
          </div>
          {pair.every(t=>blockerFor(pair,t.id)) && <p>{blockerFor(pair,pair[0].id)} {blockerFor(pair,pair[1].id)!==blockerFor(pair,pair[0].id) ? blockerFor(pair,pair[1].id) : ""}</p>}
          {exclusionPreview(pair)}
        </>}
      </div>)}
    </>}
  </section>;
}

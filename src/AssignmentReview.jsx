import { grossAmount } from "./reconciliationBatch.js";
import { money, fecha } from "./format";
import "./reconciliationBatch.css";

/** One confirmation surface for all account assignment entry points. Only
 * the scope of the preview changes (all unassigned or selected movements). */
export default function AssignmentReview({ preview, selected, acknowledged, pending, saving, atomic = true,
  scopeChanged = false, onToggle, onAcknowledge, onCancel, onApply }) {
  const selectedRows = preview.rows.filter(row => selected.has(row.id));
  const flaggedRows = selectedRows.filter(row => row.duplicate);
  return <>
    <h4>Revisar asignación a {preview.account.name}</h4>
    <p className="hint">Selecciona las filas que pertenecen realmente a esta cuenta. No se crean ni borran movimientos.</p>
    <dl className="rev-batch-summary">
      <div><dt>Movimientos seleccionados</dt><dd>{selectedRows.length} de {preview.rows.length}</dd></div>
      <div><dt>Importe bruto (no es saldo neto)</dt><dd>{money(grossAmount(selectedRows),{digits:2})}</dd></div>
      <div><dt>Coincidencias seleccionadas</dt><dd>{flaggedRows.length}</dd></div>
    </dl>
    {preview.rows.some(row=>row.duplicate) && <p className="hint warn-text">Las posibles coincidencias se apartan por defecto. <a href="#/detalle#duplicados">Revisar pares similares</a></p>}
    <div className="rev-batch-list">
      {preview.rows.map(row=><label key={row.id} className="rev-batch-item">
        <input type="checkbox" aria-label={`Seleccionar #${row.id}`} checked={selected.has(row.id)} disabled={pending || scopeChanged} onChange={()=>onToggle(row.id)}/>
        <span><strong>#{row.id} · {row.name || "Sin concepto"} · {money(row.amount,{digits:2})}</strong>
          <small>{row.date ? fecha(row.date) : "Sin fecha"} · {row.section}{row.duplicate ? " · Posible duplicado" : ""}</small></span>
      </label>)}
    </div>
    {flaggedRows.length > 0 && <label className="rev-batch-item"><input type="checkbox" checked={acknowledged} disabled={pending || scopeChanged} onChange={e=>onAcknowledge(e.target.checked)}/> <span>Confirmo que revisé las coincidencias y que son movimientos distintos.</span></label>}
    {!atomic && <p className="hint warn-text">En este servidor se guardan las filas una por una. Si alguna falla, las anteriores pueden quedar aplicadas. No hay deshacer del grupo.</p>}
    {scopeChanged && <p className="warn-text" role="alert">La selección de movimientos cambió. Cancela y vuelve a revisar el grupo.</p>}
    <div className="rev-bulk">
      <button type="button" className="ghost" disabled={pending} onClick={onCancel}>Cancelar asignación</button>
      <button type="button" disabled={pending || scopeChanged || !selectedRows.length || (flaggedRows.length > 0 && !acknowledged)} onClick={onApply}>{saving ? "Guardando…" : "Aplicar asignación ("+selectedRows.length+")"}</button>
    </div>
  </>;
}

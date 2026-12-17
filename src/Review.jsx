import { useState } from "react";
import { pairKey } from "../server/reconciliationReviews.js";
import { reconciliationFindings } from "./reconciliation.js";
import { money, fecha } from "./format";
import { api } from "./api";

export function Review({state, anchor, save}) {
  const [pending, setPending] = useState(null);
  const findings = reconciliationFindings(state);
  const { duplicatePairs, reviewedPairs, duplicateIds, withoutAccount, withoutDate } = findings;
  const unresolvedIds = new Set(withoutAccount.map(t => t.id));
  const groups = [
    ["duplicados", "Pares similares", duplicatePairs],
    ["revisados", "Son distintos", reviewedPairs],
    ["sin-cuenta", "Sin cuenta", withoutAccount.map(t => [t])],
    ["sin-fecha", "Sin fecha", withoutDate.map(t => [t])]
  ];
  const active = groups.find(([id]) => id === anchor);
  if (!active && !groups.some(g => g[2].length)) return null;
  const accounts = state.accounts.rows;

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

  return <section className="pay-box" id={active?.[0]}>
    <h2>Conciliación · todos los meses</h2>
    <nav aria-label="Alertas de conciliación" style={{display:"flex",gap:16,flexWrap:"wrap"}}>
      {groups.map(([id,label,list]) => <a key={id} href={"#/detalle#"+id}
        aria-current={active?.[0] === id ? "page" : undefined}>{label} ({list.length})</a>)}
    </nav>
    {!!withoutAccount.length && <p role="status">Disponible provisional hasta corregir las cuentas.</p>}
    {!active && !!duplicatePairs.length && <p>Revisa las coincidencias antes de asignar cuentas o corregir registros.</p>}
    {active && <>
      <h3>{active[1]}</h3>
      {anchor === "duplicados" && <p>Coinciden fecha, concepto, importe y sección, con la misma cuenta o una cuenta por resolver. Son candidatos, no duplicados confirmados. Compara el comprobante, hora y método; no se elimina nada automáticamente.</p>}
      {anchor === "revisados" && <p>Confirmaste que estos movimientos son distintos. Ambos cuentan en tus saldos; puedes reabrir cualquier coincidencia.</p>}
      {!active[2].length && <p>Sin pendientes en este filtro.</p>}
      {active[2].map(pair => <div key={pair.map(t => t.id).join("-")} style={{borderBottom:"1px solid currentColor",paddingBlock:12}}>
        {pair.length === 2 && <p><strong>{pair.some(t => unresolvedIds.has(t.id)) ? "Coincidencia con cuenta por resolver" : "Coincidencia en la misma cuenta"}</strong></p>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:12}}>
          {pair.map(t => <div key={t.id} style={{overflowWrap:"anywhere"}}>
            <strong>#{t.id} · {t.name || "Sin concepto"} · {money(t.amount,{digits:2})}</strong>
            <p>{t.date ? fecha(t.date) : "Sin fecha"} {t.time || ""} · {t.section || "Sin sección"} · {findings.accounts.get(t.accountId)?.name || (t.accountId == null ? "Sin cuenta" : "Cuenta no disponible")}</p>
            <p>Método: {t.method || "Sin registrar"} · Nota: {t.notes || "Sin nota"}</p>
            {unresolvedIds.has(t.id) && anchor !== "duplicados" && duplicateIds.has(t.id) &&
              <p><a href="#/detalle#duplicados">Comparar coincidencia antes de asignar →</a></p>}
            {unresolvedIds.has(t.id) && (accounts.length
              ? <select className="edit" aria-label={"Asignar cuenta a "+t.id} value=""
                  disabled={pending !== null} onChange={e => assign(t,e.target.value)}>
                  <option value="">{pending === t.id ? "Guardando…" : "Asignar cuenta"}</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              : <p><a href="#/cuentas">Crear una cuenta</a> para conciliar.</p>)}
            {" "}<a href={"#/mes/"+t.monthId+"#mov-"+t.id}>Editar #{t.id}</a>
          </div>)}
        </div>
        {pair.length === 2 && save && <button type="button" className="btn" style={{marginTop:12}} disabled={pending !== null}
          onClick={() => decide(pair, anchor === "revisados" ? "reopen" : "distinct")}>
          {pending === pairKey(...pair) ? "Guardando…" : anchor === "revisados" ? "Reabrir revisión" : "Son distintos"}
        </button>}
      </div>)}
    </>}
  </section>;
}

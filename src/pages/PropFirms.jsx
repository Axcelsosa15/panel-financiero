import { ExpandableCard } from "../simple/PressableCard.jsx";
import KpiRows from "../simple/KpiRows.jsx";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { api } from "../api";
import { money, cuenta, fecha } from "../format";
import { DateEdit, Edit } from "../ui";
import EmptyState from "../EmptyState";
import BotonAccion from "../BotonAccion.jsx";
import { useSubmitLock } from "../useSubmitLock.js";
import { byFirm, daysSince, passRate, propAmountCents, propCashEvidence, propDateState, propEvidenceReason, sumMoney, unpaidPayouts, propPayoutRecorded, propPayoutCandidate, burnedWithRecordedPayout, countsAsPassed, propFinished } from "../propFirmsStats";
import "./patrimonio.css";

const STATUSES = [
  ["activa", "Activa"],
  ["aprobada", "Aprobada"],
  ["pagada", "Pagada"],
  ["quemada", "Quemada"],
];
const PLURAL = { activa: "activas", aprobada: "aprobadas", pagada: "pagadas", quemada: "quemadas" };
const CHIP_TONE = { activa: "", aprobada: "traffic-ok", pagada: "traffic-ok", quemada: "traffic-warn" };

/**
 * Solo el orden en pantalla: primero lo que sigue vivo. Un pago anotado que
 * todavía no cuenta va antes que lo cerrado, aunque la cuenta esté quemada.
 */
const conPagoSinContar = (row,today) => !propPayoutRecorded(row,today) && (propAmountCents(row.payoutAmount) ?? 0) > 0;
const turno = (row,today) => (row.status === "activa" ? 0 : row.status === "aprobada" ? 1 : conPagoSinContar(row,today) ? 2 : row.status === "pagada" ? 3 : 4);
const porTurno = (a,b,today) => turno(a,today) - turno(b,today) || String(b.purchaseDate || "").localeCompare(String(a.purchaseDate || "")) || b.id - a.id;

const pct = (value) => `${Math.round(value * 100)}%`;

export default function PropFirms({ state, save }) {
  const props = state.propFirms || { rows: [], spent: 0, payouts: 0, net: 0, quemada: 0, passed: 0, count: 0, activa: 0, aprobada: 0, pagada: 0 };
  const [firmName, setFirmName] = useState("");
  const [label, setLabel] = useState("");
  const [cost, setCost] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(state.today || "");
  const [status, setStatus] = useState("activa");
  const [filter, setFilter] = useState("todas");
  const [verQuemadas, setVerQuemadas] = useState(false);
  const [creada, setCreada] = useState("");
  const createLock = useSubmitLock(), paidLock = useSubmitLock();
  const [pagadaId, setPagadaId] = useState(null);
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(Boolean(firmName.trim() || label.trim() || String(cost).trim()) || createLock.busy);

  const rows = props.rows || [];
  const rate = passRate(rows,state.today);
  const cash = propCashEvidence(rows,state.today);
  const recordedPayouts=rows.filter(row=>propCashEvidence([row],state.today).payouts>0).length;
  const finished = rows.filter(propFinished).length;
  const firms = byFirm(rows,state.today);
  const pending = unpaidPayouts(rows,state.today);
  const pendingTotal = sumMoney(pending, (row) => row.payoutAmount);
  const shown = (filter === "todas" ? rows : rows.filter((row) => row.status === filter)).slice().sort((a,b)=>porTurno(a,b,state.today));
  // Al filtrar por Quemadas ya las pediste: ahí no se esconden.
  const plegadas = filter === "todas" ? shown.filter((row) => turno(row,state.today) === 4) : [];
  const visibles = shown.filter((row) => !plegadas.includes(row));
  const shownCash = propCashEvidence(shown,state.today);
  const firmList = [...new Set(rows.map((row) => String(row.firmName || "").trim()).filter(Boolean))];

  // save() enseña el error; el campo vuelve solo al valor guardado.
  const cambiar = (row, body) => save(() => api.patchPropEval(row.id, body)).catch(() => {});
  const markPaid = (row) => paidLock.run(async () => {
    setPagadaId(row.id);
    // La base pone la fecha de pago de hoy si falta (L2-17), igual que el selector.
    await cambiar(row, { status: "pagada" });
  });

  const fila = (row) => {
      const days = row.status === "activa" ? daysSince(row.purchaseDate, state.today) : null;
      const notCounted = conPagoSinContar(row,state.today);
      const purchaseTiming=propDateState(row.purchaseDate,state.today), paymentTiming=propDateState(row.payoutDate,state.today);
      return (
      <tr key={row.id} className={row.status === "quemada" ? "missing" : ""}>
        <td className="name" data-label="Firma">
          <Edit label={`Firma ${row.firmName}`} value={row.firmName} onSave={(value) => save(() => api.patchPropEval(row.id, { firmName: value }))} />
        </td>
        <td data-label="Etiqueta">
          <Edit label={`Etiqueta de ${row.firmName}`} value={row.label} placeholder="—" onSave={(value) => save(() => api.patchPropEval(row.id, { label: value }))} />
        </td>
        <td data-label="Costo">
          <Edit kind="number" label={`Costo de ${row.firmName}`} value={row.cost} onSave={(value) => save(() => api.patchPropEval(row.id, { cost: value }))} />
        </td>
        <td data-label="Compra">
          <DateEdit required={false} label={`Fecha de compra de ${row.firmName}`} value={row.purchaseDate || ""} onSave={(value) => save(() => api.patchPropEval(row.id, { purchaseDate: value || null }))} />
          {days !== null && <span className="hint pf-age">{days === 0 ? "Comprada hoy" : `Activa hace ${cuenta(days, "día", "días")}`}</span>}
          {["future","invalid"].includes(purchaseTiming) && <span className="hint pf-age">{purchaseTiming==="future"?"Compra futura · no cuenta hoy":"Fecha de compra por confirmar"}</span>}
        </td>
        <td data-label="Estado">
          <select
            className="edit"
            aria-label={`Estado de ${row.firmName}`}
            value={row.status}
            onChange={({ target: { value } }) => { if (value === "quemada") setVerQuemadas(true); cambiar(row, { status: value }); }}
          >
            {STATUSES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </td>
        <td data-label="Pago">
          <Edit kind="number" label={`Pago de ${row.firmName}`} value={row.payoutAmount} onSave={(value) => save(() => api.patchPropEval(row.id, { payoutAmount: value }))} />
          {notCounted && <span className="hint pf-age">{row.status==="quemada"?"Pago por confirmar · revisa la fecha de cobro":"No cuenta hasta marcarla «Pagada»"}</span>}
          {burnedWithRecordedPayout(row,state.today) && <span className="hint pf-age">Cobro registrado · la cuenta está quemada</span>}
        </td>
        <td data-label="Fecha pago">
          <DateEdit required={false} label={`Fecha de pago de ${row.firmName}`} value={row.payoutDate || ""} onSave={(value) => save(() => api.patchPropEval(row.id, { payoutDate: value || null }))} />
          {propPayoutCandidate(row) && ["future","invalid"].includes(paymentTiming) && <span className="hint pf-age">{paymentTiming==="future"?"Pago futuro · no recibido hoy":"Fecha de pago por confirmar"}</span>}
        </td>
        <td data-label="Notas">
          <Edit label={`Notas de ${row.firmName}`} value={row.notes} placeholder="Notas" onSave={(value) => save(() => api.patchPropEval(row.id, { notes: value }))} />
        </td>
        <td data-label="">
          <button
            className="danger"
            type="button"
            onClick={() => {
              const extra = propCashEvidence([row],state.today).payouts > 0 ? ` Su pago de ${money(row.payoutAmount)} deja de sumar.` : "";
              if (window.confirm(`¿Eliminar ${row.firmName}${row.label ? ` (${row.label})` : ""}${row.purchaseDate ? ` del ${fecha(row.purchaseDate)}` : ""}?${extra}`)) {
                save(() => api.deletePropEval(row.id)).catch(() => {});
              }
            }}
          >
            Quitar
          </button>
        </td>
      </tr>
      );
  };

  return (
    <main className="tower propfirms-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio</p>
          <h1>Fondeo</h1>
        </div>
        <p className="sub tower-brief">Evaluaciones de fondeo · no entran en el flujo del mes</p>
      </header>
      <WorkflowBar />

      <PanelWorkspace page="fondeo" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Resumen de fondeo" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Resumen fondeo">
        <ExpandableCard as="article" className="ops-cell" label="Gastado" summary={<>
          <div className="ops-label">Gastado</div>
          <div className="ops-value">{money(cash.spentKnown ? cash.spent : null)}</div>
          <div className="ops-meta">En {cuenta(props.count, "evaluación", "evaluaciones")}{cash.missingCosts ? ` · ${cuenta(cash.missingCosts, "costo por confirmar", "costos por confirmar")}` : ""}{cash.costDates ? " · fechas por confirmar" : !cash.missingCosts && props.count ? ` · ${money(cash.spent / props.count)} cada una` : ""}</div>
        </>} details={<KpiRows rows={rows.map(r=>{const e=propCashEvidence([r],state.today);return [r.firmName+(r.label?" · "+r.label:""),e.spentKnown?money(e.spent):"Costo o fecha por confirmar"];})} note="Costo de cada evaluación registrada, con fechas futuras o imposibles excluidas."/>} />
        <ExpandableCard as="article" className="ops-cell" label="Aprobadas" summary={<>
          <div className="ops-label">Aprobadas</div>
          <div className="ops-value">{props.passed}</div>
          <div className="ops-meta">{rate === null ? "Ninguna terminada todavía" : `Apruebas ${pct(rate)} de ${cuenta(finished, "terminada", "terminadas")}`} · {cuenta(recordedPayouts, "cobro registrado", "cobros registrados")}</div>
        </>} details={<KpiRows rows={rows.filter(r=>countsAsPassed(r,state.today)).map(r=>[r.firmName+(r.label?" · "+r.label:""),r.status==="quemada"?"Cobro registrado · quemada":r.status==="pagada"?"Pagada":"Aprobada"])} note="Cada evaluación terminada cuenta una vez. Una cuenta quemada conserva su aprobación si tiene un cobro registrado con fecha no futura."/>} />
        <ExpandableCard as="article" className={`ops-cell ${props.quemada ? "ops-warn" : ""}`} label="Quemadas" summary={<>
          <div className="ops-label">Quemadas</div>
          <div className="ops-value">{props.quemada}</div>
          <div className="ops-meta">{props.activa ? `${cuenta(props.activa, "sigue activa", "siguen activas")}` : "Ninguna activa ahora"}</div>
        </>} details={<KpiRows rows={rows.filter(r=>r.status==="quemada").map(r=>[r.firmName+(r.label?" · "+r.label:""),"Quemada"])} note="Evaluaciones marcadas Quemada."/>} />
        <ExpandableCard as="article" className={`ops-cell ${cash.provisional ? "ops-warn" : cash.net >= 0 ? "ops-good" : "ops-warn"}`} label="Pagos recibidos" summary={<>
          <div className="ops-label">Pagos recibidos</div>
          <div className="ops-value">{money(cash.payoutsKnown ? cash.payouts : null)}</div>
          <div className="ops-meta">{cash.provisional ? cash.netKnown ? `Neto parcial ${money(cash.net)} · ${propEvidenceReason(cash)}` : "Neto por confirmar" : cash.net >= 0 ? `Ganancia neta ${money(cash.net)}` : `Pérdida neta ${money(-cash.net)}`}</div>
        </>} details={<KpiRows rows={rows.filter(propPayoutCandidate).map(r=>{const e=propCashEvidence([r],state.today);return [r.firmName+(r.label?" · "+r.label:""),e.payoutsKnown?money(e.payouts):"Pago o fecha por confirmar"];})} note="Pagos marcados Pagada y cobros positivos con fecha no futura en cuentas quemadas. Fechas futuras o inválidas quedan por confirmar; un legado Pagada sin fecha es un importe registrado, no un cobro recibido hoy."/>} />
      </section>

      <section className="traffic-board pf-filter" role="group" aria-label="Filtrar evaluaciones por estado">
        <button type="button" className="traffic-chip" aria-pressed={filter === "todas"} onClick={() => setFilter("todas")}>
          {cuenta(props.count, "en total", "en total")}
        </button>
        {STATUSES.map(([value]) => (
          <button
            key={value}
            type="button"
            className={`traffic-chip ${value === "quemada" ? (props.quemada ? CHIP_TONE[value] : "") : CHIP_TONE[value]}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(filter === value ? "todas" : value)}
          >
            {cuenta(props[value] || 0, value, PLURAL[value])}
          </button>
        ))}
      </section>

      {pending.length > 0 && (
        <section className="guard-hint pf-pending" aria-label="Pagos que no cuentan">
          <p>
            {pending.length === 1
              ? `Anotaste un pago de ${money(pendingTotal)} en una evaluación sin cobro confirmado, así que no suma en Pagos recibidos.`
              : `Anotaste ${money(pendingTotal)} en ${pending.length} evaluaciones sin cobro confirmado, así que no suman en Pagos recibidos.`}
          </p>
          <ul>
            {pending.map((row) => (
              <li key={row.id}>
                <span>{row.firmName}{row.label ? ` · ${row.label}` : ""} · {money(row.payoutAmount)}</span>
                <BotonAccion ocupado={paidLock.busy && pagadaId === row.id} disabled={paidLock.busy} onClick={() => markPaid(row)}>Marcar pagada</BotonAccion>
              </li>
            ))}
          </ul>
        </section>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="create" label="Nueva evaluación" minSpan={6}>
      <h2 id="nueva">Nueva evaluación</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = firmName.trim();
          if (!next) return;
          setCreada("");
          createLock.run(() => save(() => api.createPropEval({
            firmName: next,
            label: label.trim() || null,
            cost: cost === "" ? null : cost,
            purchaseDate: purchaseDate || null,
            status,
          })).then(() => {
            setCreada(`Agregada: ${next}${label.trim() ? ` · ${label.trim()}` : ""}`);
            setFirmName("");
            setLabel("");
            setCost("");
            setStatus("activa");
          }).catch(() => { /* save() enseña el error; se queda lo escrito. */ }));
        }}
      >
        <input className="edit grow" disabled={createLock.busy} aria-label="Nombre de la prop firm" placeholder="Prop firm (ej. FTMO)" list="pf-firm-names" value={firmName} onChange={(event) => setFirmName(event.target.value)} />
        <datalist id="pf-firm-names">
          {firmList.map((name) => <option key={name} value={name} />)}
        </datalist>
        <input className="edit" disabled={createLock.busy} aria-label="Etiqueta o tamaño" placeholder="Etiqueta / tamaño" value={label} onChange={(event) => setLabel(event.target.value)} />
        <input className="edit" disabled={createLock.busy} aria-label="Costo de la compra" placeholder="Costo" inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} />
        <input className="edit" type="date" disabled={createLock.busy} aria-label="Fecha de compra" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} />
        <select className="edit" disabled={createLock.busy} aria-label="Estado inicial" value={status} onChange={(event) => setStatus(event.target.value)}>
          {STATUSES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
        <BotonAccion type="submit" ocupado={createLock.busy} disabled={!firmName.trim()}>Agregar</BotonAccion>
      </form>
      {creada ? <p className="hint ok-text" role="status">{creada}</p> : null}
      <p className="hint">Un pago solo suma en Pagos recibidos cuando la evaluación está marcada «Pagada».</p>
        </WorkspacePanel>
        <WorkspacePanel id="firms" label="Por firma" minSpan={6} enabled={firms.length > 0}>
      <h2>Por firma</h2>
      <div className="table-wrap table-cards">
        <table>
          <thead>
            <tr>
              <th>Firma</th>
              <th>Evaluaciones</th>
              <th>Gastado</th>
              <th>Pagos</th>
              <th>Neto</th>
              <th>Apruebas</th>
            </tr>
          </thead>
          <tbody>
            {firms.map((firm) => (
              <tr key={firm.name} className={firm.net < 0 && firm.activa === 0 ? "missing" : ""}>
                <td className="name" data-label="Firma">{firm.name}</td>
                <td data-label="Evaluaciones">{firm.count}{firm.activa ? ` · ${cuenta(firm.activa, "activa", "activas")}` : ""}</td>
                <td data-label="Gastado">{money(firm.spentKnown ? firm.spent : null)}{firm.missingCosts + firm.costDates > 0 && <span className="hint"> · Por confirmar</span>}</td>
                <td data-label="Pagos">{money(firm.payoutsKnown ? firm.payouts : null)}{firm.missingPayouts + firm.payoutDates > 0 && <span className="hint"> · Por confirmar</span>}</td>
                <td data-label="Neto" className={firm.provisional ? "" : firm.net >= 0 ? "pf-pos" : "pf-neg"}>{firm.provisional ? firm.netKnown ? `${money(firm.net)} · parcial` : "Por confirmar" : firm.net >= 0 ? money(firm.net) : `−${money(-firm.net)}`}</td>
                <td data-label="Apruebas">{firm.rate === null ? "—" : `${pct(firm.rate)} de ${firm.finished}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </WorkspacePanel>
        <WorkspacePanel id="evaluations" label="Evaluaciones" minSpan={6}>
      <h2>Evaluaciones</h2>
      {rows.length === 0 ? (
        <EmptyState
          title="Sin evaluaciones"
          body="Anota la primera compra en Nueva evaluación."
          actionHref="#/prop-firms#nueva"
          actionLabel="Agregar evaluación"
          secondaryHref="#/equity"
          secondaryLabel="Ir a Capital"
        />
      ) : (
        <>
        {filter !== "todas" && (
          <p className="hint">
            Mostrando {cuenta(shown.length, PLURAL[filter].replace(/s$/, ""), PLURAL[filter])} de {props.count}.{" "}
            <button type="button" className="ghost" onClick={() => setFilter("todas")}>Ver todas</button>
          </p>
        )}
        {shown.length === 0 ? (
          <p className="hint">No hay evaluaciones {PLURAL[filter]}.</p>
        ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Firma</th>
                <th>Etiqueta</th>
                <th>Costo</th>
                <th>Compra</th>
                <th>Estado</th>
                <th>Pago</th>
                <th>Fecha pago</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visibles.map(fila)}
              {plegadas.length ? (
                <tr className="pf-quemadas">
                  <td colSpan={9} data-label="">
                    <button type="button" className="ghost" aria-expanded={verQuemadas} onClick={() => setVerQuemadas((abierto) => !abierto)}>
                      Quemadas ({plegadas.length}) <span aria-hidden="true">{verQuemadas ? "▴" : "▾"}</span>
                    </button>
                  </td>
                </tr>
              ) : null}
              {verQuemadas ? plegadas.map(fila) : null}
              {shown.length > 1 && (
                <tr className="table-total">
                  <td className="name" data-label="Total">Total</td>
                  <td data-label="Evaluaciones">{cuenta(shown.length, "evaluación", "evaluaciones")}</td>
                  <td data-label="Costo">{money(shownCash.spentKnown ? shownCash.spent : null)}{shownCash.missingCosts + shownCash.costDates > 0 && <span className="hint"> · Parcial</span>}</td>
                  <td data-label="Compra"></td>
                  <td data-label="Estado"></td>
                  <td data-label="Pagos que cuentan">{money(shownCash.payoutsKnown ? shownCash.payouts : null)}{shownCash.missingPayouts + shownCash.payoutDates > 0 && <span className="hint"> · Parcial</span>}</td>
                  <td data-label="Fecha pago"></td>
                  <td data-label="Notas"></td>
                  <td data-label=""></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}
        </>
      )}
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}

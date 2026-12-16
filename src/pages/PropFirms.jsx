import { useState } from "react";
import { api } from "../api";
import { money } from "../format";
import { Edit } from "../ui";
import EmptyState from "../EmptyState";
import DataLinks from "../DataLinks";

const STATUSES = [
  ["activa", "Activa"],
  ["aprobada", "Aprobada"],
  ["pagada", "Pagada"],
  ["quemada", "Quemada"],
];

export default function PropFirms({ state, save }) {
  const props = state.propFirms || { rows: [], spent: 0, payouts: 0, net: 0, quemada: 0, passed: 0, count: 0, activa: 0, aprobada: 0, pagada: 0 };
  const [firmName, setFirmName] = useState("");
  const [label, setLabel] = useState("");
  const [cost, setCost] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(state.today || "");
  const [status, setStatus] = useState("activa");

  return (
    <main className="tower propfirms-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio · torre</p>
          <h1>Prop firms</h1>
        </div>
        <p className="sub tower-brief">
          Cada compra de evaluación se registra como una inversión. Marca si quedó <strong>aprobada</strong>, recibiste <strong>pago</strong>, o se <strong>quemó</strong>.
          No cambia el flujo del mes (si quieres que salga del presupuesto, anótalo también en Mes).
        </p>
      </header>

      <DataLinks route="/prop-firms" state={state} />

      <section className="ops-strip ops-strip-compact" aria-label="Resumen prop firms">
        <article className="ops-cell">
          <div className="ops-label">Capital en compras</div>
          <div className="ops-value">{money(props.spent)}</div>
          <div className="ops-meta">{props.count} evaluación(es)</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Aprobadas / pagadas</div>
          <div className="ops-value">{props.passed}</div>
          <div className="ops-meta">{props.aprobada} aprobada(s) · {props.pagada} pagada(s)</div>
        </article>
        <article className={`ops-cell ${props.quemada ? "ops-warn" : ""}`}>
          <div className="ops-label">Quemadas</div>
          <div className="ops-value">{props.quemada}</div>
          <div className="ops-meta">{props.activa} activa(s)</div>
        </article>
        <article className={`ops-cell ${props.net >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Pagos / neto</div>
          <div className="ops-value">{money(props.payouts)}</div>
          <div className="ops-meta">Neto ≈ {money(props.net)}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado prop firms">
        <span className="traffic-chip">Activa {props.activa}</span>
        <span className="traffic-chip traffic-ok">Aprobada {props.aprobada}</span>
        <span className="traffic-chip traffic-ok">Pagada {props.pagada}</span>
        <span className={`traffic-chip ${props.quemada ? "traffic-warn" : ""}`}>Quemada {props.quemada}</span>
      </section>

      <h2>Nueva evaluación</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = firmName.trim();
          if (!next) return;
          save(() => api.createPropEval({
            firmName: next,
            label: label.trim() || null,
            cost: cost === "" ? null : cost,
            purchaseDate: purchaseDate || null,
            status,
          })).then(() => {
            setFirmName("");
            setLabel("");
            setCost("");
            setStatus("activa");
          }).catch(() => {});
        }}
      >
        <input className="edit grow" aria-label="Nombre de la prop firm" placeholder="Prop firm (ej. FTMO)" value={firmName} onChange={(event) => setFirmName(event.target.value)} />
        <input className="edit" aria-label="Etiqueta o tamaño" placeholder="Etiqueta / tamaño" value={label} onChange={(event) => setLabel(event.target.value)} />
        <input className="edit" aria-label="Costo de la compra" placeholder="Costo" inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} />
        <input className="edit" type="date" aria-label="Fecha de compra" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} />
        <select className="edit" aria-label="Estado inicial" value={status} onChange={(event) => setStatus(event.target.value)}>
          {STATUSES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
        <button type="submit">Agregar</button>
      </form>

      <h2>Evaluaciones</h2>
      {props.rows.length === 0 ? (
        <EmptyState
          title="Todavía no hay evaluaciones"
          body="Registra la primera compra arriba. No altera el flujo del mes hasta que lo anotes también en Mes."
          actionHref="#/balance"
          actionLabel="Ver Balance"
          secondaryHref="#/equity"
          secondaryLabel="Ir a Equity"
        />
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
              {props.rows.map((row) => (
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
                    <input
                      className="edit"
                      type="date"
                      aria-label={`Fecha de compra de ${row.firmName}`}
                      value={row.purchaseDate || ""}
                      onChange={(event) => save(() => api.patchPropEval(row.id, { purchaseDate: event.target.value || null }))}
                    />
                  </td>
                  <td data-label="Estado">
                    <select
                      className="edit"
                      aria-label={`Estado de ${row.firmName}`}
                      value={row.status}
                      onChange={(event) => save(() => api.patchPropEval(row.id, { status: event.target.value }))}
                    >
                      {STATUSES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select>
                  </td>
                  <td data-label="Pago">
                    <Edit kind="number" label={`Pago de ${row.firmName}`} value={row.payoutAmount} onSave={(value) => save(() => api.patchPropEval(row.id, { payoutAmount: value }))} />
                  </td>
                  <td data-label="Fecha pago">
                    <input
                      className="edit"
                      type="date"
                      aria-label={`Fecha de pago de ${row.firmName}`}
                      value={row.payoutDate || ""}
                      onChange={(event) => save(() => api.patchPropEval(row.id, { payoutDate: event.target.value || null }))}
                    />
                  </td>
                  <td data-label="Notas">
                    <Edit label={`Notas de ${row.firmName}`} value={row.notes} placeholder="Notas" onSave={(value) => save(() => api.patchPropEval(row.id, { notes: value }))} />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${row.firmName}${row.label ? ` (${row.label})` : ""}?`)) {
                          save(() => api.deletePropEval(row.id));
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="footer-note">
        Estados: Activa → Aprobada → Pagada, o Quemada. Los campos amarillos se editan. El conteo de quemadas es {props.quemada}.
        {" "}Patrimonio productivo en <a href="#/equity">Equity</a>.
      </p>
    </main>
  );
}

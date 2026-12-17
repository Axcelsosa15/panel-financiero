import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { api } from "../api";
import { money, cuenta } from "../format";
import { Edit } from "../ui";
import EmptyState from "../EmptyState";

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
          <p className="tower-eyebrow">Patrimonio</p>
          <h1>Fondeo</h1>
        </div>
        <p className="sub tower-brief">Evaluaciones de fondeo · no entran en el flujo del mes</p>
      </header>

      <PanelWorkspace page="fondeo" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Resumen de fondeo" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Resumen fondeo">
        <article className="ops-cell">
          <div className="ops-label">Gastado</div>
          <div className="ops-value">{money(props.spent)}</div>
          <div className="ops-meta">En {cuenta(props.count, "evaluación", "evaluaciones")}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Aprobadas</div>
          <div className="ops-value">{props.passed}</div>
          <div className="ops-meta">{props.count ? `Apruebas ${Math.round((props.passed / props.count) * 100)}% · ` : ""}{cuenta(props.pagada, "con pago", "con pago")}</div>
        </article>
        <article className={`ops-cell ${props.quemada ? "ops-warn" : ""}`}>
          <div className="ops-label">Quemadas</div>
          <div className="ops-value">{props.quemada}</div>
          <div className="ops-meta">{props.activa ? `${cuenta(props.activa, "sigue activa", "siguen activas")}` : "Ninguna activa ahora"}</div>
        </article>
        <article className={`ops-cell ${props.net >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Pagos recibidos</div>
          <div className="ops-value">{money(props.payouts)}</div>
          <div className="ops-meta">{props.net >= 0 ? `Ganancia neta ${money(props.net)}` : `Pérdida neta ${money(-props.net)}`}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado fondeo">
        <span className="traffic-chip">{cuenta(props.activa, "activa", "activas")}</span>
        <span className="traffic-chip traffic-ok">{cuenta(props.aprobada, "aprobada", "aprobadas")}</span>
        <span className="traffic-chip traffic-ok">{cuenta(props.pagada, "pagada", "pagadas")}</span>
        <span className={`traffic-chip ${props.quemada ? "traffic-warn" : ""}`}>{cuenta(props.quemada, "quemada", "quemadas")}</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="create" label="Nueva evaluación" minSpan={6}>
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
        </WorkspacePanel>
        <WorkspacePanel id="evaluations" label="Evaluaciones" minSpan={6}>
      <h2>Evaluaciones</h2>
      {props.rows.length === 0 ? (
        <EmptyState
          title="Sin evaluaciones"
          body="Agrega la primera compra arriba."
          actionHref="#/balance"
          actionLabel="Ver Balance"
          secondaryHref="#/equity"
          secondaryLabel="Ir a Capital"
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
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}

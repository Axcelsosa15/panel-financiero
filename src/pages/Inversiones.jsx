import { useState } from "react";
import { api } from "../api";
import { money } from "../format";
import { Edit } from "../ui";

const CLASSES = [
  ["efectivo_broker", "Efectivo en broker"],
  ["acciones", "Acciones"],
  ["fondos", "Fondos"],
  ["crypto", "Crypto"],
  ["otro", "Otro"],
];

export default function Inversiones({ state, save }) {
  const inv = state.investments || { rows: [], totalValue: 0, totalCost: null, totalGain: null, count: 0 };
  const [name, setName] = useState("");
  const [assetClass, setAssetClass] = useState("acciones");
  const [currentValue, setCurrentValue] = useState("");
  const [costBasis, setCostBasis] = useState("");

  return (
    <main>
      <h1>Inversiones</h1>
      <p className="sub">
        Valor de mercado (amarillo) por posición. No cuenta como ingreso del mes; el ahorro del ledger sigue en Mes.
        Los aportes de efectivo puedes anotarlos como transferencia en Cuentas si quieres mover saldos.
      </p>

      <section className="stats" aria-label="Totales de inversiones">
        <article className="kpi">
          <div className="label">Valor actual</div>
          <div className="value">{money(inv.totalValue)}</div>
          <p className="sub">{inv.count} posición(es)</p>
        </article>
        <article className="kpi">
          <div className="label">Costo (si lo llenaste)</div>
          <div className="value">{inv.totalCost == null ? "—" : money(inv.totalCost)}</div>
        </article>
        <article className={`kpi ${inv.totalGain != null && inv.totalGain >= 0 ? "good" : ""}`}>
          <div className="label">Ganancia / pérdida</div>
          <div className="value">{inv.totalGain == null ? "—" : money(inv.totalGain)}</div>
        </article>
      </section>

      <h2>Nueva posición</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return;
          save(() => api.createInvestment({
            name: next,
            assetClass,
            currentValue: currentValue === "" ? null : currentValue,
            costBasis: costBasis === "" ? null : costBasis,
          })).then(() => {
            setName("");
            setCurrentValue("");
            setCostBasis("");
          }).catch(() => {});
        }}
      >
        <input className="edit grow" aria-label="Nombre de la inversión" placeholder="Nombre (ej. VOO)" value={name} onChange={(event) => setName(event.target.value)} />
        <select className="edit" aria-label="Clase de activo" value={assetClass} onChange={(event) => setAssetClass(event.target.value)}>
          {CLASSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input className="edit" aria-label="Valor actual" placeholder="Valor actual" inputMode="decimal" value={currentValue} onChange={(event) => setCurrentValue(event.target.value)} />
        <input className="edit" aria-label="Costo base" placeholder="Costo base" inputMode="decimal" value={costBasis} onChange={(event) => setCostBasis(event.target.value)} />
        <button type="submit">Agregar</button>
      </form>

      <h2>Posiciones</h2>
      {inv.rows.length === 0 ? (
        <p className="hint">Sin posiciones todavía.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Clase</th>
                <th>Valor actual</th>
                <th>Costo base</th>
                <th>G/P</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {inv.rows.map((row) => (
                <tr key={row.id}>
                  <td className="name" data-label="Nombre">
                    <Edit label={`Nombre de ${row.name}`} value={row.name} onSave={(value) => save(() => api.patchInvestment(row.id, { name: value }))} />
                  </td>
                  <td data-label="Clase">
                    <select
                      className="edit"
                      aria-label={`Clase de ${row.name}`}
                      value={row.assetClass}
                      onChange={(event) => save(() => api.patchInvestment(row.id, { assetClass: event.target.value }))}
                    >
                      {CLASSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </td>
                  <td data-label="Valor actual">
                    <Edit kind="number" label={`Valor de ${row.name}`} value={row.currentValue} onSave={(value) => save(() => api.patchInvestment(row.id, { currentValue: value }))} />
                  </td>
                  <td data-label="Costo base">
                    <Edit kind="number" label={`Costo de ${row.name}`} value={row.costBasis} onSave={(value) => save(() => api.patchInvestment(row.id, { costBasis: value }))} />
                  </td>
                  <td className={`num ${row.gain != null && row.gain >= 0 ? "ok-text" : row.gain != null ? "warn-text" : ""}`} data-label="G/P">
                    {row.gain == null ? "—" : money(row.gain)}
                  </td>
                  <td data-label="Notas">
                    <Edit label={`Notas de ${row.name}`} value={row.notes} placeholder="Notas" onSave={(value) => save(() => api.patchInvestment(row.id, { notes: value }))} />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${row.name}?`)) save(() => api.deleteInvestment(row.id));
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
      <p className="footer-note">Los campos amarillos se editan. Prop firms van en su propia página.</p>
    </main>
  );
}

import { useState } from "react";
import { api } from "../api";
import { money, pct } from "../format";
import { Edit } from "../ui";

const GROUPS = [
  ["fijo", "Gastos fijos", "El día de pago arma Próximos pagos. Si el nombre es igual a una deuda, no se duplica ahí."],
  ["variable", "Gastos variables", "Hoy el libro no trae montos en esta sección."],
  ["ahorro", "Ahorro", "Hoy el libro no trae montos en esta sección."],
  ["deuda", "Pago de deuda", "Usa el nombre exacto de la deuda."],
];

export default function Presupuesto({ state, save }) {
  return (
    <main>
      <h1>Presupuesto</h1>
      <p className="sub">Mes que estás presupuestando: {state.activeMonth?.label || "—"}. El gastado real suma los movimientos de ese mes con el mismo nombre.</p>
      {GROUPS.map(([group, title, note]) => (
        <section key={group}>
          <h2>{title}</h2>
          <p className="hint">{note}</p>
          <Lines group={group} lines={state.budget[group].lines} state={state} save={save} />
          <p className="hint">Total presupuestado {money(state.budget[group].amount)} · gastado {money(state.budget[group].spent)} · diferencia {money(state.budget[group].difference)}</p>
        </section>
      ))}
      <p className="footer-note">Presupuesto del mes: {money(state.budgetTotal)} · queda {money(state.budgetTotal - state.budgetSpent)}.</p>
    </main>
  );
}

function Lines({ group, lines, state, save }) {
  const [name, setName] = useState("");
  const names = group === "deuda"
    ? state.debts.rows.map((debt) => debt.name)
    : state.categories.filter((category) => category.group === group).map((category) => category.name);
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Presupuesto</th>
              {group === "fijo" ? <th>Día de pago</th> : null}
              <th>Gastado</th>
              <th>Diferencia</th>
              <th>% usado</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? <tr><td colSpan={group === "fijo" ? 8 : 7} className="muted">Sin líneas.</td></tr> : null}
            {lines.map((line) => (
              <tr key={line.id}>
                <td><Edit label="Categoría" list={`budget-${group}`} value={line.name} onSave={(value) => save(() => api.patchBudget(line.id, { name: value }))} /></td>
                <td><Edit kind="number" label="Monto mensual" value={line.monthlyAmount} onSave={(value) => save(() => api.patchBudget(line.id, { monthlyAmount: value }))} /></td>
                {group === "fijo" ? <td><Edit kind="number" label="Día de pago" value={line.dueDay} onSave={(value) => save(() => api.patchBudget(line.id, { dueDay: value }))} /></td> : null}
                <td className="num">{money(line.spent)}</td>
                <td className="num">{line.difference == null ? "—" : money(line.difference)}</td>
                <td className="num">{line.used == null ? "—" : pct(line.used, 0)}</td>
                <td className={line.status.startsWith("⚠") ? "warn-text" : line.status === "OK" ? "ok-text" : ""}>{line.status || "—"}</td>
                <td><button className="danger" type="button" onClick={() => save(() => api.deleteBudget(line.id))}>Quitar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="add-form" onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next) return;
        setName("");
        save(() => api.createBudget({ group, name: next }));
      }}>
        <input className="edit grow" list={`budget-${group}`} aria-label={`Nueva línea de ${group}`} placeholder="Agregar categoría" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit">Agregar</button>
      </form>
      <datalist id={`budget-${group}`}>{names.map((item) => <option key={item} value={item} />)}</datalist>
    </>
  );
}

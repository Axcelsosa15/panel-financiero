import { useState } from "react";
import { api } from "../api";
import { fechaCorta, money } from "../format";
import { Edit } from "../ui";

const SECTIONS = [
  { id: "ingreso", title: "Ingresos", name: "Fuente", group: "ingreso" },
  { id: "fijo", title: "Gastos fijos", name: "Categoría", group: "fijo" },
  { id: "variable", title: "Gastos variables", name: "Categoría", group: "variable" },
  { id: "ahorro", title: "Ahorro", name: "Destino", group: "ahorro" },
  { id: "deuda", title: "Pago de deuda", name: "Deuda", group: "deuda" },
];

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export default function Mes({ state, save, route }) {
  const all = [...state.months.plan, ...state.months.history];
  const requested = Number(route.split("/")[2]);
  const current = all.find((month) => month.id === requested) || state.activeMonth || all[0];
  const ledger = state.ledger.find((item) => item.month.id === current?.id);
  const [year, setYear] = useState(2028);
  const [month, setMonth] = useState(1);
  const [history, setHistory] = useState(false);
  if (!current || !ledger) return <main><h1>Mes</h1><p>No hay meses. Agrega uno.</p></main>;

  function options(section) {
    if (section.id === "deuda") return state.debts.rows.map((debt) => debt.name);
    return state.categories.filter((category) => category.group === section.group).map((category) => category.name);
  }
  const methods = state.categories.filter((category) => category.group === "metodo").map((category) => category.name);

  return (
    <main>
      <div className="toolbar">
        <h1 style={{ margin: 0 }}>{current.label}</h1>
        <select className="edit" aria-label="Elegir mes" value={current.id} onChange={(event) => { window.location.hash = `#/mes/${event.target.value}`; }}>
          <optgroup label="Plan">
            {state.months.plan.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </optgroup>
          <optgroup label="Historial">
            {state.months.history.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </optgroup>
        </select>
      </div>
      {current.kind === "history" ? <p className="hint">Historial: no entra en Resumen ni en el resumen anual, pero sus pagos sí cuentan en el total pagado de cada deuda.</p> : null}
      <section className="stats">
        <article className="kpi"><div className="label">Ingreso</div><div className="value">{money(ledger.ingreso)}</div></article>
        <article className="kpi"><div className="label">Fijos</div><div className="value">{money(ledger.fijo)}</div></article>
        <article className="kpi"><div className="label">Variables</div><div className="value">{money(ledger.variable)}</div></article>
        <article className="kpi"><div className="label">Ahorro</div><div className="value">{money(ledger.ahorro)}</div></article>
        <article className="kpi"><div className="label">Deudas</div><div className="value">{money(ledger.deuda)}</div></article>
        <article className="kpi"><div className="label">Sobrante</div><div className="value">{money(ledger.flow)}</div></article>
      </section>

      {ledger.weeks.map((week) => (
        <section className="week" key={week.week}>
          <h3>Semana {week.week} <span className="muted">· {fechaCorta(week.from)} – {fechaCorta(week.to)}</span></h3>
          {SECTIONS.map((section) => {
            const rows = week.items.filter((txn) => txn.section === section.id);
            const listId = `${section.id}-w${week.week}`;
            return (
              <div className="block" key={section.id}>
                <h4>{section.title}</h4>
                {rows.map((txn) => (
                  <div className={section.id === "fijo" ? "txn fijo" : "txn"} key={txn.id}>
                    <Edit label={section.name} list={listId} placeholder={section.name} value={txn.name} onSave={(value) => save(() => api.patchTxn(txn.id, { name: value }))} />
                    <input className="edit" type="date" aria-label="Fecha" value={txn.date || ""} onChange={(event) => save(() => api.patchTxn(txn.id, { date: event.target.value }))} />
                    <Edit kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => save(() => api.patchTxn(txn.id, { amount: value }))} />
                    {section.id === "fijo" ? (
                      <label className="check"><input type="checkbox" checked={txn.paid === 1} onChange={(event) => save(() => api.patchTxn(txn.id, { paid: event.target.checked }))} /> Pagado</label>
                    ) : null}
                    <Edit label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => save(() => api.patchTxn(txn.id, { notes: value }))} />
                    <Edit label="Método de pago" list="pay-methods" placeholder="Método" value={txn.method} onSave={(value) => save(() => api.patchTxn(txn.id, { method: value }))} />
                    <span className={txn.control.startsWith("Semana") ? "pill ok" : txn.control ? "pill warn" : "muted"}>
                      {txn.control || ""}
                      {txn.control.startsWith("Va en Semana") ? (
                        <button className="ghost" type="button" onClick={() => save(() => api.patchTxn(txn.id, { week: Number(txn.control.slice(-1)) }))}>Mover</button>
                      ) : null}
                    </span>
                    <button className="danger" type="button" onClick={() => save(() => api.deleteTxn(txn.id))}>Quitar</button>
                  </div>
                ))}
                <button className="ghost" type="button" onClick={() => save(() => api.createTxn({ monthId: current.id, week: week.week, section: section.id }))}>Agregar</button>
                <datalist id={listId}>{options(section).map((option) => <option key={option} value={option} />)}</datalist>
              </div>
            );
          })}
          <p className="hint">Sobrante de la semana: {money(week.flow)}</p>
        </section>
      ))}
      <datalist id="pay-methods">{methods.map((method) => <option key={method} value={method} />)}</datalist>

      <h2>Resumen semanal</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Semana</th><th>Ingreso</th><th>Fijo</th><th>Variable</th><th>Ahorro</th><th>Deuda</th><th>Sobrante</th></tr></thead>
          <tbody>
            {ledger.weeks.map((week) => (
              <tr key={week.week}>
                <td>Semana {week.week}</td>
                <td className="num">{money(week.ingreso)}</td>
                <td className="num">{money(week.fijo)}</td>
                <td className="num">{money(week.variable)}</td>
                <td className="num">{money(week.ahorro)}</td>
                <td className="num">{money(week.deuda)}</td>
                <td className="num">{money(week.flow)}</td>
              </tr>
            ))}
            <tr>
              <td><strong>Total</strong></td>
              <td className="num">{money(ledger.ingreso)}</td>
              <td className="num">{money(ledger.fijo)}</td>
              <td className="num">{money(ledger.variable)}</td>
              <td className="num">{money(ledger.ahorro)}</td>
              <td className="num">{money(ledger.deuda)}</td>
              <td className="num">{money(ledger.flow)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Otro mes</h2>
      <form className="add-form" onSubmit={(event) => {
        event.preventDefault();
        save(() => api.createMonth({ year: Number(year), month: Number(month), kind: history ? "history" : "plan" }));
      }}>
        <select className="edit" aria-label="Mes nuevo" value={month} onChange={(event) => setMonth(event.target.value)}>{MONTHS.map((item, index) => <option key={item} value={index + 1}>{item}</option>)}</select>
        <input className="edit" aria-label="Año" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(event.target.value)} />
        <label className="check"><input type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} /> Es historial</label>
        <button type="submit">Agregar mes</button>
        <button className="danger" type="button" onClick={() => { if (confirm(`¿Eliminar ${current.label} y sus movimientos?`)) save(() => api.deleteMonth(current.id)); }}>Eliminar este mes</button>
      </form>
    </main>
  );
}

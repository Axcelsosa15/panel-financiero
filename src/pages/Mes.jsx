import { useState } from "react";
import { api } from "../api";
import { fechaCorta, money } from "../format";
import { Edit } from "../ui";
import { SECTIONS, resolveMonth, sectionOptions } from "../ledgerSections";

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export default function Mes({ state, save, route }) {
  const { current, ledger } = resolveMonth(state, route);
  const todayParts = String(state.today || "").split("-").map(Number);
  const [year, setYear] = useState(todayParts[0] || new Date().getFullYear());
  const [month, setMonth] = useState(todayParts[1] || 1);
  const [history, setHistory] = useState(false);

  if (!current || !ledger) {
    return (
      <main>
        <h1>Mes</h1>
        <p className="sub">No hay meses todavía. Crea el primero:</p>
        <form
          className="add-form"
          onSubmit={(event) => {
            event.preventDefault();
            save(() => api.createMonth({ year: Number(year), month: Number(month), kind: history ? "history" : "plan" }));
          }}
        >
          <select className="edit" aria-label="Mes nuevo" value={month} onChange={(event) => setMonth(event.target.value)}>{MONTHS.map((item, index) => <option key={item} value={index + 1}>{item}</option>)}</select>
          <input className="edit" aria-label="Año" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(event.target.value)} />
          <label className="check"><input type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} /> Es historial</label>
          <button type="submit">Agregar mes</button>
        </form>
      </main>
    );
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

      <nav className="month-row" aria-label="Vistas del mes">
        {[1, 2, 3, 4].map((num) => {
          const week = ledger.weeks.find((item) => item.week === num);
          return (
            <a key={num} className="button ghost" href={`#/mes/${current.id}/semana/${num}`}>
              Semana {num}
              <span className="muted"> · {fechaCorta(week.from)}</span>
            </a>
          );
        })}
        <a className="button" href={`#/mes/${current.id}/dia/${state.today}`}>Hoy</a>
      </nav>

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
          <h3>
            <a href={`#/mes/${current.id}/semana/${week.week}`}>Semana {week.week}</a>
            {" "}
            <span className="muted">· {fechaCorta(week.from)} – {fechaCorta(week.to)}</span>
          </h3>
          {SECTIONS.map((section) => {
            const rows = week.items.filter((txn) => txn.section === section.id);
            const listId = `${section.id}-w${week.week}`;
            return (
              <div className="block" key={section.id}>
                <h4>{section.title}</h4>
                {rows.length === 0 ? <p className="hint">Sin movimientos. <button className="ghost" type="button" onClick={() => save(() => api.createTxn({ monthId: current.id, week: week.week, section: section.id }))}>Agregar</button></p> : null}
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
                    {txn.control ? (
                      <span className={txn.control.startsWith("Semana") ? "pill ok" : "pill warn"}>
                        {txn.control}
                      </span>
                    ) : <span className="muted" />}
                    {txn.control?.startsWith("Va en Semana") ? (
                      <button className="ghost txn-action" type="button" onClick={() => save(() => api.patchTxn(txn.id, { week: Number(txn.control.slice(-1)) }))}>Mover</button>
                    ) : null}
                    <button className="danger txn-action" type="button" onClick={() => { if (window.confirm("¿Quitar este movimiento?")) save(() => api.deleteTxn(txn.id)); }}>Quitar</button>
                  </div>
                ))}
                {rows.length > 0 ? <button className="ghost" type="button" onClick={() => save(() => api.createTxn({ monthId: current.id, week: week.week, section: section.id }))}>Agregar</button> : null}
                <datalist id={listId}>{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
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
                <td><a href={`#/mes/${current.id}/semana/${week.week}`}>Semana {week.week}</a></td>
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

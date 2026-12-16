import { useState } from "react";
import { api } from "../api";
import { fecha, money } from "../format";
import { asDate, weekOf } from "../../server/finance.js";
import { Edit } from "../ui";
import { SECTIONS, resolveMonth, sectionOptions } from "../ledgerSections";

export default function Dia({ state, save, route }) {
  const { current, ledger } = resolveMonth(state, route);
  const day = route.split("/")[4] || state.today;
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");

  if (!current || !ledger) {
    return <main><h1>Día</h1><p>No hay meses. Crea uno en <a href="#/mes">Mes</a>.</p></main>;
  }

  const parsed = asDate(day);
  const weekNum = parsed ? weekOf(parsed, current.year, current.month) : 0;
  const outside = !weekNum;
  const effectiveWeek = weekNum || 1;
  const dayItems = ledger.transactions.filter((txn) => txn.date === day && txn.section !== "transferencia" && !txn.transferGroupId);
  const section = SECTIONS.find((item) => item.id === sectionId) || SECTIONS[0];
  const ingreso = dayItems.filter((txn) => txn.section === "ingreso").reduce((sum, txn) => sum + (Number(txn.amount) || 0), 0);
  const gasto = dayItems.filter((txn) => ["fijo", "variable", "deuda"].includes(txn.section)).reduce((sum, txn) => sum + (Number(txn.amount) || 0), 0);
  const ahorro = dayItems.filter((txn) => txn.section === "ahorro").reduce((sum, txn) => sum + (Number(txn.amount) || 0), 0);

  return (
    <main>
      <div className="toolbar">
        <h1 style={{ margin: 0 }}>Día {fecha(day)}</h1>
        <a className="button ghost" href={`#/mes/${current.id}`}>← {current.label}</a>
      </div>
      <p className="sub">
        Entrada rápida para un solo día.
        {outside
          ? " La fecha no cae en este mes del calendario; se guardará en semana 1 (ajusta en Mes si hace falta)."
          : ` Semana ${effectiveWeek} del mes.`}
      </p>

      <div className="month-row">
        <label>
          <span className="muted">Cambiar día </span>
          <input
            className="edit"
            type="date"
            aria-label="Elegir día"
            value={day}
            onChange={(event) => {
              if (event.target.value) window.location.hash = `#/mes/${current.id}/dia/${event.target.value}`;
            }}
          />
        </label>
        {!outside ? <a className="button ghost" href={`#/mes/${current.id}/semana/${effectiveWeek}`}>Ver semana {effectiveWeek}</a> : null}
        <a className="button ghost" href={`#/mes/${current.id}/dia/${state.today}`}>Hoy</a>
      </div>

      <section className="stats" aria-label="Totales del día">
        <article className="kpi"><div className="label">Ingreso</div><div className="value">{money(ingreso)}</div></article>
        <article className="kpi"><div className="label">Gastos</div><div className="value">{money(gasto)}</div></article>
        <article className="kpi"><div className="label">Ahorro</div><div className="value">{money(ahorro)}</div></article>
        <article className="kpi"><div className="label">Movimientos</div><div className="value">{dayItems.length}</div></article>
      </section>

      <h2>Agregar</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          save(() => api.createTxn({
            monthId: current.id,
            week: effectiveWeek,
            section: sectionId,
            name: name.trim() || null,
            amount: amount === "" ? null : amount,
            date: day,
          })).then(() => {
            setName("");
            setAmount("");
          }).catch(() => {});
        }}
      >
        <select className="edit" aria-label="Sección" value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
          {SECTIONS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <input className="edit grow" list="dia-names" aria-label={section.name} placeholder={section.name} value={name} onChange={(event) => setName(event.target.value)} />
        <input className="edit" aria-label="Monto" placeholder="Monto" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
        <button type="submit">Agregar</button>
        <datalist id="dia-names">{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
      </form>

      <h2>De este día</h2>
      {dayItems.length === 0 ? (
        <p className="hint">Nada registrado este día. Agrega un ingreso o gasto arriba.</p>
      ) : (
        dayItems.map((txn) => {
          const sec = SECTIONS.find((item) => item.id === txn.section) || SECTIONS[0];
          return (
            <div className={txn.section === "fijo" ? "txn fijo" : "txn"} key={txn.id}>
              <span className="muted">{sec.title}</span>
              <Edit label={sec.name} placeholder={sec.name} value={txn.name} onSave={(value) => save(() => api.patchTxn(txn.id, { name: value }))} />
              <Edit kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => save(() => api.patchTxn(txn.id, { amount: value }))} />
              <Edit label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => save(() => api.patchTxn(txn.id, { notes: value }))} />
              <button
                className="danger"
                type="button"
                onClick={() => {
                  if (window.confirm("¿Quitar este movimiento?")) save(() => api.deleteTxn(txn.id));
                }}
              >
                Quitar
              </button>
            </div>
          );
        })
      )}
      <p className="footer-note">Los campos amarillos se editan. El mes completo está en <a href={`#/mes/${current.id}`}>Mes</a>.</p>
    </main>
  );
}

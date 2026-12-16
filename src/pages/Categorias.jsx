import { useState } from "react";
import { api } from "../api";
import { Edit } from "../ui";
import { NAV_GROUPS } from "../navGroups";

const GROUPS = [
  ["fijo", "Gastos fijos"],
  ["variable", "Gastos variables"],
  ["ahorro", "Ahorro"],
  ["ingreso", "Fuentes de ingreso"],
  ["metodo", "Métodos de pago"],
];

export default function Categorias({ state, save }) {
  const counts = GROUPS.map(([group, title]) => ({
    group,
    title,
    count: state.categories.filter((category) => category.group === group).length,
  }));
  const debtNames = state.debts.rows.length;

  return (
    <main className="tower categorias-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas · torre</p>
          <h1>Categorías</h1>
        </div>
        <p className="sub tower-brief">
          Estos nombres alimentan las listas del mes y del presupuesto. Al renombrar, se actualizan los movimientos de ese grupo que usaban el nombre anterior.
        </p>
      </header>

      <section className="ops-strip" aria-label="Conteo de categorías">
        {counts.map((row) => (
          <article className="ops-cell" key={row.group}>
            <div className="ops-label">{row.title}</div>
            <div className="ops-value">{row.count}</div>
            <div className="ops-meta">Nombres en listas</div>
          </article>
        ))}
        <article className="ops-cell">
          <div className="ops-label">Deudas</div>
          <div className="ops-value">{debtNames}</div>
          <div className="ops-meta">Desde Deudas</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Grupos">
        {counts.map((row) => (
          <span className={`traffic-chip ${row.count ? "" : "traffic-warn"}`} key={row.group}>
            {row.title.split(" ").slice(-1)[0]} {row.count}
          </span>
        ))}
        <span className="traffic-chip">Deudas {debtNames}</span>
      </section>

      <h2>Páginas del panel</h2>
      <p className="hint">El menú está agrupado en Flujo, Patrimonio y Herramientas para encontrar cada pantalla más fácil.</p>
      <div className="cols page-map">
        {NAV_GROUPS.map((group) => (
          <section className="col" key={group.id}>
            <h3>{group.title}</h3>
            <p className="hint" style={{ marginTop: 0 }}>{group.blurb}</p>
            <ul className="page-map-list">
              {group.links.map(([href, label]) => (
                <li key={href}><a href={`#${href}`}>{label}</a></li>
              ))}
            </ul>
            {group.notes?.map((note) => (
              <p className="hint" key={note}>{note}</p>
            ))}
          </section>
        ))}
      </div>

      <h2>Nombres para el ledger</h2>
      <div className="cols">
        {GROUPS.map(([group, title]) => (
          <Column key={group} group={group} title={title} state={state} save={save} />
        ))}
      </div>
      <h2>Pago de deuda</h2>
      <p className="hint">Sale de la lista de deudas. Para cambiar un nombre, edítalo en Deudas.</p>
      <ul>
        {state.debts.rows.map((debt) => <li key={debt.id}>{debt.name}</li>)}
      </ul>
    </main>
  );
}

function Column({ group, title, state, save }) {
  const [name, setName] = useState("");
  const rows = state.categories.filter((category) => category.group === group);
  return (
    <section className="col">
      <h3>{title}</h3>
      <div className="stack">
        {rows.map((category) => (
          <div className="inline" key={category.id}>
            <Edit label={title} value={category.name} onSave={(value) => save(() => api.patchCategory(category.id, { name: value }))} />
            <button className="danger" type="button" onClick={() => save(() => api.deleteCategory(category.id))}>×</button>
          </div>
        ))}
      </div>
      <form className="add-form" onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next) return;
        setName("");
        save(() => api.createCategory({ group, name: next }));
      }}>
        <input className="edit" aria-label={`Nueva categoría de ${title}`} placeholder="Agregar" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit">+</button>
      </form>
    </section>
  );
}

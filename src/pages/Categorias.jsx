import { useState } from "react";
import { api } from "../api";
import EmptyState from "../EmptyState";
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
          <p className="tower-eyebrow">Laboratorio · torre</p>
          <h1>Categorías</h1>
        </div>
        <p className="sub tower-brief">Listas de Mensual y Presupuesto</p>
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
          <div className="ops-label">Pasivos</div>
          <div className="ops-value">{debtNames}</div>
          <div className="ops-meta">Desde Pasivos</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Grupos">
        {counts.map((row) => (
          <span className={`traffic-chip ${row.count ? "" : "traffic-warn"}`} key={row.group}>
            {row.title.split(" ").slice(-1)[0]} {row.count}
          </span>
        ))}
        <span className="traffic-chip">Pasivos {debtNames}</span>
      </section>

      <h2>Páginas</h2>
      <div className="cols page-map">
        {NAV_GROUPS.map((group) => (
          <section className="col" key={group.id}>
            <h3>{group.title}</h3>
            {group.blurb ? <p className="hint">{group.blurb}</p> : null}
            <ul className="page-map-list">
              {group.links.map(([href, label]) => (
                <li key={href}><a href={`#${href}`}>{label}</a></li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <h2>Nombres</h2>
      {state.categories.length === 0 ? (
        <EmptyState
          title="Sin categorías"
          body="Agrega nombres en cada grupo; Mensual y Presupuesto los usan en las listas."
          actionHref="#/presupuesto"
          actionLabel="Ir a Presupuesto"
          secondaryHref="#/mes"
          secondaryLabel="Ir a Mensual"
        />
      ) : null}
      <div className="cols">
        {GROUPS.map(([group, title]) => (
          <Column key={group} group={group} title={title} state={state} save={save} />
        ))}
      </div>
      <h2>Pago de deuda</h2>
      <p className="hint">Editar en Pasivos</p>
      {state.debts.rows.length === 0 ? (
        <EmptyState
          title="Sin deudas en la lista"
          body="Los nombres de pago a deuda salen de Acreedores."
          actionHref="#/deudas"
          actionLabel="Ir a Pasivos"
          secondaryHref="#/presupuesto"
          secondaryLabel="Ir a Presupuesto"
        />
      ) : (
        <ul>
          {state.debts.rows.map((debt) => <li key={debt.id}>{debt.name}</li>)}
        </ul>
      )}
    </main>
  );
}

function Column({ group, title, state, save }) {
  const [name, setName] = useState("");
  const rows = state.categories.filter((category) => category.group === group);
  return (
    <section className="col">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="hint empty-column-hint">Sin nombres. Agrega el primero abajo.</p>
      ) : (
        <div className="stack">
          {rows.map((category) => (
            <div className="inline" key={category.id}>
              <Edit label={title} value={category.name} onSave={(value) => save(() => api.patchCategory(category.id, { name: value }))} />
              <button className="danger" type="button" onClick={() => save(() => api.deleteCategory(category.id))}>×</button>
            </div>
          ))}
        </div>
      )}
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

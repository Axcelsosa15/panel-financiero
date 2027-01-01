import { CardDetailRows } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import {WorkflowBar} from "../master/Master.jsx";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import EmptyState from "../EmptyState";
import { Edit } from "../ui";
import { NAV_GROUPS } from "../navGroups";
import { cuenta } from "../format";
import { categoryUsage, categoryUseCount, isDuplicateName, vistasConMetodo } from "../categoriasStats";
import "./categorias.css";

const GROUPS = [
  ["fijo", "Gastos fijos"],
  ["variable", "Gastos variables"],
  ["ahorro", "Ahorro"],
  ["ingreso", "Fuentes de ingreso"],
  ["metodo", "Métodos de pago"],
];
const TITLE = Object.fromEntries(GROUPS);

function usageText(use, vistas = [], compact = false) {
  const parts = [];
  if (use.txns) parts.push(cuenta(use.txns, "movimiento", "movimientos"));
  if (use.budget) parts.push(cuenta(use.budget, "línea de presupuesto", "líneas de presupuesto"));
  if (use.plans) parts.push(cuenta(use.plans, "movimiento previsto", "movimientos previstos"));
  if (use.limits) parts.push(cuenta(use.limits, "límite o cuenta vinculada", "límites o cuentas vinculadas"));
  if (use.rules) parts.push(cuenta(use.rules, "regla", "reglas"));
  if (use.challenges) parts.push(cuenta(use.challenges, "reto", "retos"));
  if (vistas.length) parts.push(cuenta(vistas.length, "vista guardada", "vistas guardadas"));
  return parts.length ? `${compact ? "" : "Usada en "}${new Intl.ListFormat("es", { type: "conjunction" }).format(parts)}` : compact ? "Sin uso" : "Sin usar todavía";
}

export default function Categorias({ state, save }) {
  const usage = useMemo(() => categoryUsage(state), [state]);
  const counts = GROUPS.map(([group, title]) => {
    const rows = state.categories.filter((category) => category.group === group);
    const unused = rows.filter((category) => {
      const use = usage.of(group, category.name);
      return categoryUseCount(use) === 0 && !(group === "metodo" && vistasConMetodo(state, category.name).length);
    }).length;
    return { group, title, count: rows.length, unused };
  });
  const debtNames = state.debts.rows.length;
  const totalUnused = counts.reduce((sum, row) => sum + row.unused, 0);
  const missing = usage.missing;

  return (
    <main className="tower categorias-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas</p>
          <h1>Categorías</h1>
        </div>
        <p className="sub tower-brief">Los nombres que eliges al anotar en Mes y al planear en Presupuesto</p>
      </header>
      <WorkflowBar />

      <section className="ops-strip" aria-label="Conteo de categorías">
        {counts.map((row) => (
          <ExpandableCard as="article" className="ops-cell" key={row.group} label={row.title} summary={<>
            <div className="ops-label">{row.title}</div>
            <div className="ops-value">{row.count}</div>
            <div className="ops-meta">
              {row.count ? cuenta(row.count, "nombre para elegir", "nombres para elegir") : "Todavía sin nombres"}
              {row.unused ? ` · ${row.unused} sin usar` : ""}
            </div>
          </>} details={<CardDetailRows rows={state.categories.filter(category=>category.group===row.group).map(category=>[category.name,usageText(usage.of(row.group,category.name))])} href={`#/categorias#cat-${row.group}`} link="Ver grupo →"/>}/>
        ))}
        <ExpandableCard as="article" className="ops-cell" label="deudas" summary={<>
          <div className="ops-label">Deudas</div>
          <div className="ops-value">{debtNames}</div>
          <div className="ops-meta">Sus nombres se cambian en Pasivos</div>
        </>} details={<CardDetailRows rows={state.debts.rows.map(debt=>[debt.name,"Pasivos"])} href="#/deudas" link="Ver Pasivos →"/>}/>
      </section>

      <section className="traffic-board" aria-label="Grupos">
        {counts.map((row) => (
          <a className={`traffic-chip ${row.count ? "" : "traffic-warn"}`} href={`#/categorias#cat-${row.group}`} key={row.group}>
            {row.count ? `${row.title}: ${row.count}` : `${row.title}: vacío`}
          </a>
        ))}
        <a className="traffic-chip" href="#/categorias#cat-deuda">Deudas: {debtNames}</a>
        {missing.length ? (
          <a className="traffic-chip traffic-warn" href="#/categorias#cat-faltan">{cuenta(missing.length, "nombre usado fuera de la lista", "nombres usados fuera de la lista")}</a>
        ) : null}
      </section>

      {missing.length ? (
        <section className="guard-hint cat-missing" id="cat-faltan" aria-label="Nombres usados fuera de la lista">
          <h2>Usados pero no están en la lista</h2>
          <p className="hint">Aparecen en movimientos, presupuesto, previstos o reglas del panel, pero no los puedes elegir al anotar. Agrégalos con un toque.</p>
          <ul className="cat-missing-list">
            {missing.slice(0, 12).map((row) => (
              <li key={`${row.group}|${row.name}`}>
                <span><strong>{row.name}</strong> · {TITLE[row.group]} · {usageText(row)}</span>
                {row.variante ? <span className="hint">Solo cambia mayúsculas de «{row.variante}»: no baja su línea del presupuesto.</span>
                  : <button type="button" onClick={() => save(() => api.createCategory({ group: row.group, name: row.name }))}>Agregar</button>}
              </li>
            ))}
          </ul>
          {missing.length > 12 ? <p className="hint">Y {cuenta(missing.length - 12, "nombre más", "nombres más")}.</p> : null}
        </section>
      ) : null}

      <h2>Mapa de páginas</h2>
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
          body="Agrega nombres en cada grupo. Luego los eliges al anotar en Mes y al planear en Presupuesto."
          actionHref="#/presupuesto"
          actionLabel="Ir a Presupuesto"
          secondaryHref="#/mes"
          secondaryLabel="Ir a Mes"
        />
      ) : (
        <p className="hint">Cambiar un nombre aquí también lo cambia en tus movimientos y en Presupuesto. {totalUnused ? `${cuenta(totalUnused, "nombre no se ha usado", "nombres no se han usado")} todavía.` : ""}</p>
      )}
      <div className="cols">
        {GROUPS.map(([group, title]) => (
          <Column key={group} group={group} title={title} state={state} save={save} usage={usage} />
        ))}
      </div>
      <h2 id="cat-deuda">Pago de deuda</h2>
      <p className="hint">Estos nombres vienen de tus deudas. Para cambiarlos, edítalos en <a href="#/deudas">Pasivos</a>.</p>
      {state.debts.rows.length === 0 ? (
        <EmptyState
          title="Todavía no anotas deudas"
          body="Cuando agregues una deuda en Pasivos, su nombre aparece aquí para anotar pagos."
          actionHref="#/deudas"
          actionLabel="Ir a Pasivos"
          secondaryHref="#/presupuesto"
          secondaryLabel="Ir a Presupuesto"
        />
      ) : (
        <ul className="cat-debts">
          {state.debts.rows.map((debt) => <li key={debt.id}>{debt.name}</li>)}
        </ul>
      )}
    </main>
  );
}

function Column({ group, title, state, save, usage }) {
  const [name, setName] = useState("");
  const createLock=useSubmitLock();
  useDraftGuard(Boolean(name.trim()||createLock.busy));
  const rows = state.categories.filter((category) => category.group === group);
  const duplicateFocus = useRef(null);
  useLayoutEffect(() => {
    const pending = duplicateFocus.current;
    if (!pending || state.categories.some(row=>row.id===pending.removed)) return;
    duplicateFocus.current = null;
    if(document.activeElement===document.body) document.getElementById(`cat-item-${pending.keep}`)?.querySelector("input")?.focus({preventScroll:true});
  }, [state.categories]);
  const duplicate = name.trim() && isDuplicateName(state.categories, group, name);
  return (
    <section className="col" id={`cat-${group}`}>
      <h3>{title} <span className="cat-count">{rows.length}</span></h3>
      {rows.length === 0 ? (
        <p className="hint empty-column-hint">Sin nombres. Agrega el primero abajo.</p>
      ) : (
        <div className="stack">
          {rows.map((category) => {
            const use = usage.of(group, category.name);
            const vistas = group === "metodo" ? vistasConMetodo(state, category.name) : [];
            const used = categoryUseCount(use) > 0 || vistas.length > 0;
            const copies = category.duplicateCategoryIds || [];
            const repeated = copies.length > 1;
            return (
              <div className="cat-row" key={category.id} id={`cat-item-${category.id}`}>
                <div className="inline">
                  {repeated ? <input className="edit" value={category.name} readOnly aria-label={`${title}: ${category.name}`} aria-describedby={`cat-dup-${category.id}`} aria-description="Conserva una copia para renombrar."/> : <Edit label={title} value={category.name} onSave={(value) => save(() => api.patchCategory(category.id, { name: value }))} />}
                  <button
                    className="danger cat-delete"
                    type="button"
                    aria-label={repeated ? `Quitar una copia de ${category.name}` : `Borrar ${category.name}`}
                    title={repeated ? `Quitar una copia de ${category.name}` : `Borrar ${category.name}`}
                    onClick={() => {
                      if (repeated) {
                        if (!window.confirm(`¿Quitar esta copia de «${category.name}»? El nombre seguirá disponible y no cambia ningún movimiento ni referencia.`)) return;
                        const request={removed:category.id, keep:copies.find(id=>id!==category.id)};
                        duplicateFocus.current=request;
                        Promise.resolve(save(() => api.deleteCategory(category.id))).catch(()=>{
                          if(duplicateFocus.current===request) duplicateFocus.current=null;
                        });
                        return;
                      }
                      const enVistas = vistas.length ? ` ${vistas.length === 1 ? "La vista guardada" : "Las vistas guardadas"} ${new Intl.ListFormat("es", { type: "conjunction" }).format(vistas.map((nombre) => `«${nombre}»`))} ${vistas.length === 1 ? "sigue" : "siguen"} filtrando por este método: borrarlo de la lista no ${vistas.length === 1 ? "la cambia" : "las cambia"}.` : "";
                      if (!window.confirm(used ? `«${category.name}»: ${usageText(use, vistas)}. Borrarla no borra estas referencias, pero ya no podrás elegir la categoría al anotar.${enVistas} Puedes volver a agregarla desde los nombres usados fuera de la lista. ¿Borrarla?` : `¿Borrar la categoría «${category.name}»? No se encontraron referencias en tus datos.`)) return;
                      save(() => api.deleteCategory(category.id));
                    }}
                  >×</button>
                </div>
                {repeated ? <span id={`cat-dup-${category.id}`} className="cat-use cat-dup">Duplicada · {usageText(use, vistas, true)}</span> : <span className={`cat-use ${used ? "" : "cat-unused"}`}>{usageText(use, vistas, true)}</span>}
              </div>
            );
          })}
        </div>
      )}
      <form className="add-form" onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next || duplicate) return;
        createLock.run(async()=>{try{await save(()=>api.createCategory({group,name:next}));setName("");}catch{/* Keep name for retry. */}});
      }}>
        <input
          className="edit"
          disabled={createLock.busy} aria-label={`Nueva categoría de ${title}`}
          aria-invalid={duplicate ? "true" : undefined}
          placeholder="Agregar"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={createLock.busy||!name.trim() || Boolean(duplicate)} aria-label={`Agregar a ${title}`}>+</button>
      </form>
      {duplicate ? <p className="hint cat-dup" role="status">Ese nombre ya está en {title}.</p> : null}
    </section>
  );
}

import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import { PlanButton } from "../PaymentPlan";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useEffect, useState } from "react";
import { api } from "../api";
import { money, pct, fechaCorta, cuenta, statusIsOk, statusIsWarn, statusText } from "../format";
import { Edit } from "../ui";
import { routeWeek } from "../dataLinks";
import { findDuplicateBudgetLine } from "../../server/validation.js";
import { biggestOverrun, linesTotals, missingDueDay, weekStatus, weeklyLinesOf } from "../presupuestoStats";
import "./presupuesto.css";

function allBudgetLines(state) {
  const groups = state.budget || {};
  return Object.values(groups).flatMap((group) => group.lines || []);
}

const GROUPS = [
  ["ingreso", "Ingresos", ""],
  ["fijo", "Gastos fijos", "Con día de pago, el gasto aparece en Próximos. Si se llama igual que una deuda, no se cuenta dos veces."],
  ["variable", "Gastos variables", ""],
  ["ahorro", "Ahorro", ""],
  ["deuda", "Pago de deuda", "Usa el mismo nombre que tiene la deuda en Pasivos para que el pago cuente ahí."],
];

function weekFromRoute(route) {
  const week = routeWeek(route);
  return week == null ? "mes" : String(week);
}

export default function Presupuesto({ state, save, route, inFrame = false }) {
  const path = inFrame ? "/plan/presupuesto/completo" : "/presupuesto";
  const [weekFilter, setWeekFilter] = useState(() => weekFromRoute(route));
  useEffect(() => {
    setWeekFilter(weekFromRoute(route));
  }, [route]);

  function selectWeek(next) {
    setWeekFilter(next);
    window.location.hash = next === "mes" ? `#${path}` : `#${path}/${next}`;
  }

  const active = state.activeMonth;
  const selectedWeek = weekFilter === "mes" ? null : Number(weekFilter);
  const weekBucket = (state.budgetWeeks || []).find((item) => item.week === selectedWeek)
    || { groups: {}, income: 0, incomeActual: 0, amount: 0, spent: 0 };
  const plannedIncome = selectedWeek == null ? state.budgetIncome : weekBucket.income;
  const actualIncome = selectedWeek == null ? state.budgetIncomeActual : weekBucket.incomeActual;
  const plannedSpend = selectedWeek == null ? state.budgetTotal : weekBucket.amount;
  const actualSpend = selectedWeek == null ? state.budgetSpent : weekBucket.spent;
  const remaining = plannedSpend - actualSpend;
  const over = remaining < 0;
  const planGap = plannedIncome - plannedSpend;
  const usedShare = plannedSpend > 0 ? actualSpend / plannedSpend : null;
  const incomeMeta = plannedIncome === 0 && plannedSpend > 0
    ? `Planea tu ingreso: el plan gasta ${money(plannedSpend)}`
    : planGap < 0
      ? `El plan gasta ${money(-planGap)} más de lo que entra`
      : `Recibido ${money(actualIncome)} · sobran ${money(planGap)} en el plan`;
  const planShort = plannedIncome === 0 ? plannedSpend > 0 : planGap < 0;
  const worst = biggestOverrun(weekBucket.groups);
  const GROUP_TITLES = Object.fromEntries(GROUPS.map(([id, title]) => [id, title]));

  return (
    <main className="tower presupuesto-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de dinero</p>
          <h1>Presupuesto</h1>
        </div>
        <p className="sub tower-brief">{active?.label || "—"}</p>
      </header>
      <WorkflowBar />

      <nav className="month-row ledger-week-nav" aria-label="Semanas del presupuesto">
        <button
          type="button"
          className={selectedWeek == null ? "ledger-week-link is-active" : "ledger-week-link"}
          aria-current={selectedWeek == null ? "page" : undefined}
          onClick={() => selectWeek("mes")}
        >
          Mes
        </button>
        {[1, 2, 3, 4].map((num) => {
          const meta = (state.budgetWeeks || []).find((item) => item.week === num);
          return (
            <button
              key={num}
              type="button"
              className={selectedWeek === num ? "ledger-week-link is-active" : "ledger-week-link"}
              aria-current={selectedWeek === num ? "page" : undefined}
              onClick={() => selectWeek(String(num))}
            >
              Semana {num}
              {meta?.from ? <span className="muted"> · {fechaCorta(meta.from)}</span> : null}
              {weekStatus(meta) === "over" ? <span className="budget-week-over"> · pasada</span> : null}
            </button>
          );
        })}
        {active && selectedWeek != null ? (
          <a className="ledger-week-link" href={`#/mes/${active.id}/semana/${selectedWeek}`}>
            Ver real semana {selectedWeek}
          </a>
        ) : active ? (
          <a className="ledger-week-link" href={`#/mes/${active.id}`}>Ver mes</a>
        ) : null}
      </nav>

      <PanelWorkspace page="presupuesto">
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Indicadores de presupuesto">
        <article className="ops-cell">
          <div className="ops-label">Ingreso planeado</div>
          <div className="ops-value">{money(plannedIncome)}</div>
          <div className={planShort ? "ops-meta warn-text" : "ops-meta"}>{incomeMeta}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Gasto planeado</div>
          <div className="ops-value">{money(plannedSpend)}</div>
          <div className="ops-meta">Gastado {money(actualSpend)}{usedShare == null ? "" : ` · ${pct(usedShare, 0)} del plan`}</div>
        </article>
        <article className={`ops-cell ${over ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">{over ? "Te pasaste" : "Queda por gastar"}</div>
          <div className="ops-value">{money(Math.abs(remaining))}</div>
          <div className="ops-meta">{plannedSpend === 0 ? "Sin gastos planeados todavía" : over ? "Gastaste más de lo planeado" : "Dentro del plan"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Vista</div>
          <div className="ops-value ops-value-sm">{selectedWeek == null ? "Mes" : `Semana ${selectedWeek}`}</div>
          <div className="ops-meta">{active?.label || "Sin mes"}</div>
        </article>
        <article className={`ops-cell ${worst ? "ops-warn" : ""}`}>
          <div className="ops-label">Lo que más se pasó</div>
          <div className="ops-value ops-value-sm">{worst ? worst.name : "Nada"}</div>
          <div className="ops-meta">
            {worst
              ? <>{money(worst.over)} sobre el plan en <a href={`#${path}${selectedWeek == null ? "" : "/"+selectedWeek}#budget-${worst.group}`}>{GROUP_TITLES[worst.group]}</a></>
              : "Ninguna línea de gasto pasa su plan"}
          </div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado del presupuesto">
        <span className={`traffic-chip ${over ? "traffic-warn" : "traffic-ok"}`}>
          {over ? "Sobre plan" : "Dentro del plan"}
        </span>
        <span className="traffic-chip">{selectedWeek == null ? "Mes completo" : `Semana ${selectedWeek}`}</span>
        <span className="traffic-chip">Ingreso recibido {money(actualIncome)}</span>
        {planShort ? <span className="traffic-chip traffic-warn">El plan no está cubierto por el ingreso</span> : null}
      </section>

        </WorkspacePanel>
      {GROUPS.map(([group, title, note]) => {
        const bucket = weekBucket.groups?.[group] || { lines: [], amount: 0, spent: 0, difference: 0 };
        const actualLabel = group === "ingreso" ? "recibido" : "gastado";
        return (
          <WorkspacePanel key={group} id={group} label={title} minSpan={6}>
            <h2 id={`budget-${group}`}>{title}</h2>
            {note ? <p className="hint">{note}</p> : null}
            <GroupNotes
              group={group}
              bucketLines={bucket.lines || []}
              allLines={state.budget?.[group]?.lines || []}
              selectedWeek={selectedWeek}
            />
            <Lines
              group={group}
              lines={bucket.lines || []}
              week={selectedWeek}
              state={state}
              save={save}
            />
            <p className="hint muted">
              {(bucket.lines || []).length === 0 ? "Sin líneas todavía." : <>{cuenta((bucket.lines || []).length, "línea", "líneas")} · {money(bucket.amount)} planeado · {money(bucket.spent)} {actualLabel} · {group === "ingreso"
                ? (bucket.spent >= bucket.amount ? `${money(bucket.spent - bucket.amount)} por encima` : `faltan ${money(bucket.amount - bucket.spent)}`)
                : (bucket.difference < 0 ? `te pasaste ${money(-bucket.difference)}` : `quedan ${money(bucket.difference)}`)}</>}
            </p>
          </WorkspacePanel>
        );
      })}
      </PanelWorkspace>
    </main>
  );
}

function Lines({ group, lines, week, state, save }) {
  const [name, setName] = useState("");
  const createLock=useSubmitLock();
  useDraftGuard(Boolean(name.trim()||createLock.busy));
  const names = group === "deuda"
    ? state.debts.rows.map((debt) => debt.name)
    : state.categories.filter((category) => category.group === group).map((category) => category.name);
  const amountLabel = week == null ? "Monto" : `Semana ${week}`;
  const actualHeader = group === "ingreso" ? "Recibido" : "Gastado";
  const colSpan = group === "fijo" ? 8 : 7;
  const totals = linesTotals(lines);
  const groupTitle = GROUPS.find(([id]) => id === group)?.[1] || group;

  return (
    <>
      <div className="table-wrap budget-lines">
        <table>
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Plan</th>
              {group === "fijo" ? <th>Día</th> : null}
              <th>{actualHeader}</th>
              <th>Diferencia</th>
              <th>% del plan</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? <tr><td colSpan={colSpan} className="muted">Sin líneas en este periodo.</td></tr> : null}
            {lines.map((line) => (
              <tr key={line.id}>
                <td className="budget-name" data-label="Categoría">
                  <Edit
                    label="Categoría"
                    list={`budget-options-${group}`}
                    value={line.name}
                    onSave={async (value) => {
                      const next = String(value || "").trim();
                      const dup = findDuplicateBudgetLine(allBudgetLines(state), {
                        name: next,
                        group,
                        week: line.week ?? week,
                        excludeId: line.id,
                      });
                      let allowDuplicate = false;
                      if (dup) {
                        if (!window.confirm(`Ya existe «${next}» en este periodo. ¿Guardar de todos modos?`)) {
                          throw new Error("cancelado");
                        }
                        allowDuplicate = true;
                      }
                      await save(() => api.patchBudget(line.id, { name: value, allowDuplicate }));
                    }}
                  />
                </td>
                <td data-label="Plan"><Edit kind="number" label={amountLabel} value={line.monthlyAmount} onSave={(value) => save(() => api.patchBudget(line.id, { monthlyAmount: value }))} /></td>
                {group === "fijo" ? <td className="budget-due" data-label="Día de pago"><Edit kind="number" label="Día de pago" value={line.dueDay} onSave={(value) => save(() => api.patchBudget(line.id, { dueDay: value }))} /><PlanButton item={line} source="fijo" today={state.today} save={save} /></td> : null}
                <td className="num" data-label={actualHeader}>{money(line.spent)}</td>
                <td className="num" data-label="Diferencia">{line.difference == null ? "—" : money(line.difference)}</td>
                <td className="num" data-label="% del plan">{line.used == null ? "—" : pct(line.used, 0)}</td>
                <td data-label="Estado" className={statusIsWarn(line.status) ? "warn-text" : statusIsOk(line.status) ? "ok-text" : ""}>
                  {statusText(line.status)}
                </td>
                <td className="budget-remove">
                  <button
                    className="danger"
                    type="button"
                    aria-label={`Quitar ${line.name || "línea sin nombre"}`}
                    onClick={() => {
                      const plan = Number(line.monthlyAmount) || 0;
                      const detail = plan ? ` (plan ${money(plan)})` : "";
                      if (!window.confirm(`¿Quitar «${line.name || "línea sin nombre"}»${detail} del presupuesto? Los movimientos que ya anotaste no se borran.`)) return;
                      save(() => api.deleteBudget(line.id));
                    }}
                  >
                    Quitar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          {lines.length > 1 ? (
            <tfoot>
              <tr className="table-total">
                <th scope="row">Total</th>
                <td className="num" data-label="Plan">{money(totals.plan)}</td>
                {group === "fijo" ? <td /> : null}
                <td className="num" data-label={actualHeader}>{money(totals.spent)}</td>
                <td className="num" data-label="Diferencia">{money(totals.difference)}</td>
                <td className="num" data-label="% del plan">{totals.used == null ? "—" : pct(totals.used, 0)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <form className="add-form" onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next) return;
        createLock.run(async()=>{try{
        const dup = findDuplicateBudgetLine(allBudgetLines(state), { name: next, group, week });
        let allowDuplicate = false;
        if (dup) {
          if (!window.confirm(`Ya existe «${next}» en este periodo. ¿Crear de todos modos?`)) return;
          allowDuplicate = true;
        }
        await save(()=>api.createBudget({group,name:next,week,allowDuplicate}));setName("");
        }catch{/* Keep name for retry. */}});
      }}>
        <input
          className="edit grow"
          list={`budget-options-${group}`}
          disabled={createLock.busy} aria-label={`Nueva línea de ${group}`}
          placeholder={week == null ? "Agregar al mes" : `Agregar a semana ${week}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={createLock.busy||!name.trim()} aria-label={`Agregar a ${groupTitle}`}>Agregar</button>
      </form>
      <datalist id={`budget-options-${group}`}>{names.map((item) => <option key={item} value={item} />)}</datalist>
    </>
  );
}

/**
 * Avisos de un grupo: líneas sin monto, gastos fijos sin día (no salen en
 * Próximos) y, en la vista de Mes, las líneas que viven en una semana y por
 * eso no aparecen en esta tabla.
 */
function GroupNotes({ group, bucketLines, allLines, selectedWeek }) {
  const totals = linesTotals(bucketLines);
  const noDay = group === "fijo" ? missingDueDay(bucketLines) : [];
  const weekly = selectedWeek == null ? weeklyLinesOf(allLines) : [];
  if (!totals.withoutPlan && !noDay.length && !weekly.length) return null;
  return (
    <ul className="budget-notes">
      {totals.withoutPlan ? (
        <li>{cuenta(totals.withoutPlan, "línea no tiene", "líneas no tienen")} monto planeado: escribe cuánto esperas en la columna Plan.</li>
      ) : null}
      {noDay.length ? (
        <li>
          {noDay.length === 1 ? `«${noDay[0].name}» no tiene día de pago` : `${noDay.length} gastos fijos no tienen día de pago`}
          {": no salen en "}<a href="#/proximos">Próximos</a>.
        </li>
      ) : null}
      {weekly.length ? (
        <li>
          {"También hay líneas por semana que no se ven aquí: "}
          {weekly.map((item, index) => (
            <span key={item.week}>
              {index ? ", " : ""}
              <a href={`#/presupuesto/${item.week}`}>semana {item.week}</a>
              {` (${cuenta(item.count, "línea", "líneas")}, ${money(item.plan)})`}
            </span>
          ))}
          .
        </li>
      ) : null}
    </ul>
  );
}

import { PlanButton } from "../PaymentPlan";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useEffect, useState } from "react";
import { api } from "../api";
import { money, pct, fechaCorta, statusIsOk, statusIsWarn, statusText } from "../format";
import { Edit } from "../ui";
import { routeWeek } from "../dataLinks";
import { findDuplicateBudgetLine } from "../../server/validation.js";

function allBudgetLines(state) {
  const groups = state.budget || {};
  return Object.values(groups).flatMap((group) => group.lines || []);
}

const GROUPS = [
  ["ingreso", "Ingresos", ""],
  ["fijo", "Gastos fijos", "Día → Próximos · mismo nombre que deuda = no duplica"],
  ["variable", "Gastos variables", ""],
  ["ahorro", "Ahorro", ""],
  ["deuda", "Pago de deuda", "Nombre exacto de la deuda"],
];

function weekFromRoute(route) {
  const week = routeWeek(route);
  return week == null ? "mes" : String(week);
}

export default function Presupuesto({ state, save, route }) {
  const [weekFilter, setWeekFilter] = useState(() => weekFromRoute(route));
  useEffect(() => {
    setWeekFilter(weekFromRoute(route));
  }, [route]);

  function selectWeek(next) {
    setWeekFilter(next);
    window.location.hash = next === "mes" ? "#/presupuesto" : `#/presupuesto/${next}`;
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

  return (
    <main className="tower presupuesto-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de dinero</p>
          <h1>Presupuesto</h1>
        </div>
        <p className="sub tower-brief">{active?.label || "—"}</p>
      </header>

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
          <div className="ops-label">Ingreso plan</div>
          <div className="ops-value">{money(plannedIncome)}</div>
          <div className="ops-meta">Recibido {money(actualIncome)}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Gasto plan</div>
          <div className="ops-value">{money(plannedSpend)}</div>
          <div className="ops-meta">Gastado {money(actualSpend)}</div>
        </article>
        <article className={`ops-cell ${over ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Queda</div>
          <div className="ops-value">{money(remaining)}</div>
          <div className="ops-meta">{over ? "Sobre presupuesto" : "Dentro del plan"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Vista</div>
          <div className="ops-value ops-value-sm">{selectedWeek == null ? "Mes" : `Semana ${selectedWeek}`}</div>
          <div className="ops-meta">{active?.label || "Sin mes"}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado del presupuesto">
        <span className={`traffic-chip ${over ? "traffic-warn" : "traffic-ok"}`}>
          {over ? "Sobre plan" : "Dentro del plan"}
        </span>
        <span className="traffic-chip">{selectedWeek == null ? "Mes completo" : `Semana ${selectedWeek}`}</span>
        <span className="traffic-chip">Ingreso real {money(actualIncome)}</span>
      </section>

        </WorkspacePanel>
      {GROUPS.map(([group, title, note]) => {
        const bucket = weekBucket.groups?.[group] || { lines: [], amount: 0, spent: 0, difference: 0 };
        const actualLabel = group === "ingreso" ? "recibido" : "gastado";
        return (
          <WorkspacePanel key={group} id={group} label={title} minSpan={6}>
            <h2>{title}</h2>
            {note ? <p className="hint">{note}</p> : null}
            <Lines
              group={group}
              lines={bucket.lines || []}
              week={selectedWeek}
              state={state}
              save={save}
            />
            <p className="hint muted">
              {money(bucket.amount)} plan · {money(bucket.spent)} {actualLabel} · Δ {money(bucket.difference)}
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
  const names = group === "deuda"
    ? state.debts.rows.map((debt) => debt.name)
    : state.categories.filter((category) => category.group === group).map((category) => category.name);
  const amountLabel = week == null ? "Monto" : `Semana ${week}`;
  const actualHeader = group === "ingreso" ? "Recibido" : "Gastado";
  const colSpan = group === "fijo" ? 8 : 7;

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
              <th>Δ</th>
              <th>%</th>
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
                    list={`budget-${group}`}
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
                <td className="budget-remove"><button className="danger" type="button" onClick={() => save(() => api.deleteBudget(line.id))}>Quitar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="add-form" onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next) return;
        const dup = findDuplicateBudgetLine(allBudgetLines(state), { name: next, group, week });
        let allowDuplicate = false;
        if (dup) {
          if (!window.confirm(`Ya existe «${next}» en este periodo. ¿Crear de todos modos?`)) return;
          allowDuplicate = true;
        }
        setName("");
        save(() => api.createBudget({ group, name: next, week, allowDuplicate }));
      }}>
        <input
          className="edit grow"
          list={`budget-${group}`}
          aria-label={`Nueva línea de ${group}`}
          placeholder={week == null ? "Agregar al mes" : `Agregar a semana ${week}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit">Agregar</button>
      </form>
      <datalist id={`budget-${group}`}>{names.map((item) => <option key={item} value={item} />)}</datalist>
    </>
  );
}

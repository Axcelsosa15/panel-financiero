import { CanonicalCardDetail } from "./CardDetails.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { focoPresupuestoAlQuitar } from "../focoAlQuitar.js";
import { useMemo, useState } from "react";
import { budgetTiming, budgetTimingNote } from "../budgetTiming.js";
import { PlanButton } from "../PaymentPlan";
import { api } from "../api";
import { money, pct, fechaCorta, statusIsOk, statusIsWarn, statusText } from "../format";
import { Edit } from "../ui";
import { mesLegible } from "./simpleModel.js";
import CifraTraza from "../CifraTraza.jsx";
import { trazaPresupuesto, trazaPresupuestoSemana } from "../trazaCuentas.js";
import { routeWeek } from "../dataLinks";
import { findDuplicateBudgetLine } from "../../server/validation.js";
import { allBudgetLines, confirmOtherGroup, renameBudgetLine } from "../presupuestoRename";
import { incomeOutsidePlanNote, planShortNote, unplannedNote, weekStatus, weeklySpendNote, planPorConfirmar, movimientosPorConfirmar, lineaRealPorConfirmar, budgetLineEvidence, budgetNameUncertain, budgetLineDisplay } from "../presupuestoStats";
import PresupuestoAvisos from "../PresupuestoAvisos";
import BotonAccion from "../BotonAccion.jsx";
import { useSubmitLock } from "../useSubmitLock.js";
import { useDraftGuard } from "../draftGuard.js";
import { hrefOf } from "./routes.js";
import { toSimpleHref } from "./links.js";
import "./presupuesto.css";

/**
 * Presupuesto completo con el diseño nuevo. Tiene todo lo de la página vieja:
 * filtro Mes / Semana 1-4, indicadores, los cinco grupos con sus líneas
 * editables, día de pago y cuotas de los fijos, y los mismos avisos.
 */

const BASE = "/plan/presupuesto/completo";

const GROUPS = [
  ["ingreso", "Ingresos", ""],
  ["fijo", "Gastos fijos", "Día → Próximos · mismo nombre que deuda = no duplica"],
  ["variable", "Gastos variables", ""],
  ["ahorro", "Ahorro", ""],
  ["deuda", "Pago de deuda", "Nombre exacto de la deuda"],
];

export default function PresupuestoCompleto({ state, save, route, volver = true }) {
  const week = routeWeek(route);
  const selectedWeek = week == null ? null : Number(week);
  const active = state.activeMonth;
  const weekBucket = (state.budgetWeeks || []).find((item) => item.week === selectedWeek)
    || { groups: {}, income: 0, incomeActual: 0, amount: 0, spent: 0 };
  const plannedIncome = selectedWeek == null ? state.budgetIncome : weekBucket.income;
  const actualIncome = selectedWeek == null ? state.budgetIncomeActual : weekBucket.incomeActual;
  const incomeOutside = incomeOutsidePlanNote(actualIncome, selectedWeek == null ? state.budget?.ingreso?.spent : weekBucket.groups?.ingreso?.spent, selectedWeek);
  const plannedSpend = selectedWeek == null ? state.budgetTotal : weekBucket.amount;
  const actualSpend = selectedWeek == null ? state.budgetSpent : weekBucket.spent;
  const remaining = plannedSpend - actualSpend;
  const timingNote = useMemo(() => budgetTimingNote(budgetTiming(state, selectedWeek)), [state, selectedWeek]);
  const over = remaining < 0;
  const unplanned = selectedWeek == null ? unplannedNote(state.budgetUnplanned) : null;
  const weeklySpend = weeklySpendNote(state, selectedWeek, actualSpend);
  const identityUncertain=budgetLineEvidence(state),inWeek=(row,week)=>week==null||Number(row.week)===week;
  const uncertainPlan=allBudgetLines(state).filter(line=>planPorConfirmar(line)||identityUncertain(line)||budgetNameUncertain(line));
  const planProvisional=uncertainPlan.filter(line=>inWeek(line,selectedWeek)).length;
  const planIdentity=uncertainPlan.some(line=>inWeek(line,selectedWeek)&&identityUncertain(line));
  const planName=uncertainPlan.some(line=>inWeek(line,selectedWeek)&&budgetNameUncertain(line));
  // Build global identity evidence once per render, not again for every tab.
  const actualInciertoMes=movimientosPorConfirmar(state);
  const actualIncierto=actualInciertoMes.filter(txn=>inWeek(txn,selectedWeek));
  const provisional = planProvisional > 0 || actualIncierto.length > 0;
  const avisoProvisional = planIdentity ? "Margen provisional · hay líneas con identidad por confirmar" + (actualIncierto.length ? " y movimientos por confirmar" : "") : planName ? "Margen provisional · hay categorías por identificar" + (actualIncierto.length ? " y movimientos por confirmar" : "") : planProvisional && actualIncierto.length ? "Margen provisional · hay montos del plan y movimientos por confirmar"
    : planProvisional ? "Margen provisional · hay montos del plan por confirmar" : "Margen provisional · hay movimientos por confirmar";
  const planShort = planProvisional ? null : planShortNote(plannedIncome, plannedSpend);
  const vista = selectedWeek == null ? "Mes" : `Semana ${selectedWeek}`;

  const realHref = active
    ? toSimpleHref(selectedWeek != null ? `#/mes/${active.id}/semana/${selectedWeek}` : `#/mes/${active.id}`)
    : null;

  return (
    <div className="s-stack s-budget-full">
      {/* Si arriba ya está «← Volver a…» (la pantalla de la que llegaste), no se pinta un segundo. */}
      {volver ? <a className="s-link s-legacy-back" href={hrefOf("/plan/presupuesto")}>← Volver a Presupuesto</a> : null}

      <ExpandableCard className={`s-hero${over && !provisional ? " is-over" : ""}`} aria-label="Indicadores de presupuesto" label="margen del plan" summary={<>
        <p className="s-eyebrow">Margen del plan · {vista} · {active?.label ? mesLegible(active.label) : "Sin mes"}</p>
        <p className="s-hero-number">{active ? <CifraTraza traza={() => selectedWeek == null ? trazaPresupuesto(state) : trazaPresupuestoSemana(state, selectedWeek)} nombre={selectedWeek == null ? "tu presupuesto del mes" : `tu margen de la semana ${selectedWeek}`}>{money(remaining)}</CifraTraza> : money(remaining)}</p>
        <p className="s-hero-foot">{provisional ? avisoProvisional : over ? "Sobre presupuesto" : "Dentro del plan"}</p>
        <dl className="s-cheque-lines">
          <div><dt>Ingreso plan</dt><dd>{money(plannedIncome)}</dd></div>
          <div><dt>Recibido</dt><dd>{money(actualIncome)}</dd></div>
          <div><dt>Gasto plan</dt><dd>{money(plannedSpend)}</dd></div>
          <div><dt>{selectedWeek == null ? (timingNote ? "Gasto registrado" : "Gastado") : "En límites semanales"}</dt><dd>{money(actualSpend)}</dd></div>
        </dl>
        <ul className="s-budget-chips" aria-label="Estado del presupuesto">
          <li className={provisional || over ? "is-warn" : "is-ok"}>{provisional ? "Plan provisional" : over ? "Sobre plan" : "Dentro del plan"}</li>
          <li>{selectedWeek == null ? "Mes completo" : `Semana ${selectedWeek}`}</li>
          <li>Ingreso real {money(actualIncome)}</li>
        </ul>
        {actualIncierto.length && realHref ? <p className="s-hero-foot"><a className="s-link" href={realHref}>Revisar movimientos por confirmar →</a></p> : null}
        {timingNote ? <p className="s-hero-foot" data-budget-timing>{timingNote}</p> : null}
        {weeklySpend ? <p className="s-hero-foot">{weeklySpend}</p> : null}
        {incomeOutside ? <p className="s-hero-foot">{incomeOutside}</p> : null}
        {planShort ? <p className="s-hero-foot">{planShort}.</p> : null}
        {unplanned ? <p className="s-hero-foot">{unplanned}</p> : null}
        <p className="s-hero-foot">Este margen no es saldo bancario. <a className="s-link" href={hrefOf("/plan/cheque")}>Ver dinero disponible hasta el cobro</a></p>
      </>} details={<CanonicalCardDetail trace={()=>selectedWeek==null?trazaPresupuesto(state):trazaPresupuestoSemana(state,selectedWeek)} href={realHref}/>}/>

      <nav className="s-budget-weeks" aria-label="Semanas del presupuesto">
        <div className="s-seg">
          <a href={hrefOf(BASE)} className={selectedWeek == null ? "is-on" : ""} aria-current={selectedWeek == null ? "page" : undefined}>Mes</a>
          {[1, 2, 3, 4].map((num) => {
            const meta = (state.budgetWeeks || []).find((item) => item.week === num);
            return (
              <a
                key={num}
                href={hrefOf(`${BASE}/${num}`)}
                className={selectedWeek === num ? "is-on" : ""}
                aria-current={selectedWeek === num ? "page" : undefined}
              >
                Semana {num}
                {meta?.from ? <span className="s-muted"> · {fechaCorta(meta.from)}</span> : null}
                {weekStatus(meta, actualInciertoMes.some(txn=>inWeek(txn,num)) || uncertainPlan.some(line=>inWeek(line,num))) === "over" ? <span className="s-week-over"> · pasada</span> : null}
              </a>
            );
          })}
        </div>
        {realHref ? (
          <a className="s-link" href={realHref}>{selectedWeek != null ? `Ver real semana ${selectedWeek}` : "Ver mes"} →</a>
        ) : null}
      </nav>

      {GROUPS.map(([group, title, note]) => {
        const bucket = weekBucket.groups?.[group] || { lines: [], amount: 0, spent: 0, difference: 0 };
        const actualLabel = group === "ingreso" ? "recibido" : "gastado";
        const groupProvisional = (bucket.lines || []).some(line => planPorConfirmar(line) || identityUncertain(line) || budgetNameUncertain(line) || lineaRealPorConfirmar(line, actualIncierto));
        return (
          <section key={group} className="s-card s-budget-group" aria-label={title}>
            <header className="s-card-head">
              <h2>{title}</h2>
              <span className="s-muted">{money(bucket.amount)} plan</span>
            </header>
            {note ? <p className="s-hint">{note}</p> : null}
            <PresupuestoAvisos
              group={group}
              bucketLines={bucket.lines || []}
              allLines={state.budget?.[group]?.lines || []}
              selectedWeek={selectedWeek}
              proximosHref={toSimpleHref("#/proximos")}
              weekHref={(num) => hrefOf(`${BASE}/${num}`)}
            />
            <Lines group={group} lines={bucket.lines || []} week={selectedWeek} state={state} save={save} actualIncierto={actualIncierto} />
            <p className="s-hint s-budget-sum">
              {money(bucket.amount)} plan · {money(bucket.spent)} {actualLabel} · {groupProvisional ? "subtotal provisional" : `Δ ${money(bucket.difference)}`}
            </p>
          </section>
        );
      })}

      <a className="s-link" href="#/presupuesto" data-salir-del-marco="">Vista clásica con paneles movibles →</a>
    </div>
  );
}

function Lines({ group, lines, week, state, save, actualIncierto = [] }) {
  const [name, setName] = useState("");
  const createLock = useSubmitLock();
  useDraftGuard(Boolean(name.trim() || createLock.busy));
  const names = group === "deuda"
    ? (state.debts?.rows || []).map((debt) => debt.name)
    : (state.categories || []).filter((category) => category.group === group).map((category) => category.name);
  const amountLabel = week == null ? "Monto" : `Semana ${week}`;
  const actualHeader = group === "ingreso" ? "Recibido" : "Gastado";
  const realIncierto = line => lineaRealPorConfirmar(line, actualIncierto);
  const identityUncertain=budgetLineEvidence(state);
  const lineaIncierta = line => planPorConfirmar(line) || identityUncertain(line) || budgetNameUncertain(line) || realIncierto(line);
  const colSpan = group === "fijo" ? 8 : 7;

  return (
    <>
      <div className="s-budget-table">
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
              <th><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? <tr><td colSpan={colSpan} className="s-muted">Sin líneas en este periodo.</td></tr> : null}
            {lines.map((line,index) => {
              const identity=identityUncertain(line);
              return (
              <tr key={identity?`ambiguous-${index}`:line.id} id={identity?undefined:`budget-line-${line.id}`} data-budget-identity-uncertain={identity?"":undefined}>
                <td className="s-budget-name" data-label="Categoría">
                  {identity ? <span>{budgetLineDisplay(line)}</span> : <Edit
                    label="Categoría"
                    list={`s-budget-${group}`}
                    value={budgetNameUncertain(line) ? "" : line.name}
                    placeholder={budgetNameUncertain(line) ? "Nombre por confirmar" : ""}
                    onSave={renameBudgetLine({ state, save, line, group, week })}
                  />}
                </td>
                <td data-label="Plan">{identity?<span>{money(line.monthlyAmount)}</span>:<Edit kind="number" label={amountLabel} value={line.monthlyAmount} onSave={(value) => save(() => api.patchBudget(line.id, { monthlyAmount: value }))} />}</td>
                {group === "fijo" ? (
                  <td className="s-budget-due" data-label="Día de pago">
                    {identity?<span>{line.dueDay??"—"}</span>:<><Edit kind="number" label="Día de pago" value={line.dueDay} onSave={(value) => save(() => api.patchBudget(line.id, { dueDay: value }))} />
                    {!budgetNameUncertain(line) ? <PlanButton item={line} source="fijo" today={state.today} save={save} /> : null}</>}
                  </td>
                ) : null}
                <td className="num" data-label={actualHeader}>{money(line.spent)}</td>
                <td className="num" data-label="Diferencia">{lineaIncierta(line) || line.difference == null ? "—" : money(line.difference)}</td>
                <td className="num" data-label="% del plan">{lineaIncierta(line) || line.used == null ? "—" : pct(line.used, 0)}</td>
                <td data-label="Estado" className={lineaIncierta(line) ? "muted" : statusIsWarn(line.status) ? "is-warn" : statusIsOk(line.status) ? "is-ok" : ""}>
                  {identity ? "Identidad por confirmar" : budgetNameUncertain(line) ? "Categoría por identificar" : planPorConfirmar(line) ? "Monto por confirmar" : realIncierto(line) ? "Movimiento por confirmar" : statusText(line.status)}
                </td>
                <td className="s-budget-remove">
                  <button className="s-ghost" type="button" disabled={identity} aria-label={`Quitar ${line.name}`} onClick={({ currentTarget }) => {
                    if (!window.confirm(`¿Quitar «${line.name || "línea sin nombre"}» del presupuesto? Los movimientos que ya anotaste no se borran.`)) return;
                    const restore = focoPresupuestoAlQuitar(currentTarget);
                    save(() => api.deleteBudget(line.id)).then(restore, () => {});
                  }}>Quitar</button>
                </td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>
      <form className="s-add-line" onSubmit={(event) => {
        event.preventDefault();
        const next = name.trim();
        if (!next) return;
        const dup = findDuplicateBudgetLine(allBudgetLines(state), { name: next, group, week });
        let allowDuplicate = false;
        if (dup) {
          if (!window.confirm(`Ya existe «${next}» en este periodo. ¿Crear de todos modos?`)) return;
          allowDuplicate = true;
        } else if (!confirmOtherGroup(allBudgetLines(state), { name: next, group })) return;
        // El nombre se queda hasta que se guarda: si falla, no hay que escribirlo otra vez.
        createLock.run(() => save(() => api.createBudget({ group, name: next, week, allowDuplicate })).then(() => setName(""), () => {}));
      }}>
        <input
          list={`s-budget-${group}`}
          aria-label={`Nueva línea de ${group}`}
          placeholder={week == null ? "Agregar al mes" : `Agregar a semana ${week}`}
          value={name}
          readOnly={createLock.busy}
          onChange={(event) => setName(event.target.value)}
        />
        <BotonAccion type="submit" className="s-ghost" ocupado={createLock.busy} disabled={!name.trim()}>Agregar</BotonAccion>
      </form>
      <datalist id={`s-budget-${group}`}>{names.map((item) => <option key={item} value={item} />)}</datalist>
    </>
  );
}

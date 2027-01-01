import { focoPresupuestoAlQuitar } from "../focoAlQuitar.js";
import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import { PlanButton } from "../PaymentPlan";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useEffect, useMemo, useState } from "react";
import { budgetTiming, budgetTimingNote } from "../budgetTiming.js";
import { api } from "../api";
import { money, pct, fechaCorta, cuenta, statusIsOk, statusIsWarn, statusText } from "../format";
import { Edit } from "../ui";
import CifraTraza from "../CifraTraza.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import { trazaPresupuesto, trazaPresupuestoSemana } from "../trazaCuentas.js";
import { routeWeek } from "../dataLinks";
import { findDuplicateBudgetLine } from "../../server/validation.js";
import { allBudgetLines, confirmOtherGroup, renameBudgetLine } from "../presupuestoRename";
import { incomeOutsidePlanNote, biggestOverrun, linesTotals, planShortNote, unplannedNote, weekStatus, weeklySpendNote, planPorConfirmar, movimientosPorConfirmar, lineaRealPorConfirmar, budgetLineEvidence, budgetNameUncertain, budgetLineDisplay } from "../presupuestoStats";
import PresupuestoAvisos from "../PresupuestoAvisos";
import "./presupuesto.css";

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

/** Inline summary keeps the current period and uses the same trace as CifraTraza. */
function BudgetTraceDetail({ state, selectedWeek, provisional }) {
  let trace=null;
  try { trace=selectedWeek==null?trazaPresupuesto(state):trazaPresupuestoSemana(state,selectedWeek); } catch {/* original metrics remain available */}
  if(!trace)return <p className="hint">Sin datos suficientes para confirmar un desglose de este período.</p>;
  const rows=trace.filas||[];
  return <div className="pf-inline-trace">
    <dl>{rows.slice(0,12).map(row=><div key={row.clave}><dt>{row.label}</dt><dd>{row.monto==null?"Sin confirmar":money(row.monto)}</dd></div>)}</dl>
    {rows.length>12?<p className="hint">Mostrando 12 de {rows.length}; el total tiene todas las partidas.</p>:null}
    {provisional||trace.provisional?.length?<p className="hint">Importes registrados por confirmar. {trace.provisional?.join(" · ")}</p>:null}
    {!rows.length?<p className="hint">No hay partidas registradas.</p>:null}
  </div>;
}
function BudgetIncomeDetail({lines,identityUncertain,actualIncierto}) {
  return <div className="pf-inline-trace">
    {lines.length?<dl>{lines.slice(0,12).map((line,i)=><div key={line.id||i}><dt>{budgetLineDisplay(line)}</dt><dd>{planPorConfirmar(line)||identityUncertain(line)||budgetNameUncertain(line)?"Plan por confirmar":money(line.monthlyAmount)} · {lineaRealPorConfirmar(line,actualIncierto)?"Recibido por confirmar":`Recibido ${money(line.spent)}`}</dd></div>)}</dl>:<p className="hint">No hay ingresos planeados en este período.</p>}
    {lines.length>12?<p className="hint">Mostrando 12 de {lines.length}; consulta el detalle de ingresos abajo.</p>:null}
  </div>;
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
  const incomeOutside = incomeOutsidePlanNote(actualIncome, selectedWeek == null ? state.budget?.ingreso?.spent : weekBucket.groups?.ingreso?.spent, selectedWeek);
  const plannedSpend = selectedWeek == null ? state.budgetTotal : weekBucket.amount;
  const actualSpend = selectedWeek == null ? state.budgetSpent : weekBucket.spent;
  const remaining = plannedSpend - actualSpend;
  const timingNote = useMemo(() => budgetTimingNote(budgetTiming(state, selectedWeek)), [state, selectedWeek]);
  const over = remaining < 0;
  const planGap = plannedIncome - plannedSpend;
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
  const usedShare = plannedSpend > 0 && !provisional ? actualSpend / plannedSpend : null;
  const planShort = planProvisional ? null : planShortNote(plannedIncome, plannedSpend);
  const incomeMeta = planProvisional ? `Recibido ${money(actualIncome)} · plan por confirmar` : planShort || `Recibido ${money(actualIncome)} · sobran ${money(planGap)} en el plan`;
  const unplanned = selectedWeek == null ? unplannedNote(state.budgetUnplanned) : null;
  const weeklySpend = weeklySpendNote(state, selectedWeek, actualSpend);
  const worst = provisional ? null : biggestOverrun(selectedWeek == null ? state.budget : weekBucket.groups);
  const worstWeek = worst?.week ?? selectedWeek;
  const worstHref = worst ? `#${path}${worstWeek == null ? "" : "/" + worstWeek}#budget-line-${worst.id}` : null;
  const GROUP_TITLES = Object.fromEntries(GROUPS.map(([id, title]) => [id, title]));
  const GROUP_SHORT = { fijo: "Fijos", variable: "Variables", ahorro: "Ahorro", deuda: "Deuda" };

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
              {weekStatus(meta, actualInciertoMes.some(txn=>inWeek(txn,num)) || uncertainPlan.some(line=>inWeek(line,num))) === "over" ? <span className="budget-week-over"> · pasada</span> : null}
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
        <ExpandableCard as="article" className="ops-cell" label="ingreso planeado" summary={<>
          <div className="ops-label">Ingreso planeado</div>
          <div className="ops-value">{money(plannedIncome)}</div>
          <div className={planShort ? "ops-meta warn-text" : "ops-meta"}>{incomeMeta}</div>
        </>} details={<BudgetIncomeDetail lines={selectedWeek==null?(state.budget?.ingreso?.lines||[]):(weekBucket.groups?.ingreso?.lines||[])} identityUncertain={identityUncertain} actualIncierto={actualIncierto}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="gasto planeado" summary={<>
          <div className="ops-label">Gasto planeado</div>
          <div className="ops-value">{money(plannedSpend)}</div>
          <div className="ops-meta">{selectedWeek == null ? timingNote ? "Gasto registrado" : "Gastado" : "En límites semanales"} {money(actualSpend)}{usedShare == null ? "" : ` · ${pct(usedShare, 0)} del plan`}</div>
          {timingNote ? <div className="ops-meta" data-budget-timing>{timingNote}</div> : null}
        </>} details={<BudgetTraceDetail state={state} selectedWeek={selectedWeek} provisional={provisional}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${over || provisional ? "ops-warn" : "ops-good"}`} label="margen del plan" summary={<>
          <div className="ops-label">{over ? "Exceso del plan" : "Margen del plan"}</div>
          <div className="ops-value">{active ? <CifraTraza traza={() => selectedWeek == null ? trazaPresupuesto(state) : trazaPresupuestoSemana(state, selectedWeek)} nombre={selectedWeek == null ? "tu presupuesto del mes" : `tu margen de la semana ${selectedWeek}`}>{money(Math.abs(remaining))}</CifraTraza> : money(Math.abs(remaining))}</div>
          <div className="ops-meta">{provisional ? avisoProvisional : plannedSpend === 0 ? "Sin gastos planeados todavía" : over ? "Gastaste más de lo planeado" : "Dentro del plan"}</div>
        </>} details={<BudgetTraceDetail state={state} selectedWeek={selectedWeek} provisional={provisional}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="vista del presupuesto" summary={<>
          <div className="ops-label">Vista</div>
          <div className="ops-value ops-value-sm">{selectedWeek == null ? "Mes" : `Semana ${selectedWeek}`}</div>
          <div className="ops-meta">{active?.label || "Sin mes"}</div>
        </>} details={<p className="hint">{active?<>Período actual: {selectedWeek==null?"mes completo":`semana ${selectedWeek}`} · {active.label}. <a href={`#${inFrame?"/plan":""}/mes/${active.id}${selectedWeek==null?"":`/semana/${selectedWeek}`}`}>Ver movimientos del período →</a></>:"No hay un mes activo."}</p>}/>
        <ExpandableCard as="article" className={`ops-cell ${worst ? "ops-warn" : ""}`} label="lo que más se pasó" summary={<>
          <div className="ops-label">Lo que más se pasó</div>
          <div className="ops-value ops-value-sm">{worst ? worst.name : provisional ? "Por confirmar" : "Nada"}</div>
          <div className="ops-meta">
            {worst
              ? <>{money(worst.over)} de exceso · <a href={worstHref} aria-label={`Abrir ${worst.name} en ${GROUP_TITLES[worst.group]}${worstWeek != null ? `, semana ${worstWeek}` : ""}`}>{GROUP_SHORT[worst.group]}{selectedWeek == null && worstWeek != null ? ` · Sem. ${worstWeek}` : ""}</a></>
              : provisional ? "Revisa los montos antes de confirmar el plan" : "Ninguna línea de gasto pasa su plan"}
          </div>
        </>} details={<p className="hint">{worst?<>{worst.name}: {money(worst.over)} sobre el plan. <a href={worstHref}>Revisar partida →</a></>:provisional?avisoProvisional:"Ninguna línea de gasto registrada supera su plan."}</p>}/>
      </section>

      <section className="traffic-board" aria-label="Estado del presupuesto">
        <span className={`traffic-chip ${over || provisional ? "traffic-warn" : "traffic-ok"}`}>
          {provisional ? "Plan provisional" : over ? "Sobre plan" : "Dentro del plan"}
        </span>
        <span className="traffic-chip">{selectedWeek == null ? "Mes completo" : `Semana ${selectedWeek}`}</span>
        <span className="traffic-chip">Ingreso recibido {money(actualIncome)}</span>
        {planShort ? <span className="traffic-chip traffic-warn">El plan no está cubierto por el ingreso</span> : null}
      </section>
      <ul className="budget-notes">{actualIncierto.length && active ? <li><a href={`#${inFrame ? "/plan" : ""}/mes/${active.id}${selectedWeek == null ? "" : `/semana/${selectedWeek}`}`}>Revisar movimientos por confirmar →</a></li> : null}{weeklySpend ? <li>{weeklySpend}</li> : null}{incomeOutside ? <li>{incomeOutside}</li> : null}{unplanned ? <li>{unplanned}</li> : null}<li>Este margen no es saldo bancario. <a href={inFrame ? "#/plan/cheque" : "#/cheque"}>Ver dinero disponible hasta el cobro</a></li></ul>

        </WorkspacePanel>
      {GROUPS.map(([group, title, note]) => {
        const bucket = weekBucket.groups?.[group] || { lines: [], amount: 0, spent: 0, difference: 0 };
        const actualLabel = group === "ingreso" ? "recibido" : "gastado";
        const groupProvisional = (bucket.lines || []).some(line => planPorConfirmar(line) || identityUncertain(line) || budgetNameUncertain(line) || lineaRealPorConfirmar(line, actualIncierto));
        return (
          <WorkspacePanel key={group} id={group} label={title} minSpan={6}>
            <h2 id={`budget-${group}`}>{title}</h2>
            {note ? <p className="hint">{note}</p> : null}
            <PresupuestoAvisos
              group={group}
              bucketLines={bucket.lines || []}
              allLines={state.budget?.[group]?.lines || []}
              selectedWeek={selectedWeek}
              proximosHref="#/proximos"
              weekHref={(num) => `#/presupuesto/${num}`}
            />
            <Lines
              group={group}
              lines={bucket.lines || []}
              week={selectedWeek}
              state={state}
              save={save}
              actualIncierto={actualIncierto}
            />
            <p className="hint muted">
              {(bucket.lines || []).length === 0 ? "Sin líneas todavía." : <>{cuenta((bucket.lines || []).length, "línea", "líneas")} · {money(bucket.amount)} planeado · {money(bucket.spent)} {actualLabel} · {groupProvisional ? "subtotal provisional" : group === "ingreso"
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

function Lines({ group, lines, week, state, save, actualIncierto = [] }) {
  const [name, setName] = useState("");
  const createLock=useSubmitLock();
  useDraftGuard(Boolean(name.trim()||createLock.busy));
  const names = group === "deuda"
    ? state.debts.rows.map((debt) => debt.name)
    : state.categories.filter((category) => category.group === group).map((category) => category.name);
  const amountLabel = week == null ? "Monto" : `Semana ${week}`;
  const actualHeader = group === "ingreso" ? "Recibido" : "Gastado";
  const realIncierto = line => lineaRealPorConfirmar(line, actualIncierto);
  const identityUncertain=budgetLineEvidence(state);
  const lineaIncierta = line => planPorConfirmar(line) || identityUncertain(line) || budgetNameUncertain(line) || realIncierto(line);
  const colSpan = group === "fijo" ? 8 : 7;
  const totals = linesTotals(lines);
  const subtotalProvisional = Boolean(totals.provisional || lines.some(lineaIncierta));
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
            {lines.map((line,index) => {
              const identity=identityUncertain(line);
              return (
              <tr key={identity?`ambiguous-${index}`:line.id} id={identity?undefined:`budget-line-${line.id}`} data-budget-identity-uncertain={identity?"":undefined}>
                <td className="budget-name" data-label="Categoría">
                  {identity ? <span>{budgetLineDisplay(line)}</span> : <Edit
                    label="Categoría"
                    list={`budget-options-${group}`}
                    value={budgetNameUncertain(line) ? "" : line.name}
                    placeholder={budgetNameUncertain(line) ? "Nombre por confirmar" : ""}
                    onSave={renameBudgetLine({ state, save, line, group, week })}
                  />}
                </td>
                <td data-label="Plan">{identity?<span>{money(line.monthlyAmount)}</span>:<Edit kind="number" label={amountLabel} value={line.monthlyAmount} onSave={(value) => save(() => api.patchBudget(line.id, { monthlyAmount: value }))} />}</td>
                {group === "fijo" ? <td className="budget-due" data-label="Día de pago">{identity?<span>{line.dueDay??"—"}</span>:<><Edit kind="number" label="Día de pago" value={line.dueDay} onSave={(value) => save(() => api.patchBudget(line.id, { dueDay: value }))} />{!budgetNameUncertain(line) ? <PlanButton item={line} source="fijo" today={state.today} save={save} /> : null}</>}</td> : null}
                <td className="num" data-label={actualHeader}>{money(line.spent)}</td>
                <td className="num" data-label="Diferencia">{lineaIncierta(line) || line.difference == null ? "—" : money(line.difference)}</td>
                <td className="num" data-label="% del plan">{lineaIncierta(line) || line.used == null ? "—" : pct(line.used, 0)}</td>
                <td data-label="Estado" className={lineaIncierta(line) ? "muted" : statusIsWarn(line.status) ? "warn-text" : statusIsOk(line.status) ? "ok-text" : ""}>
                  {identity ? "Identidad por confirmar" : budgetNameUncertain(line) ? "Categoría por identificar" : planPorConfirmar(line) ? "Monto por confirmar" : realIncierto(line) ? "Movimiento por confirmar" : statusText(line.status)}
                </td>
                <td className="budget-remove">
                  <button
                    className="danger"
                    type="button"
                    disabled={identity}
                    aria-label={`Quitar ${line.name || "línea sin nombre"}`}
                    onClick={({ currentTarget }) => {
                      const plan = Number(line.monthlyAmount) || 0;
                      const detail = plan ? ` (plan ${money(plan)})` : "";
                      if (!window.confirm(`¿Quitar «${line.name || "línea sin nombre"}»${detail} del presupuesto? Los movimientos que ya anotaste no se borran.`)) return;
                      const restore = focoPresupuestoAlQuitar(currentTarget);
                      save(() => api.deleteBudget(line.id)).then(restore, () => {});
                    }}
                  >
                    Quitar
                  </button>
                </td>
              </tr>
            );})}
          </tbody>
          {lines.length > 1 ? (
            <tfoot>
              <tr className="table-total">
                <th scope="row">Total</th>
                <td className="num" data-label="Plan">{money(totals.plan)}</td>
                {group === "fijo" ? <td /> : null}
                <td className="num" data-label={actualHeader}>{money(totals.spent)}</td>
                <td className="num" data-label="Diferencia">{money(totals.difference)}</td>
                <td className="num" data-label="% del plan">{totals.used == null || subtotalProvisional ? "—" : pct(totals.used, 0)}</td>
                <td colSpan={2}>{subtotalProvisional ? "Provisional" : ""}</td>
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
        } else if (!confirmOtherGroup(allBudgetLines(state), { name: next, group })) return;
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

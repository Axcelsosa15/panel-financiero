import { CardDetailRows, moneyRecorded } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {WorkflowBar,PatrimonialPlanningLinks} from "../master/Master.jsx";
import SinglePart from "../SinglePart";
import { PlanButton } from "../PaymentPlan";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useMemo, useState } from "react";
import { api } from "../api";
import { fecha, money, statusIsOk, statusText, cuenta } from "../format";
import { Edit } from "../ui";
import { PAID, filterCounts, filterRows, nextPayment, whenLabel } from "../proximosStats";
import { recurringViewRows } from "../recurringViews.js";
import "./proximos.css";
import ObligacionesIncompletas from "../ObligacionesIncompletas.jsx";
import { obligacionesIncompletas } from "../obligacionesIncompletas.js";

function UpcomingCardDetail({rows,provisional}){return <CardDetailRows rows={rows.map(row=>[<>{row.name} · {fecha(row.date)}</>,row.amount==null?"Importe por confirmar":moneyRecorded(row.remaining)])} note={provisional?"Hay datos pendientes; consulta las obligaciones incompletas.":"Vencimientos pendientes del registro; aún no son gastos pagados."}/>;}

export default function Proximos({ state, save, onPayment, inFrame = false }) {
  const upcoming = state.upcoming;
  const incomplete = obligacionesIncompletas(state);
  const provisional = incomplete.length > 0;
  const paid = upcoming.rows.filter((row) => row.status === PAID).length;
  const pending = upcoming.rows.length - paid;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("date");
  const sources = [
    ...state.debts.rows.map((item) => ({ item, source: "deuda" })),
    ...state.budget.fijo.lines
      .filter((l) => !state.debts.rows.some((d) => d.name === l.name))
      .map((item) => ({ item, source: "fijo" })),
  ];
  const [key, setKey] = useState("");
  const selected = sources.find((x) => x.source + x.item.id === key);
  const rows = filterRows(upcoming.rows, query, filter);
  const counts = filterCounts(upcoming.rows);
  const recurring=useMemo(()=>recurringViewRows(state),[state]);
  const recurringRows=filterRows(recurring,query,filter);
  const visibleRows=[...rows,...recurringRows];

  const lateCount = counts.late;
  const next = nextPayment(upcoming.rows);
  const filtersOn = query.trim() !== "" || filter !== "all";
  const windowDays = state.settings.windowDays || 30;
  if (sort === "amount") visibleRows.sort((a,b)=>(b.source==="recurring"?b.amount:b.remaining)-(a.source==="recurring"?a.amount:a.remaining));
  else if (sort === "name") visibleRows.sort((a,b)=>a.name.localeCompare(b.name,"es"));
  else visibleRows.sort((a,b)=>a.date.localeCompare(b.date));

  return (
    <main className="tower proximos-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de caja</p>
          <h1>Próximos</h1>
        </div>
        <p className="sub tower-brief">
          Deudas y gastos fijos por pagar · hoy {fecha(state.today)}
        </p>
      </header>
      <WorkflowBar />
      <PatrimonialPlanningLinks />
      <ObligacionesIncompletas state={state} rows={incomplete} inFrame={inFrame} />

      <div className="month-row herramientas-controls">
        <label className="herramientas-field">
          <span className="muted">Mostrar los próximos (días)</span>
          <Edit
            kind="number"
            label="Ventana en días"
            value={state.settings.windowDays}
            onSave={(value) =>
              save(() =>
                api.patchSettings({
                  windowDays: value == null ? 30 : Math.round(Number(value)),
                }),
              )
            }
          />
        </label>
      </div>

      <PanelWorkspace page="proximos" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Ventanas de pago" minSpan={4}>
          <section
            className="ops-strip ops-strip-compact"
            aria-label="Ventanas de pago"
          >
            <ExpandableCard as="article" className="ops-cell" label="pagos hasta 7 días" summary={<>
              <div className="ops-label">Hasta 7 días</div>
              <div className="ops-value">
                {money(upcoming.sum7, { dashZero: true })}
              </div>
              <div className="ops-meta">{upcoming.count7 ? cuenta(upcoming.count7, "pago", "pagos") + (provisional ? " · datos pendientes" : "") : provisional ? "Sin vencimientos registrados · datos pendientes" : "Nada que pagar esta semana"}</div>
            </>} details={<UpcomingCardDetail rows={(upcoming.horizonRows||upcoming.rows).filter(row=>row.days<=7&&row.status!==PAID)} provisional={provisional}/>}/>
            <ExpandableCard as="article" className="ops-cell" label="pagos hasta 15 días" summary={<>
              <div className="ops-label">Hasta 15 días</div>
              <div className="ops-value">
                {money(upcoming.sum15, { dashZero: true })}
              </div>
              <div className="ops-meta">{upcoming.count15 ? cuenta(upcoming.count15, "pago", "pagos") + (provisional ? " · datos pendientes" : "") : provisional ? "Sin vencimientos registrados · datos pendientes" : "Nada que pagar"}</div>
            </>} details={<UpcomingCardDetail rows={(upcoming.horizonRows||upcoming.rows).filter(row=>row.days<=15&&row.status!==PAID)} provisional={provisional}/>}/>
            <ExpandableCard as="article" className="ops-cell" label="próximos vencimientos" summary={<>
              <div className="ops-label">Próximos {state.settings.windowDays || 30} días</div>
              <div className="ops-value">{provisional && upcoming.sumAll === 0 ? "—" : money(upcoming.sumAll)}</div>
              <div className="ops-meta">
                {cuenta(upcoming.rows.length, "vencimiento", "vencimientos")}{provisional ? " · subtotal provisional" : ""}
              </div>
            </>} details={<UpcomingCardDetail rows={upcoming.rows.filter(row=>row.status!==PAID)} provisional={provisional}/>}/>
            <ExpandableCard as="article" className={`ops-cell ${next && (next.days < 0 || next.contractualLate) ? "ops-warn" : ""}`} label="siguiente pago" summary={<>
              <div className="ops-label">Siguiente pago</div>
              <div className="ops-value ops-value-sm">{next ? next.name : provisional ? "Por completar" : "Nada pendiente"}</div>
              <div className="ops-meta">
                {next ? `${money(next.remaining)} · ${whenLabel(next.days).toLowerCase() || "fecha por confirmar"} (${fecha(next.date)})${next.contractualLate && !(next.days < 0) ? " · vencido contractual" : ""}` : provisional ? "Completa los datos para conocer el próximo pago" : `Nada por pagar en ${windowDays} días`}
              </div>
            </>} details={<UpcomingCardDetail rows={next?[next]:[]} provisional={provisional}/>}/>
            <ExpandableCard as="article" className={`ops-cell ${pending || provisional ? "ops-caution" : "ops-good"}`} label="pendientes" summary={<>
              <div className="ops-label">Pendientes</div>
              <div className="ops-value">{pending}</div>
              <div className={lateCount ? "ops-meta warn-text" : "ops-meta"}>{lateCount ? `${cuenta(lateCount, "vencido", "vencidos")} · ` : ""}{cuenta(paid, "pagado", "pagados")}{provisional ? " · datos pendientes" : ""}</div>
            </>} details={<UpcomingCardDetail rows={upcoming.rows.filter(row=>row.status!==PAID)} provisional={provisional}/>}/>
          </section>

          <p className="hint">
            Los totales incluyen lo que venció este mes y no has pagado, y
            ya restan los abonos que anotaste.
          </p>
        </WorkspacePanel>
        <WorkspacePanel id="calendar" label="Calendario" minSpan={6}>
          <h2>Calendario</h2>
          <div className="pf-tools">
            <input
              type="search"
              className="edit"
              placeholder="Buscar concepto"
              aria-label="Buscar concepto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="edit"
              aria-label="Filtrar pagos"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">Todos ({counts.all+recurring.length})</option>
              <option value="pending">Pendientes ({counts.pending+recurring.length})</option>
              <option value="late">Vencidos sin pagar ({counts.late})</option>
              <option value="paid">Pagados ({counts.paid})</option>
              <option value="deuda">Deudas ({counts.deuda})</option>
              <option value="fijo">Gastos fijos ({counts.fijo})</option>
              {recurring.length>0||filter==="recurring"?<option value="recurring">Por confirmar ({recurring.length})</option>:null}
            </select>
            <select
              className="edit"
              aria-label="Ordenar pagos"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="date">Fecha</option>
              <option value="amount">Mayor saldo</option>
              <option value="name">Concepto A–Z</option>
            </select>
            <strong role="status">
              {cuenta(visibleRows.length, "visible", "visibles")}{filter!=="recurring"?<> · {" "}
              {provisional && !rows.some(row => row.remaining != null && row.remaining > 0) ? "—" : money(rows.reduce((sum, r) => sum + (r.remaining || 0), 0))} {provisional ? "por pagar (importe registrado)" : "por pagar"}</>:null}
              {recurringRows.length>0?" · "+recurringRows.length+" por confirmar":null}
            </strong>
            {filtersOn ? (
              <button type="button" className="ghost" onClick={() => { setQuery(""); setFilter("all"); }}>
                Quitar filtros
              </button>
            ) : null}
          </div>
          <div className="table-wrap table-cards">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th>Programado</th>
                  <th>Saldo</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {!visibleRows.length && (
                  <tr>
                    <td colSpan={6}>
                      {upcoming.rows.length||recurring.length
                        ? "Ningún pago coincide con la búsqueda o el filtro."
                        : provisional ? "Sin vencimientos visibles con los datos registrados. Revisa Por completar." : `No tienes pagos en los próximos ${windowDays} días. Para ver más adelante, sube el número de días arriba.`}
                    </td>
                  </tr>
                )}
                {visibleRows.map((row) => {
                  if(row.source==="recurring")return <tr key={row.key} data-recurring-readonly="true">
                    <td>{fecha(row.date)}<small className="pf-note">{whenLabel(row.days)}</small></td>
                    <td className="name">{row.name}<small className="pf-note">Recurrente{row.note?" · "+row.note:""}</small></td>
                    <td><strong>{money(row.amount)}</strong></td>
                    <td aria-label="Sin saldo exigible"></td>
                    <td className="caution-text">{row.status}</td>
                    <td aria-label="Solo lectura"></td>
                  </tr>;
                  const firstPending = upcoming.rows.find(
                    (r) =>
                      r.id === row.id &&
                      r.source === row.source &&
                      r.cycleKey === row.cycleKey &&
                      r.remaining > 0,
                  );
                  const entry = sources.find(
                    (x) => x.source === row.source && x.item.id === row.id,
                  );
                  return (
                    <tr key={row.key}>
                      <td data-label="Fecha">
                        {fecha(row.date)}
                        <small className={row.days < 0 && row.status !== PAID ? "pf-note warn-text" : "pf-note"}>
                          {whenLabel(row.days) || "Fecha por confirmar"}
                        </small>
                        {row.contractualDate && row.contractualDate!==row.date && <small className="pf-note">Contractual {fecha(row.contractualDate)}{row.contractualLate?" · vencido":""}</small>}
                        {row.planIssue ? <small className="pf-note warn-text">Plan no cuadra · {row.amount==null?"importe por confirmar":"importe contractual"}</small> : row.adjustmentFallback ? <small className="pf-note warn-text">Ajuste por revisar · serie contractual</small> : null}
                      </td>
                      <td data-label="Concepto" className="name">
                        {row.name}
                        <small className="pf-note">
                          {row.type}
                          {row.count > 1 &&
                            " · " + (row.index + 1) + "/" + row.count}
                        </small>
                        {row.note && (
                          <small className="pf-note">{row.note}</small>
                        )}
                      </td>
                      <td data-label="Programado">{money(row.amount)}</td>
                      <td data-label="Saldo">
                        <strong>{money(row.remaining)}</strong>
                      </td>
                      <td
                        data-label="Estado"
                        className={
                          statusIsOk(row.status) ? "ok-text" : "caution-text"
                        }
                      >
                        {statusText(row.status)}
                      </td>
                      <td data-label="Acciones">
                        <div className="pf-tools">
                          {firstPending === row && (
                            <button type="button" onClick={() => onPayment(row)} aria-label={`Registrar pago de ${row.name}`}>
                              Registrar
                            </button>
                          )}
                          <SinglePart key={row.key+":"+row.date+":"+row.paid+":"+row.remaining} row={row} item={entry?.item} save={save} history={state.settings?.installmentHistory}/>
                          <PlanButton
                            {...entry}
                            today={state.today}
                            save={save}
                          >
                            Editar serie
                          </PlanButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </WorkspacePanel>
        <WorkspacePanel id="create" label="Programar pagos" minSpan={6}>
          <h2>Programar pagos</h2>
          <div className="pf-tools">
            <PlanButton today={state.today} save={save}>
              + Gasto fijo
            </PlanButton>
            <select
              className="edit"
              aria-label="Concepto existente"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            >
              <option value="">Elegir deuda o gasto</option>
              {sources.map(({ item, source }) => (
                <option key={source + item.id} value={source + item.id}>
                  {item.name} · {source === "deuda" ? "deuda" : "gasto fijo"}
                  {item.week ? ` · semana ${item.week}` : ""}
                  {item.plan ? ` · ${cuenta(item.plan.parts.length, "cuota", "cuotas")}` : ""}
                </option>
              ))}
            </select>
            {selected && (
              <PlanButton {...selected} today={state.today} save={save} />
            )}
            <a className="proximos-link" href="#/deudas">Pasivos</a>
            <a className="proximos-link" href="#/presupuesto">Presupuesto</a>
          </div>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}


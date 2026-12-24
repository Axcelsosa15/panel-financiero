import { useState } from "react";
import PaycheckPeek, { PaycheckDetails, usePaycheckPeek } from "./PaycheckPeek.jsx";
import NavIcon from "../NavIcon";
import BotonAccion from "../BotonAccion.jsx";
import { api, isClientStore } from "../api";
import { backupReminder, readLastDownload } from "../backupHistory";
import { isBlankHousehold } from "../clientStore";
import { downloadHouseholdJson } from "../downloadBackup";
import GastoRapido from "./GastoRapido";
import TxnEditList from "./TxnEdit";
import { hrefOf } from "./routes.js";
import Senales from "./Senales";
import { senalesHoy } from "./senales.js";
import { CORTE_HORA, cierreDefault, cierreOpciones } from "./cierreDia.js";
import "./cierre.css";
import { useDraftGuard } from "../draftGuard.js";
import TopesWidget from "./TopesWidget";
import { topesDe, topesHoy } from "./topes.js";
import {
  colorCategoria,
  contextoMes,
  movimientosPeriodo,
  destinoProximo,
  estadoRitmoHoy,
  ordenarAtencion,
  partirMovimientosHoy,
  partirTopes,
  presupuestoRitmo,
  resumenMovimientosHoy,
  senalesSinEco,
  textoContextoMes,
  textoEstadoHoy,
  urgenciaProximo,
  textoTopesVacios,
} from "./hoyResumen.js";
import {
  HOY_WIDGETS,
  isWidgetShown,
  loadHoyWidgets,
  resetHoyWidgets,
  saveHoyWidgets,
  toggleHoyWidget,
} from "./hoyWidgets.js";
import {
  activeLedger,
  categoryBars,
  longDate,
  monthName,
  money,
  pendingTxns,
  shortDate,
  simpleSummary,
  todayTxns,
  upcomingBills,
  weekdayLetter,
} from "./simpleModel.js";

const MOODS = [
  { id: "planeado", label: "Planeados", hint: "Gasté en lo que tenía pensado" },
  { id: "impulsivo", label: "Impulsivos", hint: "Compré cosas que no planeé" },
  { id: "ambos", label: "Un poco de ambos", hint: "" },
];

const MOOD_LABEL = { planeado: "Planeado", impulsivo: "Impulsivo", ambos: "Ambos" };

export default function Hoy({ tab, state, save, onQuickAdd, layoutV3 = false }) {
  if (tab === "anotar") {
    return (
      <section className="s-card s-narrow">
        <GastoRapido state={state} save={save} autoFocus />
      </section>
    );
  }
  if (tab === "cierre") return <Cierre state={state} save={save} />;
  return <Resumen state={state} save={save} onQuickAdd={onQuickAdd} layoutV3={layoutV3} />;
}

function Resumen({ state, save, onQuickAdd, layoutV3 }) {
  const summary = simpleSummary(state);
  const moves = todayTxns(state);
  const pending = pendingTxns(state);
  const nextItem = nextThing(state);
  const closed = Boolean(state.journal?.today);
  const worst = summary.over ? mostOver(state) : null;
  const [creating, setCreating] = useState(false);
  const [movimientosAbiertos, setMovimientosAbiertos] = useState(false);
  const [periodoMov, setPeriodoMov] = useState("hoy");
  const [widgets, setWidgets] = useState(() => loadHoyWidgets());
  const shown = (id) => isWidgetShown(widgets, id);
  const paycheck = usePaycheckPeek(state, layoutV3 && shown("cheque"));
  const [showBalance, setShowBalance] = useState(true);
  const topes = topesHoy(state);
  // Los topes con datos van en su tarjeta de siempre; los vacíos se juntan en
  // una sola invitación al final, para que tres estados vacíos no empujen
  // «Movimientos de hoy» fuera de la primera pantalla.
  const periodos = ["dia", "semana", "mes"].filter((periodo) => shown(`tope-${periodo}`));
  const topesPartidos = partirTopes(periodos, new Set(periodos.filter((periodo) => topesDe(topes, periodo).length)));
  const hoyTotal = resumenMovimientosHoy(moves);
  const activePeriod = layoutV3 ? periodoMov : "hoy";
  const displayedMoves = activePeriod === "hoy" ? moves : movimientosPeriodo(state, activePeriod);
  const displayedTotal = resumenMovimientosHoy(displayedMoves);
  const movimientos = partirMovimientosHoy(displayedMoves, movimientosAbiertos);
  const movesLabel = activePeriod === "hoy" ? "Movimientos de hoy" : activePeriod === "semana" ? "Movimientos de los últimos 7 días" : "Movimientos del mes";
  const contextoMesHoy = contextoMes(summary, state.today, state.activeMonth);
  const contexto = textoContextoMes(contextoMesHoy);
  // Presupuesto por día y por semana: el ritmo para llegar a fin de mes con
  // lo que queda. Va en el héroe, en la primera pantalla; los topes por
  // categoría de abajo son otra cosa y se quedan como están.
  const ritmo = presupuestoRitmo(summary, contextoMesHoy.dias);
  const destino = destinoProximo(nextItem);
  // Sin eco: con el héroe a la vista, «Ritmo del presupuesto» repetía su
  // cifra en «Necesita atención» y empujaba Movimientos fuera de la primera
  // pantalla. Las alertas con acción propia se quedan.
  const heroVisible = shown("mes") && summary.hasMonth && summary.budget > 0;
  const senales = ordenarAtencion(senalesSinEco(senalesHoy(state), heroVisible));
  // Estado del ritmo de hoy: el héroe y Movimientos reaccionan a cuánto
  // llevas hoy contra tu presupuesto del día, con color y texto.
  const estadoHoy = estadoRitmoHoy(ritmo, hoyTotal.salio);
  const urgencia = nextItem ? urgenciaProximo(nextItem.days) : null;
  const toggleWidget = (id) => setWidgets((current) => saveHoyWidgets(toggleHoyWidget(current, id)));
  const resetWidgets = () => setWidgets(() => saveHoyWidgets(resetHoyWidgets()));
  const [year, month] = String(state.today).split("-").map(Number);
  const createMonth = async () => {
    if (creating) return;
    setCreating(true);
    try {
      await save(() => api.createMonth({ year, month, kind: "plan" }));
    } catch {
      // save() enseña el error.
    } finally {
      setCreating(false);
    }
  };

  // Both visual versions render the same existing editable cards.
  const monthlyCard = (<>
{!shown("mes") ? null : summary.hasMonth && summary.budget <= 0 ? (
        <section className="s-card" aria-labelledby="s-left-title">
          <p className="s-eyebrow" id="s-left-title">Te queda este mes</p>
          <p>
            Todavía no tienes límites de presupuesto, así que no puedo decirte cuánto te queda.
            {summary.spent > 0 ? ` Llevas ${money(summary.spent)} gastado en ${summary.monthLabel}.` : ""}
          </p>
          <a className="s-link" href={hrefOf("/plan/presupuesto")}>Poner mis límites →</a>
        </section>
      ) : summary.hasMonth ? (
        <section className={`s-hero s-hoy-hero${summary.over ? " is-over" : ""}${estadoHoy ? ` is-ritmo-${estadoHoy.nivel}` : ""}`} aria-labelledby="s-left-title">
          <p className="s-eyebrow" id="s-left-title">Te queda este mes</p>
          <p className="s-hero-number">
            {money(summary.left)} <span>de {money(summary.budget)}</span>
          </p>
          <div className="s-bar" role="img" aria-label={`Usaste ${summary.usedPct}% del presupuesto`}>
            <span style={{ "--llena": `${summary.usedPct}%` }} />
          </div>
          {contexto ? <p className="s-hero-meta">{contexto}</p> : null}
          {estadoHoy ? (
            <p className={`s-hero-estado is-${estadoHoy.nivel}`}>
              <span className="s-estado-dot" aria-hidden="true" />
              <span>{textoEstadoHoy(estadoHoy, ritmo, money)}</span>
            </p>
          ) : null}
          {ritmo ? (
            <div className="s-hero-ritmo">
              <p className="s-hero-ritmo-cifra">
                <span>Presupuesto por día</span>
                <strong>{money(ritmo.porDia)}</strong>
              </p>
              <p className="s-hero-ritmo-cifra">
                <span>Presupuesto por semana</span>
                <strong>{money(ritmo.porSemana)}</strong>
              </p>
              <p className="s-hero-ritmo-nota">
                {ritmo.exceso > 0
                  ? "Ya te pasaste del mes: tu ritmo es $0."
                  : "Ritmo para llegar a fin de mes."}
              </p>
            </div>
          ) : null}
          <p className="s-hero-foot">
            {summary.over
              ? `Te pasaste por ${money(-summary.left)}.${worst ? ` Donde más: ${worst.name}, ${money(worst.spent - worst.limit)} por encima.` : ""}`
              : `Llevas ${money(summary.spent)} gastado en ${summary.monthLabel}.`}
            {" "}<a className="s-hero-foot-link" href={hrefOf("/plan/presupuesto")}>Ver presupuesto →</a>
          </p>
        </section>
      ) : (
        <section className="s-card">
          <p className="s-eyebrow">Este mes</p>
          <p>Todavía no creas {monthName(month)} {year} en tu plan, así que no puedo calcular lo que te queda.</p>
          <div className="s-actions-inline">
            <BotonAccion className="s-primary" ocupado={creating} textoOcupado="Creando…" onClick={createMonth}>{`Crear ${monthName(month)}`}</BotonAccion>
            <a className="s-link" href={hrefOf("/plan/mes")}>Ver mis meses →</a>
          </div>
        </section>
      )}
  </>);
  const movementCard = (<>
{shown("movimientos") ? (
      <section className="s-card s-widget s-widget-movimientos" aria-labelledby="s-today-title">
        <header className="s-card-head s-hoy-moves-head">
          <h2 id="s-today-title">{movesLabel}</h2>
          <div className="s-hoy-moves-actions">
            {pending.length ? (
              <a className="s-badge is-warn" href={hrefOf("/plan/pendientes")}>
                {pending.length} sin categoría
              </a>
            ) : null}
            {displayedMoves.length ? (
              <a className="s-ghost s-hoy-anotar" href={hrefOf("/hoy/anotar")}>+ Anotar</a>
            ) : null}
          </div>
        </header>
        {layoutV3 ? <>
<div className="s-seg s-v3-periods" role="group" aria-label="Período de movimientos">{[["hoy","Hoy"],["semana","Semana"],["mes","Mes"]].map(([id,label])=><button type="button" key={id} aria-pressed={periodoMov===id} className={periodoMov===id?"is-on":""} onClick={()=>{setPeriodoMov(id);setMovimientosAbiertos(false);}}>{label}</button>)}</div>
        <dl className="s-v3-move-kpis" aria-label={`Totales: ${movesLabel}`}>
          <div><dt>Entradas</dt><dd className="s-amount-in">{money(displayedTotal.entro)}</dd></div>
          <div><dt>Salidas</dt><dd>{money(displayedTotal.salio)}</dd></div>
          <div><dt>Neto</dt><dd>{money(displayedTotal.entro - displayedTotal.salio)}</dd></div>
        </dl>
        </> : null}
        {displayedMoves.length ? (
          <p className="s-muted s-hoy-moves-total">
            {displayedTotal.count} {displayedTotal.count === 1 ? "movimiento" : "movimientos"}
            {displayedTotal.salio > 0 ? ` · salieron ${money(displayedTotal.salio)}` : ""}
            {displayedTotal.entro > 0 ? ` · entró ${money(displayedTotal.entro)}` : ""}
          </p>
        ) : null}
        {activePeriod === "hoy" && estadoHoy && ritmo.porDia > 0 ? (
          <div className={`s-bar is-thin s-hoy-progreso is-${estadoHoy.nivel}`} role="img" aria-label={`Hoy llevas ${estadoHoy.pct}% de tu presupuesto del día`}>
            <span style={{ "--llena": `${Math.min(100, estadoHoy.pct)}%` }} />
          </div>
        ) : null}
        {displayedMoves.length ? (
          <>
            <TxnEditList state={state} save={save} rows={movimientos.visibles} month={activeLedger(state)?.month} label={movesLabel} showDate={activePeriod !== "hoy"} colorCategoria={colorCategoria} />
            {movimientos.ocultos || movimientosAbiertos ? (
              <button
                type="button"
                className="s-hoy-moves-toggle"
                aria-expanded={movimientosAbiertos}
                onClick={() => setMovimientosAbiertos((value) => !value)}
              >
                {movimientosAbiertos
                  ? "Ver menos"
                  : `Ver ${movimientos.ocultos} más${movimientos.salioOcultos > 0 ? ` · salieron ${money(movimientos.salioOcultos)}` : ""}${movimientos.entroOcultos > 0 ? ` · entró ${money(movimientos.entroOcultos)}` : ""}`}
                <span aria-hidden="true">{movimientosAbiertos ? " ▴" : " ▾"}</span>
              </button>
            ) : null}
          </>
        ) : (
          <div className="s-hoy-vacio">
            <p>{activePeriod==="hoy"?"Aún no anotas nada hoy.":"No hay movimientos registrados en este período."}</p>
            <p className="s-muted">{layoutV3 ? "Anota un movimiento y aquí verás el total del período." : "Anota el primer gasto y aquí verás el total del día."}</p>
            <a className="s-primary s-hoy-cta" href={hrefOf("/hoy/anotar")}>Anotar un gasto</a>
          </div>
        )}
        <p className="s-actions-inline">
          <a className="s-link" href={hrefOf("/plan/movimientos")}>Todos tus movimientos →</a>
        </p>
      </section>
      ) : null}
  </>);
  const duoCards = (<>
{shown("proximo") || shown("cierre") ? (
      <div className={`s-grid-2 s-hoy-duo${shown("proximo") && shown("cierre") ? "" : " is-solo"}`}>
        {shown("proximo") ? (
        <section className="s-card s-soft s-widget s-widget-proximo" aria-labelledby="s-next-title">
          <p className="s-eyebrow" id="s-next-title">Lo próximo</p>
          {nextItem ? (
            <>
              <p className="s-big">{nextItem.name}</p>
              <p className="s-muted">
                {money(nextItem.amount)} · {whenText(nextItem.days, nextItem.date)} · {destino.tipo}
              </p>
              {urgencia ? <p className={`s-urgencia is-${urgencia.nivel}`}>{urgencia.etiqueta}</p> : null}
            </>
          ) : (
            <p className="s-muted">Nada en los próximos 7 días.</p>
          )}
          {nextItem ? (
            <a className="s-link" href={hrefOf(destino.href)}>{destino.label}</a>
          ) : (
            <a className="s-link" href={hrefOf("/metas")}>Ver lo que viene →</a>
          )}
        </section>
        ) : null}
        {shown("cierre") ? (
        <section className="s-card s-soft s-widget s-widget-cierre" aria-labelledby="s-close-title">
          <p className="s-eyebrow" id="s-close-title">Cierre del día</p>
          <WeekStrip week={state.journal?.week || []} />
          <p className="s-muted">
            {closed ? `Hoy: ${MOOD_LABEL[state.journal.today.mood] || "con nota"}.` : "1 minuto, opcional."}
            {state.journal?.streak > 1 ? ` Llevas ${state.journal.streak} días seguidos.` : ""}
          </p>
          <a className="s-link" href={hrefOf("/hoy/cierre")}>{closed ? "Ver cierre →" : "Hacer el cierre →"}</a>
        </section>
        ) : null}
      </div>
      ) : null}
  </>);
  const topesCards = (<>
{topesPartidos.conDatos.map((periodo) => (
        <TopesWidget key={periodo} periodo={periodo} rows={topes} today={state.today} />
      ))}

      {topesPartidos.vacios.length ? (
        <section className="s-card s-soft s-topes-vacios" aria-labelledby="s-topes-vacios-title">
          <h2 id="s-topes-vacios-title">Topes por categoría</h2>
          <p className="s-muted">
            {textoTopesVacios(topesPartidos.vacios)} Aquí verías cuánto te queda por categoría.
          </p>
          <a className="s-link" href={hrefOf("/plan/presupuesto")}>Poner topes →</a>
        </section>
      ) : null}
  </>);

  return (
    <div className="s-stack s-hoy-resumen">
      {/* Orden de un vistazo: lo que pide atención, cuánto queda, lo de hoy,
          lo que viene y el detalle por categoría. Editar widgets, al final:
          es una preferencia, no un dato. */}
      <RecordatorioRespaldo state={state} />
      {shown("atencion") ? (
        <Senales title="Necesita atención" signals={senales} here="#/hoy" solo="alertas" />
      ) : null}

      {layoutV3 ? (
        <>
          <div className={`s-v3-dashboard${paycheck?.plan && !paycheck.plan.error ? "" : " is-unconfigured"}`}>
            <div className="s-v3-home-main">
              {paycheck ? <PaycheckPeek data={paycheck} showBalance={showBalance} onToggleBalance={()=>setShowBalance(value=>!value)} /> : null}
              <nav className="s-v3-quick-actions" aria-label="Acciones rápidas de Hoy">
                <button type="button" className="s-v3-quick-primary" onClick={()=>onQuickAdd("variable")}><span aria-hidden="true">+</span><strong>Anotar gasto</strong></button>
                <button type="button" onClick={()=>onQuickAdd("ingreso")}><span aria-hidden="true"><NavIcon href="/cheque" fallback="" /></span><strong>Registrar ingreso</strong></button>
                <a href={hrefOf("/plan/pasivos")}><span aria-hidden="true"><NavIcon href="/deudas" fallback="" /></span><strong>Ver deudas</strong></a>
              </nav>
              {movementCard}
            </div>
            <div className="s-v3-home-side">
              {paycheck ? <PaycheckDetails data={paycheck} showBalance={showBalance} /> : null}
            </div>
          </div>
          <div className="s-v3-extra-grid">
            {monthlyCard}
            {duoCards}
            {topesCards}
          </div>
        </>
      ) : (
        <>
          {monthlyCard}
          {movementCard}
          {duoCards}
          {topesCards}
        </>
      )}

      {shown("otras") ? (
        <Senales title="De otras pestañas" signals={senales} here="#/hoy" solo="enOrden" />
      ) : null}

      <WidgetsEditor prefs={widgets} onToggle={toggleWidget} onReset={resetWidgets} layoutV3={layoutV3} />
    </div>
  );
}

function householdHasData(state) {
  if (isClientStore && typeof api.exportModel === "function") {
    try {
      return !isBlankHousehold(api.exportModel());
    } catch {
      return false;
    }
  }
  const moves = (state.ledger || []).reduce((count, month) => count + (month.transactions || []).length, 0);
  return moves > 0 || (state.debts?.rows || []).length > 0;
}

/** Aviso suave en Hoy si hace más de 7 días que no se descarga un JSON. */
function RecordatorioRespaldo({ state }) {
  const [stamp, setStamp] = useState(() => readLastDownload());
  const reminder = backupReminder({ lastDownload: stamp, now: new Date(), hasData: householdHasData(state) });
  if (!reminder?.due) return null;
  const text = reminder.never
    ? "Todavía no descargas un respaldo. Si borras los datos de este sitio, se pierde lo que no esté en la nube."
    : `Hace ${reminder.days} ${reminder.days === 1 ? "día" : "días"} que no descargas un respaldo.`;
  return (
    <section className="s-note" role="status" aria-label="Recordatorio de respaldo">
      <p>{text}</p>
      <div className="s-actions-inline">
        <button
          type="button"
          className="s-ghost"
          onClick={() => {
            downloadHouseholdJson()
              .then(() => setStamp(readLastDownload()))
              .catch((error) => alert(error.message || "No se pudo exportar"));
          }}
        >
          Descargar respaldo
        </button>
        <a className="s-link" href={`${hrefOf("/herramientas/guia")}#respaldos`}>Ver respaldos</a>
      </div>
    </section>
  );
}

/** «hoy», «mañana», «en 4 días (21 dic)» o «venció el 15 dic». */
function whenText(days, date) {
  if (days < 0) return `venció el ${shortDate(date)}`;
  if (days === 0) return "hoy";
  if (days === 1) return `mañana (${shortDate(date)})`;
  return `en ${days} días (${shortDate(date)})`;
}

/** La categoría con límite que más se pasó este mes, o null. */
function mostOver(state) {
  const over = categoryBars(state).filter((bar) => bar.over);
  over.sort((a, b) => (b.spent - b.limit) - (a.spent - a.limit));
  return over[0] || null;
}

/**
 * «Editar widgets»: quita o pone las tarjetas de arriba de Mi día. Solo cambia
 * lo que ves en este aparato; nada se borra.
 */
function WidgetsEditor({ prefs, onToggle, onReset, layoutV3 }) {
  const [open, setOpen] = useState(false);
  const visibleWidgets = layoutV3 ? HOY_WIDGETS : HOY_WIDGETS.filter(widget=>widget.id!=="cheque");
  const hiddenCount = visibleWidgets.filter(widget=>!isWidgetShown(prefs,widget.id)).length;
  return (
    <div className="s-widgets">
      <button
        type="button"
        className="s-link-btn s-widgets-toggle"
        aria-expanded={open}
        aria-controls="s-widgets-panel"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Listo" : hiddenCount ? `Editar widgets · ${hiddenCount} oculto${hiddenCount === 1 ? "" : "s"}` : "Editar widgets"}
      </button>
      {open ? (
        <section className="s-card s-widgets-panel" id="s-widgets-panel" aria-label="Widgets de Mi día">
          <p className="s-hint">
            Toca una tarjeta para quitarla o ponerla: se ven {visibleWidgets.length - hiddenCount} de {visibleWidgets.length}.
            Solo cambia lo que ves aquí; tus datos no se tocan.
          </p>
          <ul className="s-widgets-list">
            {visibleWidgets.map((widget) => {
              const on = isWidgetShown(prefs, widget.id);
              return (
                <li key={widget.id}>
                  <button
                    type="button"
                    className={on ? "s-widget-row is-on" : "s-widget-row"}
                    aria-pressed={on}
                    aria-label={`${widget.label}: ${on ? "visible, tocar para ocultar" : "oculto, tocar para mostrar"}`}
                    onClick={() => onToggle(widget.id)}
                  >
                    <span className="s-widget-dot" style={{ background: widget.accent }} aria-hidden="true" />
                    <span className="s-widget-row-text">
                      <span className="s-widget-row-label">{widget.label}</span>
                      <span className="s-widget-row-hint">{widget.hint}</span>
                    </span>
                    <span className="s-widget-row-state" aria-hidden="true">{on ? "✓ Visible" : "Oculto"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {hiddenCount ? (
            <button type="button" className="s-ghost s-widgets-reset" onClick={onReset}>
              Mostrar todos
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** Lo primero que viene en 7 días: un gasto planeado o un pago de deuda. */
function nextThing(state) {
  const items = [
    ...(state.plans?.dated || []).map((plan) => ({ name: plan.name, amount: plan.missing ?? plan.amount, date: plan.dueDate, days: plan.days, origen: "plan" })),
    ...upcomingBills(state, 7).map((bill) => ({ ...bill, origen: bill.type === "Deuda" ? "deuda" : "fijo" })),
  ].filter((item) => item.days != null && item.days <= 7);
  items.sort((a, b) => a.days - b.days);
  return items[0] || null;
}

/** « En 30 días: 4 planeados y 1 impulsivo.» o nada si aún no hay cierres. */
function last30Text(last30) {
  const parts = [
    [last30?.planeado || 0, "planeado", "planeados"],
    [last30?.impulsivo || 0, "impulsivo", "impulsivos"],
    [last30?.ambos || 0, "mixto", "mixtos"],
  ].filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  if (!parts.length) return "";
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}` : parts[0];
  return ` En 30 días: ${list}.`;
}

export function WeekStrip({ week }) {
  return (
    <ol className="s-week" aria-label="Cierres de los últimos 7 días">
      {week.map((day) => (
        <li key={day.date} className={`s-day ${day.mood ? `is-${day.mood}` : day.closed ? "is-note" : ""}`}>
          <span className="s-day-dot" aria-hidden="true" />
          <span className="s-day-letter">{weekdayLetter(day.date)}</span>
          <span className="sr-only">{day.date}: {day.mood ? MOOD_LABEL[day.mood] : day.closed ? "con nota" : "sin cierre"}</span>
        </li>
      ))}
    </ol>
  );
}

function Cierre({ state, save }) {
  const journal = state.journal || { week: [], streak: 0, last30: {} };
  const options = cierreOpciones(journal.week, state.today);
  const [day, setDay] = useState(() => cierreDefault(state.today));
  const picked = options.find((option) => option.date === day) || options[0] || { date: state.today, closed: false };

  return (
    <div className="s-stack s-narrow s-cierre">
      <section className="s-card" aria-labelledby="s-cierre-title">
        <p className="s-eyebrow">1 min · opcional</p>
        <h2 id="s-cierre-title">¿Cómo fueron tus gastos{picked.date === state.today ? " hoy" : ""}?</h2>
        <label className="s-field">
          <span>Día del cierre</span>
          <select value={picked.date} onChange={(event) => setDay(event.target.value)}>
            {options.map((option) => (
              <option key={option.date} value={option.date}>
                {option.label}{option.closed ? " · cerrado" : ""}
              </option>
            ))}
          </select>
        </label>
        {picked.date !== state.today && cierreDefault(state.today) === picked.date ? (
          <p className="s-muted">Antes de las {CORTE_HORA}:00 AM se propone el día anterior, por si cierras tu día después de medianoche.</p>
        ) : null}
        <CierreForm key={`${picked.date}-${picked.closed}`} date={picked.date} existing={picked.closed ? { mood: picked.mood, note: picked.note } : null} save={save} />
      </section>

      <section className="s-card s-soft" aria-labelledby="s-track-title">
        <h2 id="s-track-title">Tu semana</h2>
        <WeekStrip week={journal.week} />
        <p className="s-muted">
          {journal.streak > 0 ? `Llevas ${journal.streak} ${journal.streak === 1 ? "día" : "días"} seguidos cerrando.` : "Empieza hoy tu racha."}
          {last30Text(journal.last30)}
        </p>
        <p className="s-legend">
          <span className="s-dot is-planeado" /> Planeado <span className="s-dot is-impulsivo" /> Impulsivo <span className="s-dot is-ambos" /> Ambos
        </p>
      </section>
    </div>
  );
}

function CierreForm({ date, existing, save }) {
  const [mood, setMood] = useState(existing?.mood || null);
  const [note, setNote] = useState(existing?.note || "");
  const [showNote, setShowNote] = useState(Boolean(existing?.note));
  const [editing, setEditing] = useState(!existing);
  const [busy, setBusy] = useState(false);
  useDraftGuard(editing && (mood !== (existing?.mood || null) || note.trim() !== (existing?.note || "").trim()));

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await save(() => api.saveJournal({ date, mood, note }));
      setEditing(false);
    } catch {
      // save() enseña el error.
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy || !window.confirm("¿Quitar este cierre del día?")) return;
    setBusy(true);
    try {
      await save(() => api.deleteJournal(date));
    } catch {
      // save() enseña el error.
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <div className="s-stack-sm">
        <p className="s-big">{MOOD_LABEL[existing?.mood] || "Cierre guardado"}</p>
        {existing?.note ? <p className="s-quote">{existing.note}</p> : null}
        <div className="s-actions-inline">
          <button type="button" className="s-ghost" onClick={() => setEditing(true)}>Cambiar</button>
          <button type="button" className="s-link-btn" disabled={busy} onClick={remove}>Quitar cierre</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="s-stack-sm">
      <div className="s-chips" role="group" aria-label="Cómo fueron tus gastos">
        {MOODS.map((option) => (
          <button
            type="button"
            key={option.id}
            className={mood === option.id ? "s-chip is-on" : "s-chip"}
            aria-pressed={mood === option.id}
            title={option.hint || undefined}
            onClick={() => setMood(mood === option.id ? null : option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {mood && MOODS.find((option) => option.id === mood)?.hint ? (
        <p className="s-muted">{MOODS.find((option) => option.id === mood).hint}.</p>
      ) : null}
      {showNote ? (
        <label className="s-field">
          <span>Nota</span>
          <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Qué pasó, qué te hizo gastar…" />
        </label>
      ) : (
        <button type="button" className="s-ghost" onClick={() => setShowNote(true)}>+ Escribir una nota</button>
      )}
      <div className="s-actions-inline">
        <BotonAccion type="submit" className="s-primary" ocupado={busy} disabled={!mood && !note.trim()}>Guardar cierre</BotonAccion>
        {existing ? <button type="button" className="s-ghost" onClick={() => { setMood(existing.mood || null); setNote(existing.note || ""); setEditing(false); }}>Cancelar</button> : null}
      </div>
    </form>
  );
}

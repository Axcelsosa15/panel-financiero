import { CanonicalCardDetail,LedgerCardDetail } from "./CardDetails.jsx";
import { Fragment, useEffect, useRef, useState } from "react";
import PaycheckPeek, { PaycheckDetails, usePaycheckPeek } from "./PaycheckPeek.jsx";
import NavIcon from "../NavIcon";
import BotonAccion from "../BotonAccion.jsx";
import { useReacomodo } from "../movimientoCajas.js";
import { api, isClientStore } from "../api";
import { backupReminder, backupReminderForDisplay, postponeBackupReminder, readBackupSnooze, readLastDownload, settledSyncStatus, syncStatusPassing } from "../backupHistory";
import useSyncStatus from "../sync/useSyncStatus.js";
import { isBlankHousehold } from "../clientStore";
import { downloadHouseholdJson } from "../downloadBackup";
import CifraTraza from "../CifraTraza.jsx";
import { ExpandableCard, PressableSurface } from "./PressableCard.jsx";
import Disponibilidad from "../Disponibilidad.jsx";
import { trazaPresupuesto } from "../trazaCuentas.js";
import GastoRapido from "./GastoRapido";
import { mesDelLibro } from "../planMonths.js";
import TxnEditList from "./TxnEdit";
import { hrefOf } from "./routes.js";
import Senales from "./Senales";
import { HoyNoticeTray } from "./DailyNoticeTray.jsx";
import { senalesHoy } from "./senales.js";
import { CORTE_HORA, cierreDefault, cierreDiaPropuesto, cierreOpciones, tarjetaCierre, recuperarCierreAyer, fechaCierreEnlace } from "./cierreDia.js";
import "./cierre.css";
import CierreEvidencia from "./CierreEvidencia.jsx";
import { evidenciaCierre } from "./cierreEvidencia.js";
import "./habits-preview19.css";
import { hasNavigationDrafts, useDraftGuard } from "../draftGuard.js";
import TopesWidget, { SinCategoria } from "./TopesWidget";
import { topesDe, topesHoy, topesSinCategoria } from "./topes.js";
import {
  avisoUrgente,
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
  importesPendientesHoy,
  importesProvisionalesHoy,
  senalesSinEco,
  textoContextoMes,
  textoEstadoHoy,
  urgenciaProximo,
  textoTopesVacios,
  ritmoDisponible,
  textoRitmoPorConfirmar,
} from "./hoyResumen.js";
import { cargarPrefsControl, guardarPrefsControl, semanaRitmo, sobranteHoy, avisoSemanaWidget } from "./controlDiario.js";
import {
  TODOS_HOY_WIDGETS,
  bloquesHoy,
  catalogoDisponible,
  hiddenHoyWidgetsCount,
  isCatalogWidget,
  isHoyCustomized,
  isWidgetShown,
  loadHoyWidgets,
  moveHoyWidget,
  moveHoyWidgetEnPantalla,
  moveHoyWidgetTo,
  resetHoyWidgets,
  saveHoyWidgets,
  toggleHoyWidget,
  widgetsEnEditor,
  widgetsEnPantalla,
} from "./hoyWidgets.js";
import { vistaCatalogo } from "./hoyCatalogo.js";
import {
  activeLedger,
  categoryBars,
  monthName,
  money,
  pendingTxns,
  shortDate,
  simpleSummary,
  todayTxns,
  weekdayLetter,
} from "./simpleModel.js";
import { nextThing, notaApartado } from "./loProximo.js";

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
  if (tab === "cierre") {
    const initialDay = fechaCierreEnlace(state.journal?.week, state.today, window.location.hash);
    return <Cierre key={initialDay || "normal"} state={state} save={save} initialDay={initialDay} />;
  }
  return <Resumen state={state} save={save} onQuickAdd={onQuickAdd} layoutV3={layoutV3} />;
}

function Resumen({ state, save, onQuickAdd, layoutV3 }) {
  const summary = simpleSummary(state);
  const moves = todayTxns(state);
  const pending = pendingTxns(state);
  const nextItem = nextThing(state);
  const cierre = tarjetaCierre(state.journal, state.today);
  const closed = cierre.closed;
  const ayerPendiente = recuperarCierreAyer(state.journal, state.today, moves);
  const worst = summary.over ? mostOver(state) : null;
  const [creating, setCreating] = useState(false);
  const [movimientosAbiertos, setMovimientosAbiertos] = useState(false);
  const [periodoMov, setPeriodoMov] = useState("hoy");
  const editControl = useRef(null);
  const prepareMovesScope = () => {
    if (!(editControl.current?.allowScopeChange() ?? true)) return false;
    editControl.current?.clearScopeChange();
    return true;
  };
  const [widgets, setWidgets] = useState(() => loadHoyWidgets());
  const shown = (id) => isWidgetShown(widgets, id);
  const paycheck = usePaycheckPeek(state, layoutV3 && shown("cheque"));
  const [showBalance, setShowBalance] = useState(true);
  const topes = topesHoy(state);
  const sinCategoria = topesSinCategoria(state);
  // Los topes con datos van en su tarjeta de siempre; los vacíos se juntan en
  // una sola invitación al final, para que tres estados vacíos no empujen
  // «Movimientos de hoy» fuera de la primera pantalla.
  const periodos = ["dia", "semana", "mes"].filter((periodo) => shown(`tope-${periodo}`));
  const topesPartidos = partirTopes(periodos, new Set(periodos.filter((periodo) => topesDe(topes, periodo).length)));
  const activePeriod = layoutV3 ? periodoMov : "hoy";
  const displayedMoves = activePeriod === "hoy" ? moves : movimientosPeriodo(state, activePeriod);
  const displayedTotal = resumenMovimientosHoy(displayedMoves);
  const importesPendientes = importesPendientesHoy(displayedMoves);
  const importesProvisionales = importesProvisionalesHoy(displayedMoves);
  const movimientos = partirMovimientosHoy(displayedMoves, movimientosAbiertos);
  const movesLabel = activePeriod === "hoy" ? "Movimientos de hoy" : activePeriod === "semana" ? "Movimientos de los últimos 7 días" : "Movimientos del mes";
  const contextoMesHoy = contextoMes(summary, state.today, state.activeMonth);
  const contexto = textoContextoMes(contextoMesHoy);
  // Presupuesto por día y por semana: el ritmo para llegar a fin de mes con
  // lo que queda. Va en el héroe, en la primera pantalla; los topes por
  // categoría de abajo son otra cosa y se quedan como están.
  const datosRitmo = ritmoDisponible(state);
  const ritmoPorConfirmar = contextoMesHoy.dias != null && datosRitmo.porConfirmar > 0;
  const ritmo = ritmoPorConfirmar ? null : presupuestoRitmo({ budget: datosRitmo.budget, left: datosRitmo.left }, contextoMesHoy.dias, datosRitmo.gastadoHoy);
  const [prefsControl, setPrefsControl] = useState(() => cargarPrefsControl());
  const cambiarPrefsControl = (cambio) => setPrefsControl(guardarPrefsControl({ ...prefsControl, ...cambio }));
  const sobrante = sobranteHoy(state, prefsControl);
  // PF-AUDIT-031: la cifra de la semana sigue el ajuste «Semana» de abajo,
  // la misma que usa Gasto rápido.
  const semana = ritmo ? semanaRitmo(state, prefsControl) : null;
  const avisoAlcanceSemana=avisoSemanaWidget(prefsControl);
  const destino = destinoProximo(nextItem);
  // Sin eco: con el héroe a la vista, «Ritmo del presupuesto» repetía su
  // cifra en «Necesita atención» y empujaba Movimientos fuera de la primera
  // pantalla. Las alertas con acción propia se quedan.
  const heroVisible = shown("mes") && summary.hasMonth && summary.budget > 0;
  const senales = ordenarAtencion(senalesSinEco(senalesHoy(state), heroVisible));
  // Estado del ritmo de hoy: el héroe y Movimientos reaccionan a cuánto
  // llevas hoy contra tu presupuesto del día, con color y texto.
  const estadoHoy = estadoRitmoHoy(ritmo, datosRitmo.gastadoHoy);
  const urgencia = nextItem ? urgenciaProximo(nextItem.days) : null;
  // Cada cambio del editor (quitar, poner, mover, agregar) se guarda al momento.
  // Antes se anota dónde está cada tarjeta, para que se deslice a su lugar nuevo.
  const raizHoy = useRef(null);
  const { reacomodar, alTocar } = useReacomodo(raizHoy);
  const changeWidgets = (fn) => {
    if (shown("movimientos") && !isWidgetShown(fn(widgets), "movimientos") && !prepareMovesScope()) return false;
    // Desde el editor, el editor se queda bajo el dedo aunque arriba cambien las tarjetas.
    reacomodar((boton) => (!arreglando || boton?.closest(".s-widgets") ? ".s-widgets" : ""));
    setWidgets((current) => saveHoyWidgets(fn(current)));
    return true;
  };
  const resetWidgets = () => changeWidgets(() => resetHoyWidgets());
  // Quitar siempre deja «Deshacer» unos segundos: vuelve todo como estaba antes del toque.
  const [deshacer, setDeshacer] = useState(null);
  useEffect(() => {
    if (!deshacer) return undefined;
    const timer = setTimeout(() => setDeshacer(null), 8000);
    return () => clearTimeout(timer);
  }, [deshacer]);
  const quitarWidgets = (ids, label) => {
    if (changeWidgets((current) => ids.reduce((acc, id) => (isWidgetShown(acc, id) ? toggleHoyWidget(acc, id) : acc), current))) setDeshacer({ label, prev: widgets });
  };
  const deshacerQuitar = () => {
    if (!deshacer) return;
    if (changeWidgets(() => deshacer.prev)) setDeshacer(null);
  };
  // «Ordenar en pantalla»: cada tarjeta trae ↑ ↓ y Quitar ahí mismo. Se entra
  // con el botón de abajo o manteniendo presionada una tarjeta.
  const [arreglando, setArreglando] = useState(false);
  const presion = useRef(null);
  useEffect(() => {
    if (!arreglando) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setArreglando(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [arreglando]);
  useEffect(() => () => clearTimeout(presion.current?.timer), []);
  const soltar = (event) => {
    const current = presion.current;
    if (!current) return;
    if (event?.type === "pointermove" && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 10) return;
    clearTimeout(current.timer);
    presion.current = null;
  };
  const presionar = (event) => {
    if (arreglando || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (event.target.closest(INTERACTIVO)) return;
    if (!event.target.closest(".s-card, .s-hero, .s-senales, .s-v3-dashboard")) return;
    soltar();
    presion.current = {
      x: event.clientX,
      y: event.clientY,
      timer: setTimeout(() => {
        presion.current = null;
        setArreglando(true);
        navigator.vibrate?.(12);
      }, 550),
    };
  };
  const enPantalla = widgetsEnPantalla(widgets, layoutV3);
  const urgente = arreglando ? null : avisoUrgente(senales, enPantalla);
  const etiqueta = (id) => TODOS_HOY_WIDGETS.find((widget) => widget.id === id)?.label || id;
  const arreglo = (id, node, opciones = {}) => {
    if (!arreglando || !node) return node;
    const ids = opciones.ids || [id];
    const label = opciones.label || etiqueta(id);
    const index = enPantalla.indexOf(id);
    const mover = opciones.mover !== false && index >= 0;
    return (
      <div className="s-arreglo" key={`arreglo-${ids.join("-")}`} data-hoy-widget={id} data-mueve={id}>
        <div className="s-arreglo-bar" role="group" aria-label={`Ordenar ${label}`}>
          <span className="s-arreglo-label">{label}</span>
          {mover ? (
            <>
              <button type="button" className="s-arreglo-btn" aria-label={`Subir ${label}`} disabled={index === 0}
                onClick={() => changeWidgets((current) => moveHoyWidgetEnPantalla(current, id, -1, layoutV3))}>↑</button>
              <button type="button" className="s-arreglo-btn" aria-label={`Bajar ${label}`} disabled={index === enPantalla.length - 1}
                onClick={() => changeWidgets((current) => moveHoyWidgetEnPantalla(current, id, 1, layoutV3))}>↓</button>
            </>
          ) : null}
          <button type="button" className="s-arreglo-btn s-arreglo-quitar" aria-label={`Quitar ${label} de Hoy`}
            onClick={() => quitarWidgets(ids, label)}>Quitar</button>
        </div>
        <div className="s-arreglo-body" inert="">{node}</div>
      </div>
    );
  };
  const [year, month] = String(state.today).split("-").map(Number);
  const existingCivilMonth = mesDelLibro(state, state.today);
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
          <p className="s-eyebrow" id="s-left-title">Presupuesto que te queda este mes</p>
          <p>
            Todavía no tienes límites de presupuesto, así que no puedo decirte cuánto te queda.
            {summary.spent > 0 ? ` Llevas ${money(summary.spent)} gastado en ${summary.monthLabel}.` : ""}
          </p>
          {ritmoPorConfirmar ? <p className="s-hint">Presupuesto por confirmar: {textoRitmoPorConfirmar(datosRitmo).toLowerCase()} antes de calcular tu ritmo.</p> : null}
          <a className="s-link" href={hrefOf("/plan/presupuesto")}>Poner mis límites →</a>
        </section>
      ) : summary.hasMonth ? (
        <ExpandableCard className={`s-hero s-hoy-hero${summary.over && !ritmoPorConfirmar ? " is-over" : ""}${estadoHoy ? ` is-ritmo-${estadoHoy.nivel}` : ""}`} aria-labelledby="s-left-title" historyKey="hoy-presupuesto" label="presupuesto del mes" summary={<>
          <p className="s-eyebrow" id="s-left-title">Presupuesto que te queda este mes</p>
          <p className="s-hero-number">
            <CifraTraza traza={() => trazaPresupuesto(state)} nombre="tu presupuesto del mes">{money(summary.left)}</CifraTraza> <span>de {money(summary.budget)}</span>
          </p>
          {!ritmoPorConfirmar ? <div className="s-bar" role="img" aria-label={`Usaste ${summary.usedPct}% del presupuesto`}>
            <span style={{ "--llena": `${Math.max(0, Math.min(100, summary.usedPct ?? 0))}%` }} />
          </div> : null}
          {ritmoPorConfirmar ? <p className="s-hint" data-ritmo-por-confirmar>Presupuesto por confirmar: subtotal conocido. {textoRitmoPorConfirmar(datosRitmo)} antes de calcular tu ritmo.</p> : null}
          {contexto && !ritmoPorConfirmar ? <p className="s-hero-meta">{contexto}</p> : null}
          {estadoHoy ? (
            <p className={`s-hero-estado is-${estadoHoy.nivel}`}>
              <span className="s-estado-dot" aria-hidden="true" />
              <span>{textoEstadoHoy(estadoHoy, ritmo, money)}</span>
            </p>
          ) : null}
          {ritmo ? (
            <div className="s-hero-ritmo" style={{gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,max(7rem,calc(50% - 8px))),1fr))"}}>
              <p className="s-hero-ritmo-cifra">
                <span>Presupuesto por día</span>
                <strong>{money(ritmo.porDia)}</strong>
              </p>
              <p className="s-hero-ritmo-cifra">
                <span>{semana?.modo === "lunes-domingo" ? "Presupuesto lun–dom" : Number.isInteger(semana?.dias) ? "Presupuesto · "+semana.dias+(semana.dias===1?" día":" días") : "Presupuesto por semana"}</span>
                <strong>{semana?.incompleta ? "Por confirmar" : money(semana?.presupuesto ?? ritmo.porSemana)}</strong>
              </p>
              {avisoAlcanceSemana?<p className="s-hero-ritmo-nota" data-semana-alcance>{avisoAlcanceSemana}</p>:null}
              <p className="s-hero-ritmo-nota">
                {ritmo.exceso > 0
                  ? "Ya te pasaste del mes: tu ritmo es $0."
                  : "Ritmo para llegar a fin de mes. Cuenta solo tu gasto variable: renta, deuda y ahorro ya están apartados."}
              </p>
              {sobrante && sobrante.sobrante > 0 ? (
                <p className="s-hero-sobrante">
                  {sobrante.destino === "meta" && sobrante.meta
                    ? `Si hoy no gastas más, sobran ${money(sobrante.sobrante)} para tu meta ${sobrante.meta.nombre} (${sobrante.meta.pct}%).`
                    : `Si hoy no gastas más, sobran ${money(sobrante.sobrante)} y se reparten: cada día que queda gana ${money(sobrante.extraPorDia)}.`}
                </p>
              ) : null}
              <details className="s-control-ajustes">
                <summary>Ajustes del ritmo</summary>
                <label>Sobrante del día
                  <select value={prefsControl.sobrante} onChange={(e) => cambiarPrefsControl({ sobrante: e.target.value })}>
                    <option value="repartir">Repartir próximos días</option>
                    <option value="meta">A mi meta principal</option>
                  </select>
                </label>
                <label>Semana en este dispositivo
                  <select aria-label="Semana en este dispositivo" value={prefsControl.semana} onChange={(e) => cambiarPrefsControl({ semana: e.target.value })}>
                    <option value="proximos7">Próximos 7 días</option>
                    <option value="lunes-domingo">Lunes a domingo</option>
                  </select>
                </label>
                <label>Tono del veredicto
                  <select value={prefsControl.tono} onChange={(e) => cambiarPrefsControl({ tono: e.target.value })}>
                    <option value="suave">Suave</option>
                    <option value="directo">Directo</option>
                  </select>
                </label>
              </details>
            </div>
          ) : null}
          <p className="s-hero-foot">
            {summary.over && !ritmoPorConfirmar
              ? `Te pasaste por ${money(-summary.left)}.${worst ? ` Donde más: ${worst.name}, ${money(worst.spent - worst.limit)} por encima.` : ""}`
              : `Llevas ${money(summary.spent)} gastado en ${summary.monthLabel}.`}
            {" "}<a className="s-hero-foot-link" href={hrefOf("/plan/presupuesto")}>Ver presupuesto →</a>
          </p>
        </>} details={<CanonicalCardDetail trace={()=>trazaPresupuesto(state)} href={hrefOf("/plan/presupuesto")}/>}/>
      ) : (
        <section className="s-card">
          <p className="s-eyebrow">Este mes</p>
          <p>{existingCivilMonth?.kind === "history" ? "Este mes está en Historial, no en el plan." : <>Todavía no creas {monthName(month)} {year} en tu plan, así que no puedo calcular lo que te queda.</>}</p>
          <div className="s-actions-inline">
            {existingCivilMonth ? <a className="s-primary" href={hrefOf(`/plan/mes/${existingCivilMonth.id}`)}>Abrir mes</a> : <BotonAccion className="s-primary" ocupado={creating} textoOcupado="Creando…" onClick={createMonth}>{`Crear ${monthName(month)}`}</BotonAccion>}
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
              <button type="button" className="s-ghost s-hoy-anotar" onClick={() => onQuickAdd("variable")}>+ Anotar</button>
            ) : null}
          </div>
        </header>
        {layoutV3 ? <>
<div className="s-seg s-v3-periods" role="group" aria-label="Período de movimientos">{[["hoy","Hoy"],["semana","Semana"],["mes","Mes"]].map(([id,label])=><button type="button" key={id} aria-pressed={periodoMov===id} className={periodoMov===id?"is-on":""} onClick={()=>{if(periodoMov!==id && prepareMovesScope()){setPeriodoMov(id);setMovimientosAbiertos(false);}}}>{label}</button>)}</div>
        <div role="group" className="s-v3-move-kpis" aria-label={`Totales: ${movesLabel}`}>
          <ExpandableCard as="div" label="entradas" summary={<dl><dt>Entradas</dt><dd className="s-amount-in">{money(displayedTotal.entro)}</dd></dl>} details={<LedgerCardDetail rows={displayedMoves} groups={["ingreso"]}/>}/>
          <ExpandableCard as="div" label="salidas" summary={<dl><dt>Salidas</dt><dd>{money(displayedTotal.salio)}</dd></dl>} details={<LedgerCardDetail rows={displayedMoves} groups={["fijo","variable","ahorro","deuda"]}/>}/>
          <ExpandableCard as="div" label="neto" summary={<dl><dt>Neto</dt><dd>{money(displayedTotal.entro - displayedTotal.salio)}</dd></dl>} details={<LedgerCardDetail rows={displayedMoves} groups={["ingreso","fijo","variable","ahorro","deuda"]}/>}/>
        </div>
        </> : null}
        {displayedMoves.length ? (
          <p className="s-muted s-hoy-moves-total">
            {displayedTotal.count} {displayedTotal.count === 1 ? "movimiento" : "movimientos"}
            {displayedTotal.salio > 0 ? ` · salieron ${money(displayedTotal.salio)}` : ""}
            {displayedTotal.entro > 0 ? ` · entró ${money(displayedTotal.entro)}` : ""}
          </p>
        ) : null}
        {importesPendientes ? <p className="s-hint">{importesPendientes === 1 ? "1 importe por confirmar no suma" : `${importesPendientes} importes por confirmar no suman`} en estos totales.</p> : null}
        {importesProvisionales ? <p className="s-hint">{importesProvisionales === 1 ? "1 importe legado requiere revisión" : `${importesProvisionales} importes legados requieren revisión`}. Total provisional.</p> : null}
        {activePeriod === "hoy" && estadoHoy && ritmo.porDia > 0 ? (
          <div className={`s-bar is-thin s-hoy-progreso is-${estadoHoy.nivel}`} role="img" aria-label={`Hoy llevas ${estadoHoy.pct}% de tu presupuesto del día`}>
            <span style={{ "--llena": `${Math.min(100, estadoHoy.pct)}%` }} />
          </div>
        ) : null}
        {displayedMoves.length ? (
          <>
            <TxnEditList controlRef={editControl} state={state} save={save} rows={movimientos.visibles} month={activeLedger(state)?.month} label={movesLabel} showDate={activePeriod !== "hoy"} colorCategoria={colorCategoria} />
            {movimientos.ocultos || movimientosAbiertos ? (
              <button
                type="button"
                className="s-hoy-moves-toggle"
                aria-expanded={movimientosAbiertos}
                onClick={() => { if (!movimientosAbiertos || prepareMovesScope()) setMovimientosAbiertos((value) => !value); }}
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
            <button type="button" className="s-primary s-hoy-cta" onClick={() => onQuickAdd("variable")}>Anotar un gasto</button>
          </div>
        )}
        <p className="s-actions-inline">
          <a className="s-link" href={hrefOf("/plan/movimientos")}>Todos tus movimientos →</a>
        </p>
      </section>
      ) : null}
  </>);
  const proximoCard = (
        <PressableSurface className="s-card s-soft s-widget s-widget-proximo" aria-labelledby="s-next-title" action={()=>{window.location.hash=hrefOf(nextItem?destino.href:"/metas")}}>
          <p className="s-eyebrow" id="s-next-title">Lo próximo</p>
          {nextItem ? (
            <>
              <p className="s-big">{nextItem.name}</p>
              <p className="s-muted">
                {money(nextItem.amount)} · {whenText(nextItem.days, nextItem.date)} · {destino.tipo}{notaApartado(nextItem, money)}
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
        </PressableSurface>
  );
  const cierreCard = (
        <PressableSurface className="s-card s-soft s-widget s-widget-cierre" aria-labelledby="s-close-title" action={()=>{window.location.hash=hrefOf("/hoy/cierre")}}>
          <p className="s-eyebrow" id="s-close-title">Cierre del día</p>
          <WeekStrip week={state.journal?.week || []} />
          <p className="s-muted">
            {closed ? `${cierre.noche ? "Anoche" : "Hoy"}: ${MOOD_LABEL[cierre.mood] || "con nota"}.` : "1 minuto, opcional."}
            {state.journal?.streak > 1 ? ` Llevas ${state.journal.streak} días seguidos.` : ""}
          </p>
          <a className="s-link" href={hrefOf("/hoy/cierre")}>{closed ? "Ver cierre →" : cierre.noche ? "Cerrar ayer →" : "Hacer el cierre →"}</a>
          {ayerPendiente ? <div className="s-stack-sm"><p className="s-muted">Ayer quedó sin cerrar</p><a className="s-link" href={hrefOf(`/hoy/cierre#cierre-${ayerPendiente}`)}>Cerrar ayer →</a></div> : null}
        </PressableSurface>
  );
  // Lo próximo y Cierre del día van lado a lado cuando los pones seguidos.
  const duoCards = (ids) => (
      <div key={ids.length === 2 ? "duo" : `duo-${ids[0]}`} className={`s-grid-2 s-hoy-duo${ids.length === 2 ? "" : " is-solo"}`}>
        {ids.map((id) => <Fragment key={id}>{arreglo(id, id === "proximo" ? proximoCard : cierreCard)}</Fragment>)}
      </div>
  );
  // Sin topes en un periodo no hay tarjeta: lo que falta por asignar se dice una
  // vez en la invitación, con el periodo más largo que tenga algo.
  const vacioSinCategoria = [["mes", "este mes"], ["semana", "esta semana"], ["dia", "hoy"]]
    .find(([periodo]) => topesPartidos.vacios.includes(periodo) && sinCategoria[periodo] > 0);
  const topesVacios = (
        <PressableSurface key="topes-vacios" className="s-card s-soft s-topes-vacios" aria-labelledby="s-topes-vacios-title" action={()=>{window.location.hash=hrefOf("/plan/presupuesto")}}>
          <h2 id="s-topes-vacios-title">Topes por categoría</h2>
          <p className="s-muted">
            {textoTopesVacios(topesPartidos.vacios)} Aquí verías cuánto te queda por categoría.
          </p>
          {vacioSinCategoria ? <SinCategoria monto={sinCategoria[vacioSinCategoria[0]]} cuando={vacioSinCategoria[1]} /> : null}
          <a className="s-link" href={hrefOf("/plan/presupuesto")}>Poner topes →</a>
        </PressableSurface>
  );
  // V3: acciones rápidas y Cheque arriba; Movimientos entra aquí si lo dejas
  // justo después de Cheque (así es el diseño de siempre).
  const dashboard = (block) => (
          <div key="dash" className={`s-v3-dashboard${paycheck?.plan && !paycheck.plan.error ? "" : " is-unconfigured"}`}>
            <div className="s-v3-home-main">
              {paycheck ? arreglo("cheque", <PaycheckPeek data={paycheck} showBalance={showBalance} onToggleBalance={()=>setShowBalance(value=>!value)} />) : null}
              <nav className="s-v3-quick-actions" data-mueve="acciones" aria-label="Acciones rápidas de Hoy">
                <button type="button" className="s-v3-quick-primary" onClick={()=>onQuickAdd("variable")}><span aria-hidden="true">+</span><strong>Anotar gasto</strong></button>
                <button type="button" onClick={()=>onQuickAdd("ingreso")}><span aria-hidden="true"><NavIcon href="/cheque" fallback="" /></span><strong>Registrar ingreso</strong></button>
                <a href={hrefOf("/plan/pasivos")}><span aria-hidden="true"><NavIcon href="/deudas" fallback="" /></span><strong>Ver deudas</strong></a>
              </nav>
              {block.movimientos ? arreglo("movimientos", movementCard) : null}
            </div>
            <div className="s-v3-home-side">
              {paycheck ? <PaycheckDetails data={paycheck} showBalance={showBalance} /> : null}
            </div>
          </div>
  );
  // Cada bloque en el orden que elegiste en «Editar widgets» (hoyWidgets.js).
  // La rejilla se llama por su lugar, no por lo que trae: así reordenar no la crea de nuevo.
  const renderBlock = (block, index) => {
    if (block.type === "grid") return <div key={`grid-${blocks.slice(0, index).filter((otro) => otro.type === "grid").length}`} className="s-v3-extra-grid">{block.blocks.map(renderBlock)}</div>;
    if (block.type === "dash") return dashboard(block);
    if (block.type === "duo") return duoCards(block.ids);
    if (block.type === "tope") return <Fragment key={`tope-${block.periodo}`}>{arreglo(`tope-${block.periodo}`, <TopesWidget periodo={block.periodo} rows={topes} today={state.today} activeMonth={state.activeMonth} sinCategoria={sinCategoria[block.periodo]} />)}</Fragment>;
    if (block.type === "topes-vacios") {
      // La invitación junta los topes sin datos: Quitar los quita todos; no se mueve sola.
      return <Fragment key="topes-vacios">{arreglo(`tope-${topesPartidos.vacios[0]}`, topesVacios, { ids: topesPartidos.vacios.map((periodo) => `tope-${periodo}`), label: "Topes sin datos", mover: false })}</Fragment>;
    }
    const id = block.id;
    let node = null;
    if (id === "atencion") node = <Senales state={state} title="Necesita atención" signals={senales} here="#/hoy" solo="alertas" />;
    else if (id === "otras") node = <Senales state={state} title="De otras pestañas" signals={senales} here="#/hoy" solo="enOrden" />;
    else if (id === "mes") node = monthlyCard;
    else if (id === "movimientos") node = movementCard;
    else if (isCatalogWidget(id)) node = <CatalogoCard id={id} state={state} />;
    else if (id === "disponible") node = <Disponibilidad diario state={state} chequeHref={hrefOf("/plan/cheque")} cuentasHref={hrefOf("/patrimonio")} oculto={!showBalance} />;
    return node ? <Fragment key={id}>{arreglo(id, node)}</Fragment> : null;
  };
  const blocks = bloquesHoy(widgets, layoutV3, new Set(topesPartidos.conDatos));

  return (
    <div
      ref={raizHoy}
      onClickCapture={alTocar}
      className={`s-stack s-hoy-resumen${arreglando ? " is-arreglando" : ""}`}
      onPointerDown={presionar}
      onPointerMove={soltar}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onPointerLeave={soltar}
    >
      {/* Orden de fábrica: lo que puedes gastar, cuánto queda, lo de hoy, lo que
          viene, el detalle por categoría y, al final, lo que pide atención. Tú lo cambias en «Editar
          widgets», al final: es una preferencia, no un dato. */}
      {!arreglando?<HoyNoticeTray signals={senales} state={state} showBalance={showBalance} showUrgent={Boolean(urgente)} />:null}
      <RecordatorioRespaldo state={state} />
      {blocks.map(renderBlock)}

      <WidgetsEditor
        prefs={widgets}
        onChange={changeWidgets}
        onQuitar={(id) => quitarWidgets([id], etiqueta(id))}
        onReset={resetWidgets}
        onOrdenar={() => setArreglando(true)}
        layoutV3={layoutV3}
      />

      {arreglando || deshacer ? (
        <div className="s-hoy-flotante">
          {deshacer ? (
            <div className="s-undo s-widgets-undo" role="status">
              <span>Quitaste «{deshacer.label}» de Hoy.</span>
              <button type="button" className="s-ghost" onClick={deshacerQuitar}>Deshacer</button>
            </div>
          ) : null}
          {arreglando ? (
            <div className="s-arreglo-listo" role="region" aria-label="Ordenando Hoy">
              <span>Ordenando Hoy: usa ↑ ↓ o Quitar en cada tarjeta.</span>
              <button type="button" className="s-primary" onClick={() => setArreglando(false)}>Listo</button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Lo que no inicia «Ordenar en pantalla» al mantenerlo presionado: los controles de cada tarjeta. */
// A native/ARIA modal lives under the widget in the React tree. Its drag
// handle must never start the underlying card's long-press arrange mode.
const INTERACTIVO = "a, button, input, select, textarea, label, summary, dialog, [role='dialog'], [role='button'], [contenteditable], .s-widgets";

/**
 * Mini gráficas del catálogo, en SVG y CSS sin librerías: una línea para el
 * saldo de 14 días, una barra para lo pagado de la deuda y barras por meta.
 * Cada una lleva su texto para lector de pantalla; el color nunca va solo.
 */
function MiniGrafica({ grafica }) {
  if (grafica.type === "linea") return <Sparkline grafica={grafica} />;
  if (grafica.type === "progreso") {
    const pct = Math.round(grafica.share * 100);
    return (
      <div className="s-cat-chart">
        <div className="s-cat-progress" role="img" aria-label={`Llevas pagado ${pct}% de lo que debías al principio`}>
          <span style={{ "--llena": `${pct}%` }} />
        </div>
        <p className="s-cat-chart-cap">Pagado {money(grafica.pagado)} de {money(grafica.original)} ({pct}%)</p>
      </div>
    );
  }
  if (grafica.type === "barras") {
    return (
      <ul className="s-cat-chart s-cat-metas" aria-label="Avance de tus metas">
        {grafica.items.map((item, index) => {
          const pct = Math.round(item.share * 100);
          return (
            <li key={`${item.label}-${index}`} className={item.done ? "is-done" : item.late ? "is-late" : ""}>
              <span className="s-cat-meta-name">{item.label}</span>
              <span className="s-cat-meta-pct">{item.done ? "Cumplida" : `${pct}%`}{item.late ? " · atrasada" : ""}</span>
              <span className="s-cat-progress is-small" aria-hidden="true"><span style={{ "--llena": `${pct}%` }} /></span>
            </li>
          );
        })}
      </ul>
    );
  }
  if (grafica.type === "reparto") {
    return (
      <ul className="s-cat-chart s-cat-metas s-cat-reparto" aria-label={grafica.aria}>
        {grafica.items.map((item, index) => (
          <li key={`${item.label}-${index}`} className={item.top ? "is-top" : ""}>
            <span className="s-cat-meta-name">{item.label}</span>
            <span className="s-cat-meta-pct">{item.detalle}</span>
            <span className="s-cat-progress is-small" aria-hidden="true"><span style={{ "--llena": `${Math.round(Math.max(0, Math.min(1, item.share)) * 100)}%` }} /></span>
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

function Sparkline({ grafica }) {
  const W = 160;
  const H = 44;
  const P = 4;
  const values = grafica.puntos.map((p) => p.value);
  const lo = Math.min(grafica.minimo, ...values);
  const hi = Math.max(...values, grafica.minimo);
  const span = hi - lo;
  const x = (i) => P + (i * (W - P * 2)) / (values.length - 1);
  // Sin cambios en 14 días la línea va al centro: pegada al piso parecía un saldo en cero.
  const y = (v) => (span ? H - P - ((v - lo) * (H - P * 2)) / span : H / 2);
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = `${path} L${x(values.length - 1).toFixed(1)} ${H - P} L${x(0).toFixed(1)} ${H - P} Z`;
  const iMin = grafica.puntos.findIndex((p) => p.date === grafica.fechaMinimo);
  // La gráfica se estira a lo ancho y un círculo salía ovalado: el punto son dos trazos
  // de punta redonda, que se dibujan en píxeles de pantalla.
  const punto = iMin >= 0 ? `M${x(iMin).toFixed(1)} ${y(grafica.minimo).toFixed(1)}h.01` : "";
  const cruzaCero = lo < 0 && hi > 0;
  const negativo = grafica.minimo < 0;
  const label = `Saldo de los próximos 14 días: empieza en ${money(grafica.inicio)} y termina en ${money(grafica.fin)}. Lo más bajo es ${money(grafica.minimo)} el ${shortDate(grafica.fechaMinimo)}.`;
  return (
    <figure className={`s-cat-chart s-cat-spark${negativo ? " is-negativo" : ""}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
        <path className="s-spark-area" d={area} />
        {cruzaCero ? <line className="s-spark-cero" x1={P} x2={W - P} y1={y(0)} y2={y(0)} /> : null}
        <path className="s-spark-line" d={path} vectorEffect="non-scaling-stroke" />
        {punto ? <><path className="s-spark-min-aro" d={punto} vectorEffect="non-scaling-stroke" /><path className="s-spark-min" d={punto} vectorEffect="non-scaling-stroke" /></> : null}
      </svg>
      <figcaption className="s-cat-chart-cap">
        <span>Hoy {money(grafica.inicio)}</span>
        <span>En 14 días {money(grafica.fin)}</span>
      </figcaption>
    </figure>
  );
}

/** Tarjeta del catálogo: solo muestra lo que ya calcula su pestaña. */
function CatalogoCard({ id, state }) {
  const vista = vistaCatalogo(id, state);
  const widget = TODOS_HOY_WIDGETS.find((item) => item.id === id);
  if (!vista || !widget) return null;
  const titleId = `s-cat-${id}`;
  const sinDatos = vista.value == null;
  return (
    <ExpandableCard
      className={`s-card s-widget s-widget-catalogo s-widget-${id}${vista.level === "warn" ? " is-warn" : ""}${sinDatos ? " is-empty" : ""}`}
      style={{ "--s-acc": widget.accent }}
      aria-labelledby={titleId}
      label={vista.title}
      summary={<>
      <header className="s-cat-head">
        <span className="s-cat-icon" aria-hidden="true"><NavIcon href={widget.icon} fallback="" /></span>
        <p className="s-eyebrow" id={titleId}>{vista.title}</p>
        <span className="s-cat-fuente">de {vista.fuente}</span>
      </header>
      {sinDatos ? (
        <p className="s-cat-empty">{vista.note}</p>
      ) : (
        <>
          <p className="s-cat-value">{vista.value}</p>
          <p className={`s-cat-note${vista.level === "warn" ? " is-warn" : ""}`}>
            {vista.level === "warn" ? <span className="s-estado-dot" aria-hidden="true" /> : null}
            <span>{vista.note}</span>
          </p>
        </>
      )}
      {typeof vista.progress === "number" ? (
        <div className="s-bar is-thin s-cat-bar" role="img" aria-label={`${Math.round(vista.progress * 100)}% de la meta`}>
          <span style={{ "--llena": `${Math.round(vista.progress * 100)}%` }} />
        </div>
      ) : null}
      {vista.grafica ? <MiniGrafica grafica={vista.grafica} /> : null}
      <a className="s-link s-cat-link" href={hrefOf(vista.href)}>{vista.label}</a>
      </>}
      details={vista.lines.length ? (
        <ul className="s-cat-lines">
          {vista.lines.map((line) => <li key={line}>{line}</li>)}
        </ul>
      ) : <p className="s-muted">{sinDatos ? "Completa los datos en " : "La fuente de esta cifra es "}{vista.fuente}. <a className="s-link" href={hrefOf(vista.href)}>{vista.label}</a>.</p>}
    />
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

/** Aviso suave: copia independiente, aunque la nube esté al día. */
function RecordatorioRespaldo({ state }) {
  const live = useSyncStatus();
  const [syncStatus, setSettled] = useState(() => isClientStore ? settledSyncStatus(live) : live);
  useEffect(() => { setSettled(previous => isClientStore ? settledSyncStatus(live, previous) : live); }, [live]);
  const [, refresh] = useState(0);
  const [error, setError] = useState("");
  const [graceElapsed, setGraceElapsed] = useState(false);
  const initialChecking = isClientStore && syncStatus == null && syncStatusPassing(live);
  useEffect(() => {
    if (!initialChecking || graceElapsed) return;
    const timer = window.setTimeout(() => setGraceElapsed(true), 1800);
    return () => window.clearTimeout(timer);
  }, [initialChecking, graceElapsed]);
  const now = new Date();
  const stamp = readLastDownload();
  const snoozeUntil = readBackupSnooze({ now });
  // Relee las marcas al volver a la app, al cambiar en otra pestaña y al
  // vencer el plazo aun con Hoy abierto. No cambia los datos del hogar.
  useEffect(() => {
    const reevaluar = () => refresh(value => value + 1);
    const interval = window.setInterval(reevaluar, 60_000);
    const expiry = snoozeUntil ? window.setTimeout(reevaluar, Math.max(0, Date.parse(snoozeUntil) - Date.now()) + 1) : null;
    window.addEventListener("focus", reevaluar);
    window.addEventListener("storage", reevaluar);
    document.addEventListener("visibilitychange", reevaluar);
    return () => {
      window.clearInterval(interval);
      if (expiry != null) window.clearTimeout(expiry);
      window.removeEventListener("focus", reevaluar);
      window.removeEventListener("storage", reevaluar);
      document.removeEventListener("visibilitychange", reevaluar);
    };
  }, [snoozeUntil]);
  const diagnostic = backupReminder({ lastDownload: stamp, now, hasData: householdHasData(state), syncStatus, snoozeUntil });
  const reminder = backupReminderForDisplay(diagnostic, { initialChecking, graceElapsed });
  if (!reminder?.due) return null;
  const text = reminder.never
    ? "Todavía no descargas un respaldo."
    : `Hace ${reminder.days} ${reminder.days === 1 ? "día" : "días"} que no descargas un respaldo.`;
  // The same truthful sentence does not resize Hoy on transient sync changes.
  return (
    <section className="s-note" role="status" aria-label="Recordatorio de respaldo">
      <p>{text} Sin copia, puedes perder datos no sincronizados.</p>
      <div className="s-actions-inline">
        <button
          type="button"
          className="s-ghost"
          onClick={() => {
            downloadHouseholdJson()
              .then(() => { setError(""); refresh(value => value + 1); })
              .catch((error) => alert(error.message || "No se pudo exportar"));
          }}
        >
          Descargar respaldo
        </button>
        <button type="button" className="s-ghost" onClick={() => {
          if (!postponeBackupReminder() || !readBackupSnooze()) {
            setError("No se pudo guardar el recordatorio en este aparato. El aviso sigue visible.");
            return;
          }
          setError("");
          refresh(value => value + 1);
        }}>Recordar en 7 días</button>
        <a className="s-link" href={`${hrefOf("/herramientas/guia")}#respaldos`}>Ver respaldos →</a>
      </div>
      {error && <p className="s-error" role="alert">{error}</p>}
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
 * «Editar widgets»: quita, pone, mueve y agrega las tarjetas de Mi día. Solo
 * cambia lo que ves en este aparato; nada se borra. Las flechas sirven en el
 * teléfono y con teclado; en la computadora también puedes arrastrar.
 */
function WidgetsEditor({ prefs, onChange, onQuitar, onReset, onOrdenar, layoutV3 }) {
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const ids = widgetsEnEditor(prefs, layoutV3);
  const byId = new Map(TODOS_HOY_WIDGETS.map((widget) => [widget.id, widget]));
  const disponibles = catalogoDisponible(prefs);
  const hiddenCount = hiddenHoyWidgetsCount(layoutV3 ? prefs : { ...prefs, hidden: prefs.hidden.filter((id) => id !== "cheque") });
  const visibles = ids.filter((id) => isWidgetShown(prefs, id)).length;
  const endDrag = () => { setDragging(null); setOver(null); };
  return (
    <div className="s-widgets" data-mueve="editor">
      <div className="s-widgets-actions">
        <button
          type="button"
          className="s-link-btn s-widgets-toggle"
          aria-expanded={open}
          aria-controls="s-widgets-panel"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Listo" : hiddenCount ? `Editar widgets · ${hiddenCount} oculto${hiddenCount === 1 ? "" : "s"}` : "Editar widgets"}
        </button>
        {!open ? (
          <button type="button" className="s-link-btn s-widgets-ordenar" onClick={() => {
            onOrdenar();
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
          }}>
            Ordenar en pantalla
          </button>
        ) : null}
      </div>
      {open ? (
        <section className="s-card s-widgets-panel" id="s-widgets-panel" aria-label="Widgets de Mi día">
          <header className="s-widgets-head">
            <h3 className="s-widgets-sub">Tus widgets</h3>
            <span className="s-widgets-count">{visibles} de {ids.length} a la vista</span>
          </header>
          <p className="s-hint">
            Toca una tarjeta para quitarla o ponerla. Muévela con las flechas{" "}
            <span className="s-widgets-hint-drag">o arrastrándola</span>. También puedes mantener presionada una tarjeta en Hoy para ordenarla ahí mismo. Solo cambia lo que ves aquí; tus datos no se tocan.
          </p>
          <ul className="s-widgets-list" aria-label="Tus widgets, en el orden de la pantalla">
            {ids.map((id, index) => {
              const widget = byId.get(id);
              const on = isWidgetShown(prefs, id);
              const catalogo = isCatalogWidget(id);
              return (
                <li
                  key={id}
                  data-mueve={`fila-${id}`}
                  className={`s-widget-item${dragging === id ? " is-dragging" : ""}${over === id && dragging && dragging !== id ? " is-drop" : ""}`}
                  draggable
                  onDragStart={(event) => { setDragging(id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", id); }}
                  onDragOver={(event) => { if (dragging) { event.preventDefault(); setOver(id); } }}
                  onDrop={(event) => { event.preventDefault(); if (dragging && dragging !== id) onChange((current) => moveHoyWidgetTo(current, dragging, id, layoutV3)); endDrag(); }}
                  onDragEnd={endDrag}
                >
                  <span className="s-widget-grip" aria-hidden="true">⠿</span>
                  <button
                    type="button"
                    className={on ? "s-widget-row is-on" : "s-widget-row"}
                    aria-pressed={on}
                    aria-label={catalogo
                      ? `${widget.label}: agregado, tocar para quitarlo de Hoy`
                      : `${widget.label}: ${on ? "visible, tocar para ocultar" : "oculto, tocar para mostrar"}`}
                    onClick={() => (on ? onQuitar(id) : onChange((current) => toggleHoyWidget(current, id)))}
                  >
                    <span className="s-widget-icon" style={{ "--s-acc": widget.accent }} aria-hidden="true"><NavIcon href={widget.icon} fallback="" /></span>
                    <span className="s-widget-row-text">
                      <span className="s-widget-row-label">{widget.label}</span>
                      <span className="s-widget-row-hint">{widget.hint}</span>
                    </span>
                    <span className="s-widget-row-state" aria-hidden="true">{catalogo ? "Quitar" : on ? "✓ Visible" : "Oculto"}</span>
                  </button>
                  <span className="s-widget-move">
                    <button
                      type="button"
                      className="s-widget-move-btn"
                      aria-label={`Subir ${widget.label}`}
                      disabled={index === 0}
                      onClick={() => onChange((current) => moveHoyWidget(current, id, -1, layoutV3))}
                    >↑</button>
                    <button
                      type="button"
                      className="s-widget-move-btn"
                      aria-label={`Bajar ${widget.label}`}
                      disabled={index === ids.length - 1}
                      onClick={() => onChange((current) => moveHoyWidget(current, id, 1, layoutV3))}
                    >↓</button>
                  </span>
                </li>
              );
            })}
          </ul>
          {disponibles.length ? (
            <>
              <header className="s-widgets-head is-catalogo">
                <h3 className="s-widgets-sub">Agregar widget</h3>
                <span className="s-widgets-count">{disponibles.length} disponibles</span>
              </header>
              <p className="s-hint">Tarjetas de otras pestañas. Solo muestran datos; cada número se cambia en su pestaña.</p>
              <ul className="s-widgets-list s-widgets-catalogo" aria-label="Widgets que puedes agregar">
                {disponibles.map((widget) => (
                  <li key={widget.id} data-mueve={`fila-${widget.id}`} className="s-widget-item">
                    <button
                      type="button"
                      className="s-widget-row"
                      aria-label={`Agregar ${widget.label} a Hoy`}
                      onClick={() => onChange((current) => toggleHoyWidget(current, widget.id))}
                    >
                      <span className="s-widget-icon" style={{ "--s-acc": widget.accent }} aria-hidden="true"><NavIcon href={widget.icon} fallback="" /></span>
                      <span className="s-widget-row-text">
                        <span className="s-widget-row-label">{widget.label}</span>
                        <span className="s-widget-row-hint">{widget.hint}</span>
                      </span>
                      <span className="s-widget-row-state" aria-hidden="true">+ Agregar</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {isHoyCustomized(prefs) ? (
            <button type="button" className="s-ghost s-widgets-reset" onClick={onReset}>
              Volver al diseño de siempre
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** Lo primero que viene en 7 días: un gasto planeado o un pago de deuda. */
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

export function WeekStrip({ week, onSelect, selected }) {
  return (
    <ol className="s-week" aria-label="Cierres de los últimos 7 días">
      {week.map((day) => (
        <li key={day.date} className={`s-day ${day.mood ? `is-${day.mood}` : day.closed ? "is-note" : ""}`}>
          {onSelect ? <button className="s-week-select" type="button" aria-pressed={day.date===selected} aria-label={`${shortDate(day.date)}: ${day.mood ? MOOD_LABEL[day.mood] : day.closed ? "con nota" : "sin cierre"}`} onClick={()=>onSelect(day.date)}>
            <span className="s-day-dot" aria-hidden="true" /><span className="s-day-letter">{weekdayLetter(day.date)}</span>
          </button> : <><span className="s-day-dot" aria-hidden="true" />
          <span className="s-day-letter">{weekdayLetter(day.date)}</span>
          <span className="sr-only">{shortDate(day.date)}: {day.mood ? MOOD_LABEL[day.mood] : day.closed ? "con nota" : "sin cierre"}</span></>}
        </li>
      ))}
    </ol>
  );
}

function Cierre({ state, save, initialDay = null }) {
  const journal = state.journal || { week: [], streak: 0, last30: {} };
  const options = cierreOpciones(journal.week, state.today);
  // PF-AUDIT-062: sin día escogido a mano, la propuesta sigue al reloj y
  // cambia sola al pasar el corte de las 5:00 AM.
  const [elegido, setElegido] = useState(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const day = cierreDiaPropuesto({ elegido, initialDay, today: state.today, now });
  const picked = options.find((option) => option.date === day) || options[0] || { date: state.today, closed: false };
  const dayEvidence = evidenciaCierre(state,picked.date);
  const changeDay = next => {
    if (next === picked.date) return;
    if (hasNavigationDrafts() && !window.confirm("Hay cambios sin guardar. ¿Cambiar de día y descartarlos?")) return;
    setElegido(next);
  };

  return (
    <div className="s-stack s-narrow s-cierre">
      <section className="s-card" aria-labelledby="s-cierre-title">
        <p className="s-eyebrow">1 min · opcional</p>
        <h2 id="s-cierre-title">¿Cómo fueron tus gastos{picked.date === state.today ? " hoy" : ""}?</h2>
        <label className="s-field" id={`cierre-${picked.date}`}>
          <span>Día del cierre</span>
          <select value={picked.date} onChange={(event) => changeDay(event.target.value)}>
            {options.map((option) => (
              <option key={option.date} value={option.date}>
                {option.label}{option.closed ? " · cerrado" : ""}
              </option>
            ))}
          </select>
        </label>
        {picked.date !== state.today && cierreDefault(state.today, now) === picked.date ? (
          <p className="s-muted">Antes de las {CORTE_HORA}:00 AM se propone el día anterior, por si cierras tu día después de medianoche.</p>
        ) : null}
        <CierreEvidencia key={picked.date} state={state} date={picked.date} />
        <CierreForm key={`${picked.date}-${picked.closed}`} date={picked.date} existing={picked.closed ? { mood: picked.mood, note: picked.note } : null} save={save} canConfirmNoSpend={dayEvidence.expense===0&&!dayEvidence.pending.length} />
      </section>

      <section className="s-card s-soft" aria-labelledby="s-track-title">
        <h2 id="s-track-title">Tu semana</h2>
        <WeekStrip week={journal.week} onSelect={changeDay} selected={picked.date} />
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

function CierreForm({ date, existing, save, canConfirmNoSpend }) {
  const [mood, setMood] = useState(existing?.mood || null);
  const [note, setNote] = useState(existing?.note || "");
  const [showNote, setShowNote] = useState(Boolean(existing?.note));
  const [editing, setEditing] = useState(!existing);
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  useDraftGuard(editing && (mood !== (existing?.mood || null) || note.trim() !== (existing?.note || "").trim()));

  const submit = async (event) => {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current=true;setBusy(true);
    try {
      await save(() => api.saveJournal({ date, mood, note }));
      setEditing(false);
    } catch {
      // save() enseña el error.
    } finally {
      busyRef.current=false;setBusy(false);
    }
  };

  const remove = async () => {
    if (busyRef.current || !window.confirm("¿Quitar este cierre del día?")) return;
    busyRef.current=true;setBusy(true);
    try {
      await save(() => api.deleteJournal(date));
    } catch {
      // save() enseña el error.
    } finally {
      busyRef.current=false;setBusy(false);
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
      {mood ? <p className="s-muted">{ {planeado:"Opcional: ¿qué decisión te ayudó hoy?",impulsivo:"Opcional: ¿qué estaba pasando antes de comprar?",ambos:"Opcional: ¿qué quieres repetir o cambiar mañana?"}[mood]}</p> : null}
      {canConfirmNoSpend?<button type="button" className="s-ghost" onClick={()=>{setShowNote(true);setNote(v=>v.includes("Confirmo que no gasté.")?v:(v.trim()?v.trim()+"\n":"")+"Confirmo que no gasté.");}}>Confirmar que no gasté (nota personal)</button>:null}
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

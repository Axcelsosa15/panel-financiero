import {useMaster,MasterPickers,tabOrder} from "../master/Master.jsx";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import LoadingSkeleton from "../LoadingSkeleton";
import ErrorBoundary from "../ErrorBoundary.jsx";
import NavIcon from "../NavIcon";
import DayClock, { DayNotice } from "../DayClock.jsx";
import Cheque from "./Cheque";
import Pasivos from "./Pasivos";
import Futuro from "./Futuro";
import GastoRapido, { borradorVigente } from "./GastoRapido";
import { useDialogFocusTrap } from "../master/useDialogFocusTrap.js";
import Hoy from "./Hoy";
import { DailyNoticeIsland } from "./DailyNoticeTray.jsx";
import Mas from "./Mas";
import MesPlan from "./MesPlan";
import { DiaPlan, SemanaPlan } from "./SemanaDia.jsx";
import Organizar from "./Organizar";
import PagosFijos from "./PagosFijos";
import PatrimonioEncabezado from "./PatrimonioEncabezado";
import CierresPatrimonio from "./CierresPatrimonio";
import Patrones from "./Patrones";
import Retos from "./Retos";
import PresupuestoCompleto from "./PresupuestoCompleto";
import Rutina from "./Rutina";
import Herramientas from "./Herramientas";
import Reglas from "./Reglas";
import FlujoDinero from "./FlujoDinero";
import { classicHref, fullPanelLogoHref } from "./links.js";
import { frameHref } from "./frameLinks.js";
import { useFrameLinks } from "./useFrameLinks.js";
import { useSalida } from "./useSalida.js";
import { useArrastreHoja } from "./useArrastreHoja.js";
import { FLOWS, FULL_VIEWS, IN_MAS, hrefOf, simpleRoute } from "./routes.js";
import Buscador, { useBuscadorAtajo } from "./Buscador.jsx";
import { longDate } from "./simpleModel.js";
import { contadoresPestanas } from "./contadores.js";
import { prefillDeEnlace } from "./buscadorAcciones.js";
import { cuentaDeCategoria } from "./topes.js";
import Avisos from "../Avisos.jsx";
import Gota from "../Gota.jsx";
import { TabOrderEditor, useActiveTabVisibility, useTabOrder } from "./TabOrderEditor.jsx";
import VidrioAjuste from "./VidrioAjuste.jsx";
import { Relieve, RelieveAjuste } from "./Relieve.jsx";
import { guardarRelieve, relieveActivo } from "./relieve.js";
import { routeLabel, sessionTabs } from "./navMemory.js";
import AvisoEleccion from "../sync/AvisoEleccion.jsx";
import AvisoChoques from "../sync/AvisoChoques.jsx";
import CopiaDanada from "../CopiaDanada.jsx";
import { isClientStore } from "../api.js";
import useSyncStatus, { syncLabel } from "../sync/useSyncStatus.js";
import "./simple.css";
import "./pfinance-v3.css";
import "./aspecto.css";
import "./quickSheet.css";
import "./mode-navigation.css";
import "./acabado.css";

/** Deudas solo tiene una pestaña nativa: las otras dos envuelven páginas viejas. */
function DeudasPage({ state, save }) {
  return <PagosFijos state={state} save={save} />;
}

/** Hoy reparte sus pestañas nuevas aquí para no crecer Hoy.jsx. */
function HoyPage({ tab, state, save, onQuickAdd, layoutV3 }) {
  if (tab === "patrones") return <Patrones state={state} />;
  if (tab === "retos") return <Retos state={state} save={save} onQuickAdd={onQuickAdd} />;
  return <Hoy tab={tab} state={state} save={save} onQuickAdd={onQuickAdd} layoutV3={layoutV3} />;
}

const PAGES = { hoy: HoyPage, plan: Organizar, deudas: DeudasPage, metas: Futuro };

/**
 * En el teléfono, Patrimonio y Herramientas viven en «Más» (IN_MAS).
 * Barra de abajo: Hoy · Presupuesto · [+] · Deudas · Metas · Más. El orden de
 * las columnas lo pone simple.css; aquí solo sale qué flujos van.
 */
const BOTTOM = FLOWS.map((flow) => flow.id).filter((id) => !IN_MAS.includes(id));

// Mismos enlaces y memoria de pestañas del marco: solo cambia el icono.
const FLOW_GLYPHS = { hoy: "/hoy", plan: "/presupuesto", deudas: "/deudas", metas: "/etapas", patrimonio: "/balance", herramientas: "/ajustes" };
function FlowGlyph({ id }) {
  if (id === "mas") return <svg className="s-flow-glyph" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>;
  return <span className="s-flow-glyph" aria-hidden="true"><NavIcon href={FLOW_GLYPHS[id]} fallback="" /></span>;
}


/**
 * Modo simple: 6 flujos (Hoy, Presupuesto, Deudas, Metas, Patrimonio,
 * Herramientas) y «Más». Presupuesto conserva el id «plan» y sus rutas /plan/*.
 * Usa el mismo estado y el mismo save() que el panel completo, así que todo lo
 * que se anota aquí aparece allá y al revés.
 *
 * `legacy` es una página del panel completo ya armada por App (Mes, Pasivos,
 * Cuentas…) para las pestañas que la envuelven.
 */
export default function SimpleApp({
  state,
  save,
  route,
  historyBack = null,
  borradorRapido,
  legacy,
  error,
  onDismissError,
  undoInfo,
  runUndo,
  dismissUndo,
  loadError,
  onRetry,
  onDownloadBackup,
  onPageReady,
  day = null,
}) {
  const current = simpleRoute(route);
  const master=useMaster();
  const sync = useSyncStatus();
  const syncText = syncLabel(sync);
  const [sheetOpen, setSheetOpen] = useState(false);
  // A confirmed save is kept through the closing sheet, then announced.
  const [savedNote, setSavedNote] = useState("");
  const [sheetDirection, setSheetDirection] = useState("variable");
  const layoutV3=master.daily;
  const [compact, setCompact] = useState(() => { try { return localStorage.getItem("panel-financiero-simple-density") !== "original"; } catch { return true; } });
  function toggleDensity() {
    setCompact(value => { const next = !value; try { localStorage.setItem("panel-financiero-simple-density", next ? "compact" : "original"); } catch { /* Sin almacenamiento: la preferencia dura solo esta visita. */ } return next; });
  }
  const [relieve, setRelieve] = useState(relieveActivo);
  const [relieveDisponible, setRelieveDisponible] = useState(null);
  const elegirRelieve = (valor) => { guardarRelieve(valor); setRelieve(valor); };
  // Cada apertura es una hoja nueva, también si la anterior aún va saliendo.
  const [sheetKey, setSheetKey] = useState(0);
  // prefill: lo que el + trae escrito, cuando viene de una acción del buscador.
  const [sheetPrefill, setSheetPrefill] = useState(null);
  const openQuick = useCallback((direction = "variable", prefill = null) => {
    // A bare /anotar link is the normal capture access, not a new draft.
    const explicit = prefill && (prefill.amount || prefill.category || prefill.notes || prefill.direction !== "variable");
    if (!explicit) prefill = null;
    const retained = prefill && borradorRapido?.active && borradorRapido.isCurrent()
      ? borradorVigente(state, borradorRapido.current) : null;
    if (retained) {
      const sameCategory = retained.category?.group === prefill.category?.group && retained.category?.name === prefill.category?.name;
      const linkedAccount = prefill.category ? cuentaDeCategoria(state, prefill.category.group, prefill.category.name) : null;
      // Compatible selections (e.g. category, with amount still empty) can
      // continue with the shortcut. Never combine a new amount/category with
      // an unrelated old date, account, note or movement direction silently.
      const conflict = (retained.amount && retained.amount !== prefill.amount)
        || (retained.category && !sameCategory) || (retained.categoryManual && !retained.category && prefill.category)
        || (retained.notes?.trim() && retained.notes !== prefill.notes)
        || retained.fechaTocada || retained.account?.newAccount
        || (retained.account?.accountId && String(retained.account.accountId) !== String(linkedAccount ?? ""))
        || retained.method?.trim() || retained.planned || retained.mood != null
        || retained.direction !== prefill.direction;
      if (conflict && !window.confirm("Hay un gasto rápido sin guardar. ¿Descartarlo y abrir los datos de este atajo?")) {
        // Cancel keeps the existing draft and its original access intact.
        return;
      }
    }
    // A genuinely new capture supersedes the previous success message.
    setSavedNote("");
    setSheetDirection(direction); setSheetPrefill(prefill); setSheetKey((n) => n + 1); setSheetOpen(true);
  }, [state, borradorRapido]);
  const hoja = useSalida(sheetOpen);
  // La pestaña Anotar no pinta el formulario en la página: abre esta misma
  // hoja sobre Hoy, y al cerrarla la ruta vuelve a #/hoy.
  const enAnotar = current?.tab?.id === "anotar";
  const hojaDeRuta = useRef(false);
  const notaTrasRuta = useRef("");
  function closeSheet() {
    setSheetOpen(false);
  }
  // Un doble toque en «Guardar» guarda una vez y cierra la hoja; el segundo
  // toque caía en el + de abajo y abría otra hoja vacía. Tras guardar, el +
  // y el botón de arriba ignoran ese segundo toque del mismo gesto: un clic
  // doble (detail > 1) o un toque con el dedo en los 400 ms siguientes.
  // Safari (iPhone) no dice en el clic si vino del dedo: se recuerda el
  // último toque en el botón (touchstart o pointerdown táctil) y se usa eso.
  const guardadoEn = useRef(null);
  const tocadoEn = useRef(null);
  const marcarToque = (event) => {
    if (event?.type === "touchstart" || event?.pointerType === "touch") tocadoEn.current = performance.now();
  };
  const abrirDesdeBoton = (event) => {
    if (guardadoEn.current != null) {
      const ahora = performance.now();
      const reciente = ahora - guardadoEn.current < 400;
      const conDedo = event?.nativeEvent?.pointerType === "touch"
        || (tocadoEn.current != null && tocadoEn.current >= guardadoEn.current && ahora - tocadoEn.current < 1000);
      if (event?.detail > 1 || (reciente && conDedo)) return;
    }
    openQuick();
  };
  // «#/anotar?monto=12…» (atajo del iPhone): se guarda lo que trae el enlace y
  // se pasa a #/hoy con replace (Atrás no vuelve a abrirlo); el + se abre al
  // llegar a Hoy, después del efecto que cierra la hoja en cada cambio de ruta.
  const enlacePendiente = useRef(null);
  const enlaceAbierto = useRef(null);
  useEffect(() => {
    if (!String(route || "").startsWith("/anotar")) {
      enlaceAbierto.current = null;
      return;
    }
    if (!state || enlaceAbierto.current === route) return;
    const prefill = prefillDeEnlace(route, state);
    if (!prefill) return;
    enlaceAbierto.current = route;
    enlacePendiente.current = prefill;
    window.location.replace(`${window.location.pathname}${window.location.search}#/hoy`);
  }, [route, state]);
  const [searchOpen, setSearchOpen] = useState(false);
  useBuscadorAtajo(setSearchOpen);
  const [sheetDirty, setSheetDirty] = useState(false);
  const tabsRef = useRef(null);
  // Los enlaces de toda pieza vieja del marco (la página envuelta y las
  // incrustadas dentro de páginas nuevas, como el calendario de Mes) se
  // reescriben a su pestaña nueva AL PINTAR, no al pulsar: así ⌘+clic, clic
  // central y «abrir en pestaña nueva» tampoco expulsan al panel clásico.
  // Va en la raíz del marco porque las piezas incrustadas no tenían red alguna.
  const frameRef = useRef(null);

  useEffect(() => {
    setSheetOpen(false);
    hojaDeRuta.current = false;
    setSavedNote("");
    // La nota «Guardado…» de la hoja abierta desde Anotar se pide al
    // volver a #/hoy: se repone aquí, tras limpiar la de la ruta vieja.
    if (notaTrasRuta.current) {
      const text = notaTrasRuta.current;
      notaTrasRuta.current = "";
      setSavedNote(text);
    }
  }, [route]);

  // Va después del efecto de arriba a propósito: en el mismo cambio de ruta,
  // primero se cierra la hoja de la ruta vieja y luego se abre la del enlace.
  useEffect(() => {
    const prefill = enlacePendiente.current;
    if (!prefill || String(route || "").startsWith("/anotar")) return;
    enlacePendiente.current = null;
    openQuick("variable", prefill);
  }, [route, openQuick]);

  // Entrar en la pestaña Anotar abre la hoja sobre Hoy (detrás va Resumen,
  // no el formulario en línea). También va después del efecto que cierra
  // la hoja en cada cambio de ruta, por el mismo motivo.
  useEffect(() => {
    if (!enAnotar || !state || hoja.montada) return;
    if (hojaDeRuta.current) {
      // El formulario libera el bloqueo de navegación al desmontarse.
      window.location.hash = "#/hoy";
      return;
    }
    hojaDeRuta.current = true;
    openQuick("variable");
  }, [enAnotar, state, hoja.montada, openQuick]);

  useLayoutEffect(() => {
    setSheetOpen(false);
    setSheetDirty(false);
    setSavedNote("");
  }, [borradorRapido]);

  useEffect(() => {
    if (!sheetOpen) setSheetDirty(false);
  }, [sheetOpen]);

  useFrameLinks(frameRef, route);

  // Cada flujo recuerda su última pestaña (Plan → vuelve a la semana que tenías abierta).
  useEffect(() => {
    sessionTabs.remember(route);
  }, [route]);

  const flow = current?.flow || null;
  // Cuánto espera en Pendientes y Pagos fijos, a la vista en su pestaña.
  const contadores = useMemo(() => contadoresPestanas(state), [state]);
  const defaultTabs = !flow ? [] : layoutV3
    ? flow.tabs.slice().sort((a,b)=>{
      const order=tabOrder[flow.id] || [];
      const ia=order.indexOf(a.id),ib=order.indexOf(b.id);
      return (ia<0?Infinity:ia)-(ib<0?Infinity:ib);
    })
    : flow.tabs;
  const tabsPreference = useTabOrder({ draftScope: borradorRapido?.scope, section: flow?.id || "", tabs: defaultTabs });
  const visibleTabs = tabsPreference.orderedTabs;
  useActiveTabVisibility(tabsRef, current?.tab?.id, JSON.stringify([tabsPreference.order, route, layoutV3, compact]));
  const onMas = current?.page === "mas";
  const Page = flow ? PAGES[flow.id] : null;
  const title = flow ? flow.label : "Más";
  const fullView = !current?.legacy && flow && current.tab
    ? FULL_VIEWS.find((view) => view.flow === flow.id && view.tab === current.tab.id)
    : null;

  // Transición: entre pestañas del mismo flujo la página entra de lado (según
  // hacia dónde está la pestaña); al cambiar de flujo, sube suave.
  const motion = useRef({ page: null, flow: null, index: -1, dir: "up" });
  const pageKey = current?.page || "none";
  if (motion.current.page !== pageKey) {
    const index = flow && current?.tab ? visibleTabs.findIndex((tab) => tab.id === current.tab.id) : -1;
    const sameFlow = flow && motion.current.flow === flow.id && motion.current.index >= 0 && index >= 0;
    const dir = motion.current.page == null ? "none" : sameFlow ? (index > motion.current.index ? "left" : "right") : "up";
    motion.current = { page: pageKey, flow: flow?.id || null, index, dir };
  }

  // «← Volver a…»: la pantalla de la que llegaste, si era del diseño nuevo y no
  // está ya a la vista en la barra de pestañas (otro flujo, una semana, un día…).
  // Cuando se pinta, las vistas completas no ponen su propio «← Volver a {pestaña}»:
  // eran dos enlaces de volver apilados, y la pestaña ya está marcada en la barra.
  const previous = historyBack?.path || null;
  const previousLabel = previous ? routeLabel(previous) : null;
  const fullBack = current?.full ? current.tab.path : null;
  const showBack = Boolean(
    previousLabel
    && previous !== (route || "").replace(/\/+$/, "")
    && previous !== fullBack
    // Una pestaña del mismo flujo ya está a un toque en la barra de pestañas.
    && !(flow && flow.tabs.some((tab) => tab.path === previous)),
  );

  function goBack(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // El enlace anuncia una pantalla, no un ancla intermedia de la misma
    // pantalla. Traversal keeps both Back/Forward and its reading position.
    if (historyBack?.delta < 0) {
      event.preventDefault();
      window.history.go(historyBack.delta);
    }
  }

  /**
   * Red de seguridad por si un enlace se pinta antes de que lo reescriba
   * `useFrameLinks` (navegador sin MutationObserver). Con el href ya corregido
   * esto no hace nada: `frameHref` devuelve null cuando no hay que tocarlo.
   */
  function keepInFrame(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.("a[href^='#/']");
    const mapped = frameHref(link);
    if (!mapped) return;
    event.preventDefault();
    window.location.hash = mapped.slice(1);
  }

  let body = null;
  let awaitsLegacy = false;
  if (onMas) body = <Mas />;
  else if (current?.tab?.id === "cuentas" && current.legacy === "/cuentas") {
    awaitsLegacy = true;
    // Patrimonio › Cuentas (fase 3): tarjetas de patrimonio arriba y la página de siempre debajo, sin cambios.
    body = (
      <div className="s-stack">
        {state ? <PatrimonioEncabezado state={state} /> : null}
        {state ? <CierresPatrimonio state={state} save={save} /> : null}
        <div className="s-legacy">
          {current.full && !showBack ? (
            <a className="s-link s-legacy-back" href={hrefOf(current.tab.path)}>← Volver a {current.tab.label}</a>
          ) : null}
          {legacy}
        </div>
      </div>
    );
  }
  else if (current?.tab?.id === "mes" && /^\/mes(\/\d+)?$/.test(current.legacy || "")) {
    // Mes, Semana y Día reconstruidos: nativos del diseño nuevo.
    body = state ? <MesPlan state={state} save={save} route={current.legacy} /> : null;
  } else if (current?.tab?.id === "mes" && /^\/mes\/\d+\/semana\/\d+$/.test(current.legacy || "")) {
    body = state ? <SemanaPlan key={current.legacy} state={state} save={save} route={current.legacy} /> : null;
  } else if (current?.tab?.id === "mes" && /^\/mes\/\d+\/dia\/\d{4}-\d{2}-\d{2}$/.test(current.legacy || "")) {
    body = state ? <DiaPlan key={current.legacy} state={state} save={save} route={current.legacy} /> : null;
  } else if (current?.tab?.id === "cheque" && current.legacy === "/cheque") {
    body = state ? <Cheque state={state} save={save} /> : null;
  } else if (current?.full?.tab === "presupuesto" && /^\/presupuesto(\/[1-4])?$/.test(current.legacy || "")) {
    body = state ? <PresupuestoCompleto key={current.legacy} state={state} save={save} route={current.legacy} volver={!showBack} /> : null;
  } else if (current?.tab?.id === "pasivos" && current.legacy === "/deudas") {
    // Pasivos nativo: héroe, qué pagar primero, acreedores y pagos sueltos. La página vieja sigue en «Vista clásica».
    body = state ? <Pasivos state={state} save={save} /> : null;
  } else if (current?.legacy) {
    awaitsLegacy = true;
    body = (
      <div className="s-legacy">
        {current.full && !showBack ? (
          <a className="s-link s-legacy-back" href={hrefOf(current.tab.path)}>← Volver a {current.tab.label}</a>
        ) : null}
        {legacy}
      </div>
    );
  } else if (current?.tab?.id === "rutina") body = <Rutina />;
  else if (current?.tab?.id === "todas") body = <Herramientas state={state} />;
  else if (current?.tab?.id === "reglas") body = state ? <Reglas state={state} save={save} /> : null;
  else if (current?.tab?.id === "flujo") body = state ? <FlujoDinero state={state} /> : null;
  // En Anotar, detrás de la hoja va Resumen: el formulario vive en la hoja.
  else if (Page) body = <Page tab={enAnotar ? "resumen" : current.tab.id} state={state} save={save} onQuickAdd={openQuick} layoutV3={layoutV3} />;

  // Some daily routes have a legacy mapping but render a native component.
  // Readiness belongs to the actual branch, not the navigation metadata.
  const hasState=Boolean(state);
  useLayoutEffect(()=>{
    if(hasState&&!awaitsLegacy) onPageReady?.(route);
  },[hasState,awaitsLegacy,route,onPageReady]);

  return (
    <div className={`simple${layoutV3 ? ` s-v3-layout pf-master-design ${compact ? "s-v3-compact" : "s-v3-original"}` : ""}`} ref={frameRef} onClick={keepInFrame}>
      {relieve ? <Relieve onDisponible={setRelieveDisponible} /> : null}
      <header className="s-top">
        <div className="s-top-inner">
          <a className="s-logo" href={hrefOf("/hoy")} aria-label="Inicio: Hoy">P.</a>
          {layoutV3 ? <span className="s-v3-brand-copy" aria-hidden="true"><strong>Modo diario</strong><small>Control financiero semanal</small></span> : null}
          {state?<DailyNoticeIsland state={state} route={route} quietPreview={hoja.montada||Boolean(savedNote)}/>:null}
          <nav className="s-flows s-flows-top" aria-label="Flujos">
            {layoutV3 ? <><a className="s-v3-rail-brand s-mode-switch" href={fullPanelLogoHref(current, master.actualPowerhouse)} data-salir-del-marco="" aria-label="P. Finance: abrir Panel completo" title="Abrir Panel completo"><span className="s-v3-mark" aria-hidden="true">P.</span><span><strong>P. Finance</strong><small>Panel completo</small></span></a>
            <span className="s-v3-rail-caption" aria-hidden="true">Panel</span></> : null}
            {FLOWS.filter((item) => item.id !== "herramientas").map((item) => (
              <a
                key={item.id}
                href={hrefOf(sessionTabs.pathFor(item, flow?.id || null))}
                aria-current={flow?.id === item.id ? "page" : undefined}
              >
                {layoutV3 ? <FlowGlyph id={item.id} /> : null}
                <span>{item.label}</span>
              </a>
            ))}
            <a href={hrefOf("/mas")} aria-current={onMas || flow?.id === "herramientas" ? "page" : undefined}>{layoutV3 ? <FlowGlyph id="mas" /> : null}<span>Más</span></a>
            <Gota activa={flow?.id || route} />
          </nav>
          {state ? (
            <DayClock today={state.today} switching={Boolean(day?.switching)} onMidnight={day?.check} variant="simple" />
          ) : null}
          {layoutV3 ? <button type="button" className="s-v3-density" aria-pressed={compact} aria-label={compact ? "Densidad: vista original" : "Densidad: vista compacta"} onClick={toggleDensity}>{compact ? "Compacta" : "Original"}<span aria-hidden="true">⌄</span></button> : null}
          <button type="button" className="s-icon s-search-btn" onClick={() => setSearchOpen(true)} aria-label="Buscar en el panel" title="Buscar (Ctrl+K)">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
          </button>
          <button type="button" className="s-primary s-quick-btn" onClick={abrirDesdeBoton} onTouchStart={marcarToque} onPointerDown={marcarToque} disabled={!state}>
            + Gasto rápido
          </button>
        </div>
      </header>

      <div className="s-main app-main" aria-busy={state || loadError ? undefined : "true"}>
        <div className="s-page-head">
          <div>
            <p className="s-eyebrow">{state ? longDate(state.today) : "\u00a0"}</p>
            <h1>{title}</h1>
          </div>
          {flow ? (
            <nav className="s-seg s-subtabs pf-ordered-tabs" aria-label={`Pestañas de ${flow.label}`} ref={tabsRef}>
              {visibleTabs.map((tab) => (
                <a
                  key={tab.id}
                  href={hrefOf(tab.path)}
                  className={current.tab?.id === tab.id ? "is-on" : ""}
                  aria-current={current.tab?.id === tab.id ? "page" : undefined}
                  aria-describedby={contadores[tab.id] ? `s-contador-${tab.id}` : undefined}
                >
                  {tab.label}
                  {contadores[tab.id] ? (
                    <>
                      {" "}<span className="s-badge" aria-hidden="true">{contadores[tab.id].n}</span>
                      {/* Oculto: solo lo lee aria-describedby, así el nombre de la pestaña sigue siendo «Pendientes». */}
                      <span hidden id={`s-contador-${tab.id}`}>{contadores[tab.id].texto}</span>
                    </>
                  ) : null}
                </a>
              ))}
              <Gota activa={current.tab?.id} />
            </nav>
          ) : null}
        </div>
        <DayNotice day={day?.notice} onDismiss={day?.dismiss} variant="simple" waiting={Boolean(day?.waiting)} />

        {onMas ? null : <AvisoEleccion />}
        {isClientStore ? <AvisoChoques state={state} save={save} /> : null}
        <Avisos error={error} onCloseError={onDismissError} saved={hoja.montada ? "" : savedNote} onCloseSaved={() => setSavedNote("")}
          undo={undoInfo} onUndo={runUndo} onDismissUndo={dismissUndo} />

        {!state && loadError ? (
          <section className="s-card" role="alert">
            <h2>No se pudo cargar el panel</h2>
            <p className="s-muted">{loadError}</p>
            <p className="s-muted">Tus datos no se borraron: siguen guardados en este navegador o en el servidor.</p>
            <div className="s-actions-inline">
              <button type="button" className="s-primary" onClick={onRetry}>Reintentar</button>
              <CopiaDanada className="s-ghost" />
            </div>
          </section>
        ) : null}

        {!state && !loadError ? <LoadingSkeleton /> : null}

        {showBack ? (
          <p className="s-trail">
            <a className="s-trail-back" href={historyBack.hash} onClick={goBack}>
              <span aria-hidden="true">←</span> Volver a {previousLabel}
            </a>
          </p>
        ) : null}

        {layoutV3&&current?.tab?.id==="resumen"&&state&&!state.accounts?.rows?.length&&!state.debts?.rows?.length&&!(state.ledger||[]).some(m=>m.transactions?.length)?<section className="s-card pf-first-use"><div><p className="s-eyebrow">Primer uso · opcional</p><h2>Prepara tu primera semana</h2><p className="s-muted">Empieza con tus saldos y obligaciones. El margen se calculará cuando tengas datos.</p></div><nav aria-label="Primeros pasos"><a href="#/patrimonio"><b>01</b>Agregar cuenta</a><a href="#/plan/presupuesto"><b>02</b>Configurar límites</a><a href="#/plan/cheque"><b>03</b>Planificar cheque</a><a href="#/hoy/anotar"><b>04</b>Anotar primer movimiento</a></nav><a className="s-link" href="#/herramientas/guia#importar">O importar un respaldo de ejemplo →</a></section>:null}
        {state || onMas ? (
          <div className={`s-view is-${motion.current.dir}`} key={pageKey}>
            <ErrorBoundary screen hasPageHeading route={route} onPageReady={onPageReady}>
            {body}
            {/* Un solo aspecto (25 dic): el diseño nuevo manda. Los demás aspectos siguen,
                juntos al final de Ajustes, sin borrarse. */}
            {current?.tab?.id === "ajustes" ? (
              <section className="s-clasico" aria-labelledby="s-clasico-title">
                <header className="s-card s-clasico-head">
                  <p className="s-eyebrow">Apariencia</p>
                  <h2 id="s-clasico-title">Clásico: otros aspectos</h2>
                  <p className="s-hint">El panel usa un solo aspecto: este diseño. Aquí quedan los demás por si quieres probarlos en este dispositivo. No cambian tus datos ni tus pestañas.</p>
                </header>
                <MasterPickers simple />
                <VidrioAjuste />
                <RelieveAjuste activo={relieve} disponible={relieveDisponible} onElegir={elegirRelieve} />
              </section>
            ) : null}
            </ErrorBoundary>
          </div>
        ) : null}

        {state && fullView ? (
          <p className="s-full-link">
            <a className="s-link" href={hrefOf(fullView.path)}>Ver {fullView.label.toLowerCase()} →</a>
          </p>
        ) : null}

        {flow ? <div className="pf-flow-order"><TabOrderEditor preference={tabsPreference} activeId={current.tab?.id} label={flow.label} /></div> : null}

        <footer className="s-foot">
          <a href={hrefOf("/rutina")} aria-current={current?.tab?.id === "rutina" ? "page" : undefined}>Tu rutina</a>
          <span aria-hidden="true">·</span>
          <a href={classicHref(current)} data-salir-del-marco="" title="Sale del diseño nuevo y abre esta misma página en el panel completo, con su menú lateral">Panel completo →</a>
          {syncText ? (
            <>
              <span aria-hidden="true">·</span>
              <a href={hrefOf("/mas")} className={`s-sync-chip is-${sync.state}`}>{syncText}</a>
            </>
          ) : null}
        </footer>
      </div>

      <nav className="s-flows s-flows-bottom" aria-label="Flujos (abajo)">
        {FLOWS.filter((item) => BOTTOM.includes(item.id)).map((item) => (
          <a
            key={item.id}
            href={hrefOf(sessionTabs.pathFor(item, flow?.id || null))}
            aria-current={flow?.id === item.id ? "page" : undefined}
          >
            <span className="s-flow-dot" aria-hidden="true" />
            <FlowGlyph id={item.id} />
            <span className="s-flow-label">{item.label}</span>
          </a>
        ))}
        <a href={hrefOf("/mas")} aria-current={onMas || IN_MAS.includes(flow?.id) ? "page" : undefined}>
          <span className="s-flow-dot" aria-hidden="true" />
          <FlowGlyph id="mas" />
          <span className="s-flow-label">Más</span>
        </a>
        <button type="button" className="s-bottom-add" onClick={abrirDesdeBoton} onTouchStart={marcarToque} onPointerDown={marcarToque} disabled={!state} aria-label="Gasto rápido">
          +
        </button>
        <Gota activa={flow?.id || route} />
      </nav>

      {searchOpen ? <Buscador onClose={() => setSearchOpen(false)} state={state} onAccion={state ? (prefill) => openQuick(prefill.direction, prefill) : null} onDownloadBackup={onDownloadBackup} /> : null}

      {hoja.montada && state ? (
        <QuickSheet key={`${borradorRapido?.scope ?? "unscoped"}:${sheetKey}`} saliendo={hoja.saliendo} onClose={closeSheet} keepOnBackdrop={sheetDirty}>
          <GastoRapido
            state={state}
            save={save}
            autoFocus
            initialDirection={sheetDirection}
            prefill={sheetPrefill}
            borrador={borradorRapido}
            onDirtyChange={setSheetDirty}
            onSaved={(_body, text) => {
              if (borradorRapido && (!borradorRapido.active || (borradorRapido.scope && !borradorRapido.isCurrent()))) return;
              const deRuta = hojaDeRuta.current;
              guardadoEn.current = performance.now();
              closeSheet();
              if (text) {
                // Desde Anotar, la nota se muestra ya en Hoy, tras la ruta.
                if (deRuta) notaTrasRuta.current = text;
                else setSavedNote(text);
              }
            }}
          />
        </QuickSheet>
      ) : null}
    </div>
  );
}

function QuickSheet({ onClose, children, keepOnBackdrop = false, saliendo = false }) {
  const ref = useRef(null);
  // Se toma al crear la hoja: después el foco ya está en el monto.
  const [antes] = useState(() => document.activeElement);
  useDialogFocusTrap(!saliendo, ref, { onEscape: onClose, returnFocus: antes });
  useArrastreHoja(ref, onClose, !saliendo);
  // React 18: keep the last animation frame visible, but make the closing
  // editor unavailable to keyboard focus and assistive technologies.
  useLayoutEffect(() => {
    if (ref.current) ref.current.inert = saliendo;
  }, [saliendo]);

  return (
    <div
      className={`s-sheet-backdrop${saliendo ? " is-saliendo" : ""}`}
      onMouseDown={(event) => {
        // Con un monto o una nota escritos, un toque fuera no cierra: se
        // cierra con × o Escape, y lo escrito te espera al volver a abrir.
        if (event.target === event.currentTarget && !keepOnBackdrop) onClose();
      }}
    >
      <div className="s-sheet s-sheet-quick" role="dialog" aria-modal={saliendo ? undefined : true} aria-labelledby="s-sheet-title" ref={ref}>
        <header className="s-card-head">
          <h2 id="s-sheet-title">Gasto rápido</h2>
          <button type="button" className="s-icon" onClick={onClose} aria-label="Cerrar">×</button>
        </header>
        {children}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, isClientStore } from "./api";
import { SYNC_EVENT, getConfig as getSyncConfig, start as startSync } from "./sync/cloud.js";
import LoginPage from "./sync/LoginPage.jsx";
import useSyncStatus from "./sync/useSyncStatus.js";
import { NAV_GROUPS, activeNavLabel } from "./navGroups";
import {
  applyNavPrefs,
  loadNavPrefs,
  moveNavLink,
  saveNavPrefs,
  toggleNavHidden,
} from "./navPrefs";
import { applyPaletteFromPrefs } from "./colorPalettes";
import {
  loadUiPrefs,
  saveUiPrefs,
  toggleDensity,
  toggleShellCollapsed,
  toggleSideCollapsed,
} from "./uiPrefs";
import CommandPalette from "./CommandPalette";
import LoadingSkeleton from "./LoadingSkeleton";
import QuickAddFab from "./QuickAddFab";
import SidePanel from "./SidePanel";
import { sideCollapsedWrapClass } from "./sidePanelMode";
import TopShell from "./TopShell";
import { DayNotice } from "./DayClock.jsx";
import { useDayRollover } from "./useDayRollover.js";
import { useMobileDrawer } from "./useMobileDrawer";
import { useShellOffset } from "./useShellOffset";
import Resumen from "./pages/Resumen";
import Detalle from "./pages/Detalle";
import Mes from "./pages/Mes";
import Semana from "./pages/Semana";
import Dia from "./pages/Dia";
import Deudas from "./pages/Deudas";
import Paycheck from "./pages/Paycheck";
import Presupuesto from "./pages/Presupuesto";
import Categorias from "./pages/Categorias";
import Proximos from "./pages/Proximos";
import FinancialMap from "./pages/FinancialMap";
import Simulador from "./pages/Simulador";
import Anual from "./pages/Anual";
import Ayuda from "./pages/Ayuda";
import Ajustes from "./pages/Ajustes";
import Cuentas from "./pages/Cuentas";
import PropFirms from "./pages/PropFirms";
import Equity from "./pages/Equity";
import Balance from "./pages/Balance";
import Etapas from "./pages/Etapas";
import SimpleApp from "./simple/SimpleApp";
import { isSimpleRoute, renamedPath, simpleRoute } from "./simple/routes.js";
import { sessionTrail } from "./simple/navMemory.js";

import { parseHashRoute } from "./hashRoute";
import { isStatePayload } from "./statePayload";

function readHashParts() {
  return parseHashRoute(window.location.hash.replace(/^#/, "") || "/");
}

/**
 * Path + section anchor from the location hash.
 * Scroll is owned by App after data-backed pages render (not here).
 */
function useRoute() {
  const initial = readHashParts();
  const [route, setRoute] = useState(() => {
    if (initial.path.startsWith("/inversiones")) {
      window.location.replace(`${window.location.pathname}${window.location.search}#/equity`);
      return "/equity";
    }
    return initial.path;
  });
  const [anchor, setAnchor] = useState(() => (
    initial.path.startsWith("/inversiones") ? "" : initial.anchor
  ));

  useEffect(() => {
    // El rastro (navMemory) sabe si se volvió atrás, para devolver el scroll.
    let shown = initial.path;
    sessionTrail.note(shown);
    const onChange = () => {
      const { path, anchor: nextAnchor } = readHashParts();
      if (path !== shown) {
        sessionTrail.saveScroll(shown, window.scrollY);
        sessionTrail.note(path);
        shown = path;
      }
      if (path.startsWith("/inversiones")) {
        window.location.replace(`${window.location.pathname}${window.location.search}#/equity`);
        setRoute("/equity");
        setAnchor("");
        return;
      }
      setRoute(path);
      setAnchor(nextAnchor);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return { route, anchor };
}

/** Rutas que el panel sabe servir. Lo que no case es un hash escrito a mano. */
export function isKnownRoute(route) {
  return pageFor(route, { strict: true }) != null;
}

function pageFor(route, { strict = false } = {}) {
  if (route === "/panorama") return Resumen;
  if (route === "/etapas") return Etapas;
  if (route.startsWith("/balance")) return Balance;
  if (route.startsWith("/detalle")) return Detalle;
  if (/^\/mes\/\d+\/semana\/\d+/.test(route)) return Semana;
  if (/^\/mes\/\d+\/dia\//.test(route)) return Dia;
  if (route.startsWith("/mes")) return Mes;
  if (route.startsWith("/cuentas")) return Cuentas;
  if (route.startsWith("/equity") || route.startsWith("/inversiones")) return Equity;
  if (route.startsWith("/prop-firms")) return PropFirms;
  if (route.startsWith("/deudas")) return Deudas;
  if (route === "/cheque") return Paycheck;
  if (route.startsWith("/presupuesto")) return Presupuesto;
  if (route.startsWith("/categorias")) return Categorias;
  if (route.startsWith("/proximos")) return Proximos;
  if (route === "/mapa-financiero") return FinancialMap;
  if (route.startsWith("/simulador")) return Simulador;
  if (route.startsWith("/anual")) return Anual;
  if (route.startsWith("/ajustes")) return Ajustes;
  if (route.startsWith("/ayuda")) return Ayuda;
  return strict ? null : Resumen;
}

function isTypingTarget(target) {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("[contenteditable='true']"));
}

export default function App() {
  const { route, anchor } = useRoute();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [navPrefs, setNavPrefs] = useState(() => loadNavPrefs());
  const [uiPrefs, setUiPrefs] = useState(() => loadUiPrefs());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [payment,setPayment] = useState(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const {
    open: navOpen,
    mobileDrawer,
    openDrawer,
    closeDrawer,
    toggleDrawer,
  } = useMobileDrawer({ route, anchor });

  const reload = useCallback(async () => {
    setState(await api.state());
  }, []);

  // A las 12:00 AM el panel pasa solo al día nuevo y avisa (reloj de arriba).
  const day = useDayRollover(state?.today || null, reload);

  // La primera carga puede fallar (API caída, almacenamiento del navegador ilegible).
  // Antes quedaba el esqueleto para siempre; ahora el fallo se puede reintentar.
  const loadInitial = useCallback(() => {
    setLoadError("");
    reload().catch((failure) => setLoadError(failure.message || "No se pudo cargar el panel"));
  }, [reload]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Sincronización (solo versión del navegador): al llegar datos de la nube, recargar.
  useEffect(() => {
    if (!isClientStore) return undefined;
    const onSynced = () => { reload().catch(() => {}); };
    window.addEventListener(SYNC_EVENT, onSynced);
    startSync().catch(() => {});
    return () => window.removeEventListener(SYNC_EVENT, onSynced);
  }, [reload]);

  // New pages start at the top; section links retain their own anchor behavior.
  // Al volver atrás, la página vuelve a donde la dejaste (cuando ya hay datos que pintar).
  useEffect(() => {
    if (anchor) return undefined;
    const saved = sessionTrail.cameBack() ? sessionTrail.scrollOf(route) : null;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    if (!saved || !state) return undefined;
    let timer = 0;
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: saved, left: 0, behavior: "instant" });
      // Las páginas que pintan en dos tiempos (gráficas, tablas) crecen después.
      timer = window.setTimeout(() => {
        if (window.scrollY < saved - 4) window.scrollTo({ top: saved, left: 0, behavior: "instant" });
      }, 120);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    // state solo importa en la primera carga; después no debe re-disparar el scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, anchor, Boolean(state)]);

  // Defer section scroll until the data-backed page has rendered (not the loading placeholder).
  // Also covers same-page hash changes once state is already loaded.
  useEffect(() => {
    if (!state || !anchor) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state, route, anchor]);

  // Move keyboard/SR focus to the page heading (or main) on hash route changes.
  const pageReady = Boolean(state);
  useEffect(() => {
    if (!pageReady) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const root = document.querySelector(".app-main");
      if (!root) return;
      if (anchor) {
        const section = document.getElementById(anchor);
        if (section) {
          if (!section.hasAttribute("tabindex")) section.tabIndex = -1;
          section.focus({ preventScroll: true });
          return;
        }
      }
      const heading = root.querySelector("h1");
      const main = root.querySelector("main");
      const target = heading || main;
      if (!target) return;
      if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [route, pageReady, anchor]);

  useEffect(() => {
    if (!editMode) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setEditMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editMode]);

  const openPalette = useCallback(() => {
    setPayment(null);
    setQuickAddOpen(false);
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback(() => setPaletteOpen(false), []);

  const openQuickAdd = useCallback(() => {
    setPaletteOpen(false);
    setQuickAddOpen(true);
  }, []);

  const closeQuickAdd = useCallback(() => {
    setPayment(null);
    setQuickAddOpen(false);
    window.requestAnimationFrame(() => document.querySelector(".quick-add-header")?.focus({ preventScroll: true }));
  }, []);

  const applyUiPrefs = useCallback((next) => {
    const saved = saveUiPrefs(next);
    applyPaletteFromPrefs(saved);
    setUiPrefs(saved);
    return saved;
  }, []);

  const applyDensity = useCallback((next) => applyUiPrefs(next), [applyUiPrefs]);

  const flipDensity = useCallback(() => {
    setUiPrefs((prev) => {
      const saved = saveUiPrefs(toggleDensity(prev));
      return saved;
    });
  }, []);

  const flipShell = useCallback(() => {
    setUiPrefs((prev) => saveUiPrefs(toggleShellCollapsed(prev)));
  }, []);

  const flipSide = useCallback(() => {
    setUiPrefs((prev) => saveUiPrefs(toggleSideCollapsed(prev)));
  }, []);


  /**
   * Guarda y deja el panel con el estado nuevo.
   *
   * Todos los endpoints (Node y almacén de navegador) ya devuelven el estado
   * recalculado, así que se adopta esa respuesta en vez de volver a pedirlo:
   * antes cada edición hacía el trabajo dos veces (en Node, una petición HTTP
   * de más con su carga y recálculo completos). Si una acción devuelve otra
   * cosa, se recarga como antes.
   */
  const save = useCallback(async (action) => {
    setBusy(true);
    setError("");
    // Un identificador por gesto del usuario: todo lo que la acción haga dentro
    // (p. ej. doce bajas de un borrado múltiple) se deshace de una sola vez.
    api.beginUndoGroup?.(`a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
    try {
      const result = await action();
      if (isStatePayload(result)) setState(result);
      else await reload();
      return result;
    } catch (saveError) {
      setError(saveError.message || "No se pudo guardar");
      throw saveError;
    } finally {
      api.beginUndoGroup?.(null);
      setBusy(false);
    }
  }, [reload]);

  /** Lo que pinta la barra de deshacer, o null si no hay nada que deshacer. */
  const undoInfo = state?.undo || null;

  const runUndo = useCallback(() => {
    save(() => api.undo()).catch(() => {});
  }, [save]);

  const dismissUndo = useCallback(() => {
    save(() => api.clearUndo()).catch(() => {});
  }, [save]);

  const simpleMode = isSimpleRoute(route);
  const sync = useSyncStatus();

  // Organizar ahora es Plan y Futuro ahora es Metas: los enlaces viejos siguen
  // sirviendo y la barra de direcciones muestra el nombre nuevo.
  useEffect(() => {
    const next = renamedPath(route);
    if (next && next !== route) window.location.replace(`#${next}${anchor ? `#${anchor}` : ""}`);
  }, [route, anchor]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented) return;
      // En el modo simple solo vale deshacer: la paleta, «n» y «/» son del
      // panel completo y aquí abrirían cosas que no se ven.
      if (simpleMode) {
        const undoKey = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (!undoKey || isTypingTarget(event.target) || !undoInfo || busy) return;
        event.preventDefault();
        runUndo();
        return;
      }
      const metaK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      if (metaK) {
        event.preventDefault();
        if (paletteOpen) closePalette();
        else openPalette();
        return;
      }
      // Ctrl/⌘+Z deshace la última baja. Va antes del corte por modo edición
      // porque las filas se quitan estando en edición, pero DESPUÉS de mirar si
      // el foco está en un campo: ahí esa tecla tiene que seguir deshaciendo lo
      // tecleado, que es lo que el navegador ya hace y lo que se espera.
      const metaZ = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
      if (metaZ) {
        if (isTypingTarget(event.target)) return;
        if (!undoInfo || busy) return;
        event.preventDefault();
        runUndo();
        return;
      }
      if (paletteOpen || quickAddOpen || editMode) return;
      if (isTypingTarget(event.target)) return;
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        openPalette();
        return;
      }
      if (event.key.toLowerCase() === "n" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        openQuickAdd();
        return;
      }
      if (event.key.toLowerCase() === "f" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const onLedger = route === "/mes" || route.startsWith("/mes/");
        if (!onLedger) return;
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("panel:focus-ledger-search"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [simpleMode, paletteOpen, quickAddOpen, editMode, openPalette, closePalette, openQuickAdd, route, undoInfo, busy, runUndo]);

  const handleMoveNavLink = useCallback((href, delta) => {
    setNavPrefs((prev) => saveNavPrefs(moveNavLink(prev, href, delta)));
  }, []);

  const handleToggleNavHidden = useCallback((href) => {
    setNavPrefs((prev) => saveNavPrefs(toggleNavHidden(prev, href)));
  }, []);

  const navGroups = useMemo(
    () => applyNavPrefs(NAV_GROUPS, navPrefs, { includeHidden: editMode }),
    [navPrefs, editMode],
  );

  const density = uiPrefs.density || "comfortable";
  const shellCollapsed = Boolean(uiPrefs.shellCollapsed);
  const sideCollapsed = Boolean(uiPrefs.sideCollapsed);
  const wrapClass = [
    "wrap",
    uiPrefs.workspaceWidth === "focused" ? "workspace-focused" : "workspace-fluid",
    editMode ? "is-editing" : "",
    density === "compact" ? "density-compact" : "",
    shellCollapsed ? "shell-collapsed" : "",
    sideCollapsedWrapClass({ sideCollapsed, editMode }),
  ].filter(Boolean).join(" ");

  // `state` NO va aquí: cambia en cada edición y hacía que el efecto se
  // reiniciara, reescribiendo --shell-offset en <html> varias veces por
  // guardado. El ResizeObserver del hook ya capta cualquier cambio de altura
  // que provoquen los datos nuevos.
  useShellOffset({ shellCollapsed, density, route, editMode });

  // Con proyecto de Supabase, cada persona entra con su cuenta antes de ver el panel.
  if (isClientStore && getSyncConfig() && (sync.state === "off" || sync.state === "signed-out" || sync.state === "recovery")) {
    return <LoginPage status={sync} />;
  }

  if (simpleMode) {
    // Pestañas del modo simple que abren una página del panel completo dentro
    // del marco nuevo (Mes, Pasivos, Cuentas…). Reciben las mismas props que allá,
    // más `inFrame`: una página envuelta no tiene alrededor el menú lateral, la
    // cabecera ni la rejilla del panel completo, así que la que ofrezca ajustes
    // DE ese alrededor (Ajustes) necesita saberlo para no prometer lo que ahí no
    // pasa. El panel completo no lo pasa: sin la prop, nada cambia.
    const simple = simpleRoute(route);
    const LegacyPage = simple?.legacy ? pageFor(simple.legacy) : null;
    const legacy = LegacyPage && state ? (
      <>
        <LegacyPage
          anchor={anchor}
          onPayment={(row) => {
            setPayment(row);
            openQuickAdd();
          }}
          state={state}
          save={save}
          route={simple.legacy}
          editMode={false}
          uiPrefs={uiPrefs}
          onUiPrefsChange={applyUiPrefs}
          inFrame
        />
        <QuickAddFab payment={payment} open={quickAddOpen} onClose={closeQuickAdd} state={state} save={save} />
      </>
    ) : null;
    return (
      <SimpleApp
        key={`dia-${day.epoch}`}
        day={day}
        legacy={legacy}
        state={state}
        save={save}
        route={route}
        error={error}
        onDismissError={() => setError("")}
        undoInfo={undoInfo}
        runUndo={runUndo}
        dismissUndo={dismissUndo}
        loadError={loadError}
        onRetry={loadInitial}
      />
    );
  }

  const Page = pageFor(route);
  return (
    <div className={wrapClass} style={{ "--workspace-nav-width": uiPrefs.navWidth + "px" }}>
      <TopShell
        route={route}
        state={state}
        busy={busy}
        loadFailed={Boolean(!state && loadError)}
        density={density}
        editMode={editMode}
        shellCollapsed={shellCollapsed}
        onOpenPalette={openPalette}
        onToggleDensity={() => applyDensity(toggleDensity(uiPrefs))}
        onToggleShell={flipShell}
        quickAddOpen={quickAddOpen}
        onToggleQuickAdd={quickAddOpen ? closeQuickAdd : openQuickAdd}
        day={day}
        onToggleEdit={() => {
          setEditMode((on) => !on);
          if (!editMode) openDrawer();
        }}
      />
      {editMode ? (
        <div className="edit-banner" role="status">
          <p>
            Modo edición: reordena u oculta páginas en el panel lateral (↑ ↓ Ocultar). Los campos amarillos de esta
            pantalla son editables al salir de este modo. Preferencias de menú: solo en este navegador.
            <span className="edit-banner-keys"> Esc = Listo</span>
          </p>
          <button type="button" className="ghost" onClick={() => setEditMode(false)}>
            Listo
          </button>
        </div>
      ) : null}

      <div className="app-body">
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={navOpen}
          aria-controls="main-side-panel"
          onClick={toggleDrawer}
        >
          <span>{navOpen ? "Cerrar menú" : "Menú"}</span>
          <span className="nav-toggle-meta" aria-hidden="true">
            {navOpen ? "◀" : "▶"} · {activeNavLabel(route)}
          </span>
        </button>

        <SidePanel
          open={navOpen}
          onClose={closeDrawer}
          route={route}
          state={state}
          navGroups={navGroups}
          editMode={editMode}
          onMoveLink={handleMoveNavLink}
          onToggleHidden={handleToggleNavHidden}
          mobileDrawer={mobileDrawer}
          collapsed={sideCollapsed}
          onToggleCollapsed={flipSide}
        />

        <div className="app-main" aria-busy={state || loadError ? undefined : "true"}>
          {error ? (
            <div className="error" role="alert">
              <span className="error-text">{error}</span>
              <button type="button" className="error-dismiss" onClick={() => setError("")} aria-label="Cerrar aviso">
                ✕
              </button>
            </div>
          ) : null}
          <DayNotice day={day.notice} onDismiss={day.dismiss} variant="classic" waiting={Boolean(day.waiting)} />
          {!state && loadError ? (
            <div className="load-failure" role="alert">
              <h1>No se pudo cargar el panel</h1>
              <p className="load-failure-detail">{loadError}</p>
              <p className="hint">
                Si el aviso habla del almacenamiento del navegador, tus datos NO se borraron: siguen guardados y se
                pueden rescatar desde las herramientas de desarrollo del navegador.
              </p>
              <button type="button" className="button" onClick={loadInitial}>
                Reintentar
              </button>
            </div>
          ) : null}
          {undoInfo ? (
            <div className="undo-bar" role="status">
              <span className="undo-bar-text">
                {undoInfo.count === 1 ? "Se quitó" : "Se quitaron"} {undoInfo.label}.
              </span>
              <button type="button" className="button" onClick={runUndo}>Deshacer</button>
              {/* El atajo va fuera del botón: dentro ensuciaría su nombre
                  accesible («Deshacer ⌘/CtrlZ»). aria-hidden porque es una
                  pista visual, y oculto en pantallas sin teclado. */}
              <span className="undo-bar-hint" aria-hidden="true">
                <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">Z</kbd>
              </span>
              <button type="button" className="ghost undo-bar-dismiss" onClick={dismissUndo}>
                Descartar
              </button>
            </div>
          ) : null}
          {state ? (
            <>
              {!isKnownRoute(route) ? (
                <div className="route-unknown" role="status">
                  <strong>«#{route}» no existe.</strong> Te dejé en Panorama. Abre el menú o pulsa{" "}
                  <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd>
                  <kbd className="kbd">K</kbd> para saltar a una página.
                </div>
              ) : null}
              <Page
                key={`dia-${day.epoch}`}
                anchor={anchor}
                onPayment={row=>{setPayment(row);openQuickAdd();}}
                state={state}
                save={save}
                route={route}
                editMode={editMode}
                uiPrefs={uiPrefs}
                onUiPrefsChange={applyUiPrefs}
              />
            </>
          ) : null}
          {!state && !loadError ? <LoadingSkeleton /> : null}
        </div>
      </div>

      {state ? (
        <QuickAddFab
          key={`dia-${day.epoch}`}
          payment={payment}
          open={quickAddOpen}
          onClose={closeQuickAdd}
          state={state}
          save={save}
        />
      ) : null}

      <CommandPalette
        open={paletteOpen}
        onClose={closePalette}
        state={state}
        route={route}
        onOpenQuickAdd={openQuickAdd}
        onToggleDensity={flipDensity}
        onToggleShell={flipShell}
        onToggleSide={flipSide}
        density={density}
        shellCollapsed={shellCollapsed}
        sideCollapsed={sideCollapsed}
      />
    </div>
  );
}


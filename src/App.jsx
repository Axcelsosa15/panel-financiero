import { installReviewedWriteFence } from "./reviewedWriteFence.js";
import Immersive,{ImmersiveRelated,ImmersiveDock} from "./master/Immersive.jsx";
import {immersiveRoute,immersiveNavDestination} from "./master/immersiveRoutes.js";
import {MasterContext,useMasterPrefs,loadProNav,saveProNav,approvedLabels} from "./master/Master.jsx";
import {presentationStorage,loadPresentationUiPrefs} from "./master/presentationStorage.js";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, isClientStore } from "./api";
import { SYNC_EVENT, getConfig as getSyncConfig, getStatus as getSyncStatus, start as startSync, usuarioBorradorId } from "./sync/cloud.js";
import { getHouseholdGeneration, HOUSEHOLD_GENERATION_KEY, noteRemoteHouseholdReplacement } from "./clientStore.js";
import LoginPage from "./sync/LoginPage.jsx";
import useSyncStatus from "./sync/useSyncStatus.js";
import AvisoEleccion from "./sync/AvisoEleccion.jsx";
import { NAV_GROUPS, activeNavLabel } from "./navGroups";
import {
  applyNavPrefs,
  loadNavPrefs,
  moveNavLink,
  saveNavPrefs,
  toggleNavHidden,
} from "./navPrefs";
import { applyPaletteFromPrefs } from "./colorPalettes";
import {applyPatrimonialTheme} from "./master/patrimonialTheme.js";
import {
  loadUiPrefs,
  saveUiPrefs,
  toggleDensity,
  toggleShellCollapsed,
  toggleSideCollapsed,
} from "./uiPrefs";
import CommandPalette from "./CommandPalette";
import { downloadHouseholdJson } from "./downloadBackup";
import LoadingSkeleton from "./LoadingSkeleton";
import ErrorBoundary from "./ErrorBoundary.jsx";
import { lazy, precargarPaginas } from "./paginasDiferidas.js";
import QuickAddFab from "./QuickAddFab";
import SidePanel from "./SidePanel";
import { sideCollapsedWrapClass } from "./sidePanelMode";
import TopShell from "./TopShell";
import { DayNotice } from "./DayClock.jsx";
import { useDayRollover } from "./useDayRollover.js";
import { automaticPlanMonthTarget } from "./planMonths.js";
import { activeModal, isComposingKey } from "./master/modalKeyboard.js";
import { useMobileDrawer } from "./useMobileDrawer";
import { useShellOffset } from "./useShellOffset";
// Las páginas del modo completo se cargan al visitarlas (React.lazy): el
// arranque ejecuta el cascarón y el modo simple, que se usa a diario. Con los
// datos ya en pantalla, precargarPaginas las adelanta para que no parpadeen.
// La precarga completa del service worker conserva disponibles también
// las rutas todavía no visitadas cuando no hay conexión.
const Resumen = lazy(() => import("./pages/Resumen"));
const Detalle = lazy(() => import("./pages/Detalle"));
const Mes = lazy(() => import("./pages/Mes"));
const Semana = lazy(() => import("./pages/Semana"));
const Dia = lazy(() => import("./pages/Dia"));
const Deudas = lazy(() => import("./pages/Deudas"));
const Paycheck = lazy(() => import("./pages/Paycheck"));
const Presupuesto = lazy(() => import("./pages/Presupuesto"));
const Categorias = lazy(() => import("./pages/Categorias"));
const Proximos = lazy(() => import("./pages/Proximos"));
const FinancialMap = lazy(() => import("./pages/FinancialMap"));
const Simulador = lazy(() => import("./pages/Simulador"));
const Anual = lazy(() => import("./pages/Anual"));
const Ayuda = lazy(() => import("./pages/Ayuda"));
const Ajustes = lazy(() => import("./pages/Ajustes"));
const Cuentas = lazy(() => import("./pages/Cuentas"));
const MapaBancario = lazy(() => import("./simple/MapaBancario"));
const PropFirms = lazy(() => import("./pages/PropFirms"));
const Equity = lazy(() => import("./pages/Equity"));
const Balance = lazy(() => import("./pages/Balance"));
const Etapas = lazy(() => import("./pages/Etapas"));
import Avisos from "./Avisos.jsx";
import {isInlineError} from "./inlineError.js";
import { createSaveNotice } from "./saveNotice.js";
import { tomarScrollRecarga } from "./scrollRecarga.js";
import SimpleApp from "./simple/SimpleApp";
import { isSimpleRoute, renamedPath, simpleRoute } from "./simple/routes.js";
import { sessionTrail } from "./simple/navMemory.js";
import { settleDetailReturnFocus } from "./simple/detailHistory.js";

import { parseHashRoute } from "./hashRoute";
import { canonicalClassicRoute } from "./routeAliases";
import { isStatePayload } from "./statePayload";
import {createSaveQueue} from "./saveQueue.js";
import { hasNavigationDrafts, installDraftUnloadGuard, setRetainedDraft } from "./draftGuard.js";
import {STORAGE_KEY} from "./storageSafety.js";
import CopiaDanada from "./CopiaDanada.jsx";
import AvisoChoques from "./sync/AvisoChoques.jsx";
import { NoticeProvider } from "./noticeCenter.js";
const CentroAvisos = lazy(() => import("./pages/CentroAvisos.jsx"));

function readHashParts() {
  return parseHashRoute(window.location.hash.replace(/^#/, "") || "/");
}

/**
 * Path + section anchor from the location hash.
 * Scroll is owned by App after data-backed pages render (not here).
 */
function replaceAliasLocation(path, anchor) {
  const target = `${window.location.pathname}${window.location.search}#${path}${anchor ? `#${anchor}` : ""}`;
  // Canonicalizing an alias is not a second navigation. Keep the current
  // history entry and let useRoute claim it once with its canonical hash.
  try { window.history.replaceState(window.history.state, "", target); }
  catch { window.location.replace(target); }
}

function useRoute() {
  const initial = readHashParts();
  const [route, setRoute] = useState(() => {
    if (initial.path.startsWith("/inversiones")) {
      window.location.replace(`${window.location.pathname}${window.location.search}#/equity`);
      return "/equity";
    }
    // Alias con nombre (TD22): la URL queda en la ruta canónica de siempre.
    const canonical = canonicalClassicRoute(initial.path);
    if (canonical !== initial.path) {
      replaceAliasLocation(canonical, initial.anchor);
      return canonical;
    }
    return initial.path;
  });
  const [anchor, setAnchor] = useState(() => (
    initial.path.startsWith("/inversiones") ? "" : initial.anchor
  ));

  // Browser history entries (including distinct anchors on one route) each
  // keep their own reading position. A fresh hash gets a different entry,
  // even when it points at a section visited earlier during the session.
  const [historyScroll, setHistoryScroll] = useState(null);
  const [historyBack, setHistoryBack] = useState(null);
  useEffect(() => {
    const positions = new Map();
    // A route-level return link can skip several same-page anchor entries.
    // Keep the actual indexed entries, not an inferred stack of route names.
    const routeEntries = new Map();
    const sameScreen = (path) => renamedPath(path) || (path.replace(/\/+$/, "") || "/hoy");
    const historyKey = "panelFinancieroScrollEntry";
    let sequence = 0;
    let previousRestoration;
    // Navigation API exposes exact traversal indexes in supporting browsers.
    // The indexed markers are the fallback for Safari/older browsers.
    const nativeIndex = () => Number.isInteger(window.navigation?.currentEntry?.index) ? window.navigation.currentEntry.index : null;
    function claimEntry(index = 0) {
      try {
        const existing = window.history.state;
        const marker = existing?.[historyKey];
        const hash = window.location.hash;
        if (marker?.hash === hash && marker.id?.startsWith(sessionId)) {
          window.history.scrollRestoration = "manual";
          return marker.id;
        }
        const id = `${sessionId}:${++sequence}`;
        // A traversal can invalidate directional evidence without changing
        // the actual history entry. Keep its reading-position identity; a
        // fresh hash, including a new anchor, must acquire a new identity.
        const scrollId = marker?.hash === hash && typeof marker.id === "string" ? marker.scrollId ?? marker.id : id;
        window.history.replaceState({ ...existing, [historyKey]: { id, scrollId, hash, index: nativeIndex() ?? index } }, "", window.location.href);
        window.history.scrollRestoration = "manual";
        return id;
      } catch { return null; }
    }
    const newSessionId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let sessionId = newSessionId();
    try { previousRestoration = window.history.scrollRestoration; } catch { /* no history access */ }
    let shownEntry = claimEntry();
    let shownUrl = window.location.href;
    let shownState = window.history.state;
    let shownScrollEntry = shownEntry === null ? null : shownState?.[historyKey]?.scrollId ?? shownEntry;
    let shownIndex = shownState?.[historyKey]?.index ?? 0;
    let shownNativeIndex = nativeIndex();
    let shownLength = window.history.length;
    let restoring = false;
    let restoreTimer;
    const disposeUnload = installDraftUnloadGuard();
    const restoreLocation = () => {
      try { window.history.replaceState(shownState, "", shownUrl); } catch { /* no history access */ }
      restoring = false;
      clearTimeout(restoreTimer);
    };
    const cancelChange = () => {
      const destination = window.history.state?.[historyKey];
      const destinationNative = nativeIndex();
      const known = destination?.id?.startsWith(sessionId) && Number.isInteger(destination.index);
      const delta = shownNativeIndex != null && destinationNative != null
        ? shownNativeIndex - destinationNative
        : known ? shownIndex - destination.index
        : window.history.length > shownLength ? -1 : 0;
      // Cancel a real Back/Forward traversal by returning to its original
      // entry, without overwriting either page or inserting a duplicate.
      if (delta) {
        restoring = true;
        restoreTimer = setTimeout(restoreLocation, 700);
        window.history.go(delta);
      } else restoreLocation();
    };
    // Retain the older trail for scroll restoration when history is restricted.
    let shown = canonicalClassicRoute(initial.path);
    // La URL pudo cambiar entre el primer dibujo y este efecto (Safari, justo
    // al recargar): ese hashchange llegó antes de escuchar. Se enseña la
    // pantalla que nombra la URL ahora, no la de la primera lectura.
    const ahora = readHashParts();
    if (!ahora.path.startsWith("/inversiones")) {
      const rutaAhora = canonicalClassicRoute(ahora.path);
      if (rutaAhora !== shown || ahora.anchor !== initial.anchor) {
        shown = rutaAhora;
        setRoute(rutaAhora);
        setAnchor(ahora.anchor);
      }
    }
    sessionTrail.note(shown);
    if (shownEntry !== null) routeEntries.set(shownIndex, { id: shownEntry, path: shown, hash: window.location.hash || `#${shown}` });
    const onChange = (event) => {
      if(restoring) {
        event.stopImmediatePropagation();
        if(window.location.href!==shownUrl)restoreLocation();
        else { restoring=false;clearTimeout(restoreTimer); }
        return;
      }
      const { path: rawPath, anchor: nextAnchor } = readHashParts();
      const path = canonicalClassicRoute(rawPath);
      const priorAnchor = parseHashRoute(new URL(shownUrl).hash.slice(1)).anchor;
      const sameAliasDestination = rawPath !== path && path === shown && nextAnchor === priorAnchor;
      // Hash changes can unmount an active editor without a blur (browser
      // Back, a programmatic route, or a link after a failed write).
      if(window.location.href!==shownUrl && !sameAliasDestination && renamedPath(shown)!==path && hasNavigationDrafts() &&
        !window.confirm("Hay cambios sin guardar. ¿Salir de esta página y descartarlos?")) {
        event.stopImmediatePropagation();
        cancelChange();
        return;
      }
      if (shownScrollEntry !== null) positions.set(shownScrollEntry, Math.max(0, Math.round(window.scrollY)));
      const destination = window.history.state?.[historyKey];
      // With no Navigation API, a marker from an older page session cannot
      // establish the direction/index of a traversal. Don't claim a previous
      // route until we have reliable entries in this session again.
      const crossesSession = nativeIndex() === null && typeof destination?.id === "string" && !destination.id.startsWith(sessionId);
      if (crossesSession) {
        // Unknown travel direction at a reload boundary: invalidate every
        // previous marker, not only the in-memory map. A subsequent Forward
        // cannot then mistake an entry on the other side for a Back entry.
        sessionId = newSessionId();
        routeEntries.clear();
        shownIndex = 0;
      }
      if (path !== rawPath) replaceAliasLocation(path, nextAnchor);
      // Existing app redirects replace the hash in place; Safari has no
      // native index to distinguish these from a new entry without this hint.
      const replacesInPlace = window.history.length === shownLength && (
        renamedPath(shown) === path ||
        (/^\/anotar(?:[/?]|$)/.test(shown) && path === "/hoy") ||
        (shown.startsWith("/inversiones") && path === "/equity")
      );
      shownEntry = claimEntry(crossesSession ? 0 : shownIndex + (replacesInPlace ? 0 : 1));
      shownUrl = window.location.href;
      shownState = window.history.state;
      shownScrollEntry = shownEntry === null ? null : shownState?.[historyKey]?.scrollId ?? shownEntry;
      shownIndex = shownState?.[historyKey]?.index ?? (crossesSession ? 0 : shownIndex + (replacesInPlace ? 0 : 1));
      shownNativeIndex = nativeIndex();
      shownLength = window.history.length;
      const destinationScroll = positions.get(shownScrollEntry) ?? null;
      setHistoryScroll(destinationScroll);
      if (path !== shown) {
        sessionTrail.saveScroll(shown, window.scrollY);
        sessionTrail.note(path);
        shown = path;
      }
      // The row scheduler needs the precise destination before React renders.
      // A Back/Forward entry at zero is not a deep restoration.
      sessionTrail.setHistoryTarget(destinationScroll);
      if (shownEntry !== null) {
        // A newly created hash entry may have replaced the forward branch;
        // only genuine existing-entry traversals retain that future branch.
        if (routeEntries.get(shownIndex)?.id !== shownEntry) {
          for (const index of routeEntries.keys()) if (index >= shownIndex) routeEntries.delete(index);
        }
        routeEntries.set(shownIndex, { id: shownEntry, path, hash: window.location.hash || `#${path}` });
        let back = null;
        for (let index = shownIndex - 1; routeEntries.has(index); index -= 1) {
          const candidate = routeEntries.get(index);
          if (sameScreen(candidate.path) === sameScreen(path)) continue;
          back = { path: candidate.path, hash: candidate.hash, delta: index - shownIndex };
          break;
        }
        setHistoryBack(back);
      } else {
        // Restricted history access: a normal href is honest even when the
        // exact previous browser entry is not available.
        const previous = sessionTrail.previous();
        setHistoryBack(previous ? { path: previous, hash: `#${previous}`, delta: 0 } : null);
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
    window.addEventListener("hashchange", onChange, true);
    return () => {
      clearTimeout(restoreTimer);
      disposeUnload();
      window.removeEventListener("hashchange", onChange, true);
      try { if (previousRestoration) window.history.scrollRestoration = previousRestoration; } catch { /* no history access */ }
    };
  }, []);

  return { route, anchor, historyScroll, historyBack };
}

// Take the reader back to where they left the page. Some pages grow after their
// first render, so a clamped landing is retried once, unless the reader scrolled
// meanwhile. A press cancels whatever is pending: moving the page under a finger
// makes the click land on another link. Returns how to cancel.
function restoreReadingScroll(top) {
  const land = () => window.scrollTo({ top, left: 0, behavior: "instant" });
  let timer = 0;
  const frame = window.requestAnimationFrame(() => {
    land();
    const landed = window.scrollY;
    if (landed >= top - 4) { cancel(); return; }
    timer = window.setTimeout(() => {
      cancel();
      if (Math.abs(window.scrollY - landed) <= 1) land();
    }, 120);
  });
  function cancel() {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    window.removeEventListener("pointerdown", cancel, true);
  }
  window.addEventListener("pointerdown", cancel, true);
  return cancel;
}

// Resume a history entry at the visible reading surface, not its offscreen
// title. Sampling the viewport avoids forcing layout on thousands of rows.
function readingFocusTarget(root, preferred) {
  const header = document.querySelector(".s-top,.shell-top")?.getBoundingClientRect();
  const dock = document.querySelector(".s-flows-bottom,.im-mobile-dock")?.getBoundingClientRect();
  const bounds = root.getBoundingClientRect();
  const top = Math.max(0, header?.bottom || 0);
  const bottom = dock?.height && dock.top > top ? Math.min(window.innerHeight, dock.top) : window.innerHeight;
  const left = Math.max(0, bounds.left), right = Math.min(window.innerWidth, bounds.right);
  const visible = (element) => {
    if (!element || !root.contains(element) || element.closest('[inert],[aria-hidden="true"]')) return false;
    const r = element.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= top - 1 && r.top < bottom - 24;
  };
  if (visible(preferred)) return preferred;
  let fallback = null;
  for (let y = top + 16; y < bottom - 12; y += 40) {
    for (const fraction of [0.5, 0.22, 0.78]) {
      const hit = document.elementFromPoint(left + (right - left) * fraction, y);
      if (!hit || !root.contains(hit)) continue;
      const row = hit.closest('h1,h2,h3,li,tr,[role="row"],[role="listitem"]');
      if (visible(row)) return row;
      const block = hit.closest('p,button,a[href],summary,section,article,div');
      if (!fallback && block instanceof HTMLElement && block !== root && visible(block)) fallback = block;
    }
  }
  return fallback || Array.from(root.querySelectorAll("h1,h2,h3")).find(visible) || root;
}

/** Rutas que el panel sabe servir. Lo que no case es un hash escrito a mano. */
export function isKnownRoute(route) {
  return pageFor(route, { strict: true }) != null;
}

function pageFor(route, { strict = false } = {}) {
  if (immersiveRoute(route)) return Immersive;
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
  if (route === "/mapa-bancario") return MapaBancario;
  if (route === "/avisos") return CentroAvisos;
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

// This effect commits only after the deferred page has actually mounted.
// A route with data but an unresolved chunk is not yet a focus/scroll target.
function DeferredPageReady({ route, onReady }) {
  useLayoutEffect(() => { onReady(route); }, [route, onReady]);
  return null;
}

export default function App() {
  const { route, anchor, historyScroll, historyBack } = useRoute();
  const master=useMasterPrefs();
  const simpleMode = isSimpleRoute(route);
  const [committedRoute, setCommittedRoute] = useState(null);

  const scope=master.powerhouse&&!simpleMode?"patrimonial":"actual";
  const prefsStore=useMemo(()=>presentationStorage(scope),[scope]);
  const [proNav,setProNav]=useState(loadProNav);
  const [state, setState] = useState(null);
  const pageReady = Boolean(state) && committedRoute === route;
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  // Keep the draft across ordinary route/day changes, but never across
  // sessions or replacement households. A new slot is selected DURING render,
  // before a child can initialize any input from the previous owner's slot.
  const sync = useSyncStatus();
  const config = isClientStore ? getSyncConfig() : null;
  const owner = config ? usuarioBorradorId() : null;
  const household = state?.household;
  const generation = isClientStore ? getHouseholdGeneration() : 0;
  const draftScope = config
    ? owner ? JSON.stringify(["cloud", config.url, owner, generation]) : null
    : household ? JSON.stringify(["local", household.id, household.name, generation]) : null;
  const borradorRapido = useMemo(() => ({
    current: null, scope: draftScope, active: true,
    isCurrent: () => Boolean(draftScope) &&
      (!isClientStore || getHouseholdGeneration() === generation) &&
      (!isClientStore || (config ? getSyncConfig()?.url === config.url && usuarioBorradorId() === owner : !getSyncConfig())),
  }), [draftScope]);
  useLayoutEffect(() => {
    borradorRapido.active = true;
    return () => {
      // Revoke even stale asynchronous save callbacks from the old sheet.
      borradorRapido.active = false;
      borradorRapido.current = null;
      setRetainedDraft(false);
    };
  }, [borradorRapido]);
  const queue=useRef(null);
  if(queue.current===null)queue.current=createSaveQueue(setBusy);
  const [editMode, setEditMode] = useState(false);
  const [navPrefs, setNavPrefs] = useState(() => loadNavPrefs());
  const [actualUiPrefs,setActualUiPrefs] = useState(() => loadPresentationUiPrefs("actual"));
  const [patrimonialUiPrefs,setPatrimonialUiPrefs] = useState(() => loadPresentationUiPrefs("patrimonial"));
  const uiPrefs=scope==="patrimonial"?patrimonialUiPrefs:actualUiPrefs;
  const setUiPrefs=scope==="patrimonial"?setPatrimonialUiPrefs:setActualUiPrefs;
  useLayoutEffect(()=>{
    // Keep portal theme scope explicit rather than a body-wide :has() selector
    // that is reevaluated as hundreds of ledger rows enter the viewport.
    document.body.dataset.pfPresentation=scope;
    return ()=>{delete document.body.dataset.pfPresentation;};
  },[scope]);
  useLayoutEffect(()=>{applyPaletteFromPrefs(uiPrefs);applyPatrimonialTheme(scope,uiPrefs);},[scope,uiPrefs]);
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
    const refreshed = await api.state();
    setState(refreshed);
    return refreshed;
  }, []);

  // Abrir la app o pasar de día cierra el mes anterior si toca (ADR-004).
  const abrir = useCallback(async () => {
    setState(await api.abrir());
  }, []);

  // A las 12:00 AM el panel pasa solo al día nuevo y avisa (reloj de arriba).
  const day = useDayRollover(state?.today || null, abrir);

  // La primera carga puede fallar (API caída, almacenamiento del navegador ilegible).
  // Antes quedaba el esqueleto para siempre; ahora el fallo se puede reintentar.
  const loadInitial = useCallback(() => {
    setLoadError("");
    abrir().catch((failure) => setLoadError(failure.message || "No se pudo cargar el panel"));
  }, [abrir]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const abierto = Boolean(state);
  useEffect(() => (abierto ? precargarPaginas() : undefined), [abierto]);

  // Sincronización (solo versión del navegador): al llegar datos de la nube, recargar.
  useEffect(() => {
    if (!isClientStore) return undefined;
    const onSynced = () => { reload().catch(() => {}); };
    // Native storage events are delivered only to the other tabs. Refresh
    // their displayed totals and invalidate stale whole-model undo photos.
    const onStorage = (event) => {
      if ((event.key === STORAGE_KEY && event.newValue !== null) || event.key === HOUSEHOLD_GENERATION_KEY) reload().catch(() => {});
    };
    window.addEventListener(SYNC_EVENT, onSynced);
    window.addEventListener("storage", onStorage);
    const stopReviewedFence=installReviewedWriteFence();
    // Rare fallback if the financial replacement succeeded but writing the
    // tiny presentation marker did not (quota or blocked storage).
    let generationChannel;
    try {
      generationChannel = new BroadcastChannel(HOUSEHOLD_GENERATION_KEY);
      generationChannel.onmessage = event => {
        if (event.data !== "replacement") return;
        noteRemoteHouseholdReplacement();
        reload().catch(() => {});
      };
    } catch { /* marker storage event remains available */ }
    startSync().catch(() => {});
    return () => {
      window.removeEventListener(SYNC_EVENT, onSynced);
      window.removeEventListener("storage", onStorage);
      generationChannel?.close();
      stopReviewedFence();
    };
  }, [reload]);

  // La creación automática no puede preceder la elección/confirmación del
  // hogar en la nube. También deja intacto cualquier borrador abierto.
  const autoMonthTarget = isClientStore && state
    ? automaticPlanMonthTarget([...(state.months?.plan || []), ...(state.months?.history || [])], state.today, state.settings?.automaticPlanMonth)
    : null;
  const autoMonthKey = autoMonthTarget && draftScope ? `${draftScope}:${autoMonthTarget.key}` : null;
  const triedAutoMonth = useRef(null);
  useEffect(() => {
    const ready = !getSyncConfig() || (sync.state === "ok" && sync.pending === false);
    if (!autoMonthKey || !ready || busy || hasNavigationDrafts() || triedAutoMonth.current === autoMonthKey) return;
    triedAutoMonth.current = autoMonthKey;
    queue.current.run(async () => {
      const status = getSyncStatus();
      if (!borradorRapido.isCurrent() || hasNavigationDrafts() || (getSyncConfig() && !(status.state === "ok" && status.pending === false))) {
        triedAutoMonth.current = null;
        return;
      }
      const result = await api.ensureCurrentPlanMonth();
      if (result && borradorRapido.isCurrent()) setState(result);
    }).catch(() => {
      if (borradorRapido.isCurrent()) setError("No pude preparar el mes automáticamente. Tus datos siguen intactos; puedes volver a abrir o crear el mes desde Hoy.");
    });
  }, [autoMonthKey, sync.state, sync.pending, busy, borradorRapido]);

  // New pages start at the top; section links retain their own anchor behavior.
  // Al volver atrás, la página vuelve a donde la dejaste (cuando ya hay datos que pintar).
  useEffect(() => {
    if (anchor || !pageReady) return undefined;
    const recarga = state ? tomarScrollRecarga() : null;
    const saved = recarga ?? historyScroll ?? (sessionTrail.cameBack() ? sessionTrail.scrollOf(route) : null);
    if (!saved || !state) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      return undefined;
    }
    return restoreReadingScroll(saved);
    // state solo importa en la primera carga; después no debe re-disparar el scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, anchor, pageReady, historyScroll]);

  // Defer section scroll until the data-backed page has rendered (not the loading placeholder).
  // A data refresh must not pull the reader back to an earlier section.
  useEffect(() => {
    if (!pageReady || !anchor) return undefined;
    if (historyScroll !== null) return restoreReadingScroll(historyScroll);
    const frame = window.requestAnimationFrame(() => {
      const section = document.getElementById(anchor);
      if (!section) return;
      section.scrollIntoView({ behavior: "instant", block: "start" });
      // Chromium can ignore scroll-margin on responsive table rows (and
      // some nested scroll containers). Keep the exact evidence below the
      // actual sticky chrome in this same frame, never on a later save.
      if (section.closest(".app-main")) {
        let covered = 0;
        for (const selector of [".shell-top", ".nav-toggle"]) {
          const bar = document.querySelector(selector);
          if (!bar || !["fixed", "sticky"].includes(getComputedStyle(bar).position)) continue;
          const bounds = bar.getBoundingClientRect();
          if (bounds.height > 0 && bounds.top < window.innerHeight) covered = Math.max(covered, bounds.bottom);
        }
        const top = section.getBoundingClientRect().top;
        if (covered > 0 && top < covered + 8 && window.scrollY > 0) {
          window.scrollBy({ top: top - covered - 8, left: 0, behavior: "instant" });
        }
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pageReady, route, anchor, historyScroll]);

  // Move keyboard/SR focus to the page heading (or main) on hash route changes.
  useEffect(() => {
    if (!pageReady) return undefined;
    const focusedBeforeFrame = document.activeElement;
    const frame = window.requestAnimationFrame(() => {
      const focusedNow = document.activeElement;
      // A late frame must not steal focus from a person who has already
      // started editing. Blur would commit their unfinished cell.
      // Un menú abierto al llegar vive fuera de .app-main: quitarle el foco lo cierra.
      if (settleDetailReturnFocus(focusedNow) || isTypingTarget(focusedNow) || focusedNow?.closest?.('[role="dialog"]') ||
          (focusedNow !== focusedBeforeFrame && focusedNow?.closest?.('.app-main, [role="menu"]'))) return;
      const root = document.querySelector(".app-main");
      if (!root) return;
      if (anchor) {
        const section = document.getElementById(anchor);
        if (section) {
          // A restored reader may be far below the original anchor.
          const target = historyScroll !== null ? readingFocusTarget(root, section) : section;
          if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
          target.focus({ preventScroll: true });
          return;
        }
      }
      const heading = (route === "/avisos" || route === "/herramientas/avisos")
        ? root.querySelector("[data-notice-center-heading]") || root.querySelector("h1")
        : root.querySelector("h1");
      const main = root.querySelector("main");
      const target = historyScroll !== null || window.scrollY > 0
        ? readingFocusTarget(root, heading || main)
        : heading || main;
      if (!target) return;
      if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [route, pageReady, anchor, historyScroll]);

  useEffect(() => {
    if (!editMode) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape" && !event.defaultPrevented && !isComposingKey(event) && !activeModal()) setEditMode(false);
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

  // El mismo respaldo de Tus datos, sin duplicarlo: la paleta solo lo dispara,
  // con el mismo aviso de error que usa el botón «Descargar JSON».
  const downloadBackup = useCallback(() => {
    downloadHouseholdJson().catch((error) => alert(error.message || "No se pudo exportar"));
  }, []);

  const openQuickAdd = useCallback(() => {
    setPaletteOpen(false);
    setQuickAddOpen(true);
  }, []);

  const closeQuickAdd = useCallback(() => {
    setPayment(null);
    setQuickAddOpen(false);
  }, []);

  const applyUiPrefs = useCallback((next) => {
    const saved = saveUiPrefs(next,prefsStore);
    applyPaletteFromPrefs(saved);
    setUiPrefs(saved);
    return saved;
  }, [prefsStore,setUiPrefs]);

  const applyDensity = useCallback((next) => applyUiPrefs(next), [applyUiPrefs]);

  const flipDensity = useCallback(() => {
    setUiPrefs((prev) => {
      const saved = saveUiPrefs(toggleDensity(prev),prefsStore);
      return saved;
    });
  }, [prefsStore,setUiPrefs]);

  const flipShell = useCallback(() => {
    setUiPrefs((prev) => saveUiPrefs(toggleShellCollapsed(prev),prefsStore));
  }, [prefsStore,setUiPrefs]);

  const flipSide = useCallback(() => {
    setUiPrefs((prev) => saveUiPrefs(toggleSideCollapsed(prev),prefsStore));
  }, [prefsStore,setUiPrefs]);


  /**
   * Guarda y deja el panel con el estado nuevo.
   *
   * Todos los endpoints (Node y almacén de navegador) ya devuelven el estado
   * recalculado, así que se adopta esa respuesta en vez de volver a pedirlo:
   * antes cada edición hacía el trabajo dos veces (en Node, una petición HTTP
   * de más con su carga y recálculo completos). Si una acción devuelve otra
   * cosa, se recarga como antes.
   */
  const saveNotice=useMemo(()=>createSaveNotice(setError,isInlineError),[]);
  const save = useCallback((action, options = {}) => queue.current.run(async () => {
    saveNotice.start();
    // Un identificador por gesto del usuario: todo lo que la acción haga dentro
    // (p. ej. doce bajas de un borrado múltiple) se deshace de una sola vez.
    api.beginUndoGroup?.(`a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
    try {
      const result = await action();
      if (isStatePayload(result)) setState(result);
      else await reload();
      // Tras guardar, volver a pedir persistencia (Pages y local). Nunca tumba el guardado.
      void api.requestPersistentStorage?.();
      return result;
    } catch (saveError) {
      // Un editor montado muestra su propio error; los demás fallos se avisan
      // arriba aunque otra acción ya espere en la cola (src/saveNotice.js).
      if (typeof options.onBatchRejected === "function" || options.refreshOnRejected) {
        // No reintentamos automáticamente una acción rechazada o sin ACK.
        // Primero leemos la evidencia actual, aun si no hubo cambios.
        let refreshed = null;
        try { refreshed = await reload(); } catch { /* conservar error original */ }
        options.onBatchRejected?.(refreshed);
        if (!refreshed) {
          saveNotice.fail(new Error(options.refreshOnRejected ? "No se pudo confirmar el cambio ni actualizar el movimiento. Recarga antes de reintentar." : "No se pudo confirmar el lote ni actualizar los movimientos. Recarga antes de reintentar."));
        } else saveNotice.fail(saveError);
      } else saveNotice.fail(saveError);
      throw saveError;
    } finally {
      api.beginUndoGroup?.(null);
    }
  }), [reload,saveNotice]);

  /** Lo que pinta la barra de deshacer, o null si no hay nada que deshacer. */
  const undoInfo = state?.undo || null;

  /** Dice si se pudo, para que el aviso confirme lo recuperado. */
  const runUndo = useCallback(() => save(() => api.undo()).then(() => true, () => false), [save]);

  const dismissUndo = useCallback(() => {
    save(() => api.clearUndo()).catch(() => {});
  }, [save]);

  // Organizar ahora es Plan y Futuro ahora es Metas: los enlaces viejos siguen
  // sirviendo y la barra de direcciones muestra el nombre nuevo.
  useEffect(() => {
    const next = renamedPath(route);
    if (next && next !== route) window.location.replace(`#${next}${anchor ? `#${anchor}` : ""}`);
  }, [route, anchor]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || isComposingKey(event)) return;
      // En el modo simple solo vale deshacer: la paleta, «n» y «/» son del
      // panel completo y aquí abrirían cosas que no se ven.
      if (simpleMode) {
        const undoKey = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
        if (!undoKey || isTypingTarget(event.target) || activeModal() || !undoInfo || busy) return;
        event.preventDefault();
        runUndo();
        return;
      }
      const metaK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      if (metaK) {
        event.preventDefault();
        const dialog = activeModal();
        if (paletteOpen && (!dialog || dialog.matches(".cmd-dialog"))) closePalette();
        else if (!dialog && !paletteOpen) openPalette();
        return;
      }
      // Ctrl/⌘+Z deshace la última baja. Va antes del corte por modo edición
      // porque las filas se quitan estando en edición, pero DESPUÉS de mirar si
      // el foco está en un campo: ahí esa tecla tiene que seguir deshaciendo lo
      // tecleado, que es lo que el navegador ya hace y lo que se espera.
      const metaZ = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z";
      if (metaZ) {
        if (isTypingTarget(event.target) || activeModal()) return;
        if (!undoInfo || busy) return;
        event.preventDefault();
        runUndo();
        return;
      }
      if (paletteOpen || quickAddOpen || editMode || isTypingTarget(event.target)) return;
      if (!["/", "n", "f"].includes(event.key.toLowerCase()) || activeModal()) return;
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
        const onLedger = route === "/detalle" || route === "/mes" || route.startsWith("/mes/");
        if (!onLedger) return;
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("panel:focus-ledger-search"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [simpleMode, paletteOpen, quickAddOpen, editMode, openPalette, closePalette, openQuickAdd, route, undoInfo, busy, runUndo]);

  const handleMoveNavLink = useCallback((href, delta) => {
    if(master.powerhouse)setProNav(prev=>saveProNav(moveNavLink(prev,href,delta)));else setNavPrefs((prev) => saveNavPrefs(moveNavLink(prev, href, delta)));
  }, [master.powerhouse]);

  const handleToggleNavHidden = useCallback((href) => {
    if(master.powerhouse)setProNav(prev=>saveProNav(toggleNavHidden(prev,href)));else setNavPrefs((prev) => saveNavPrefs(toggleNavHidden(prev, href)));
  }, [master.powerhouse]);

  const navGroups = useMemo(
    () => applyNavPrefs(NAV_GROUPS,master.powerhouse?proNav:navPrefs,{includeHidden:editMode}).map(g=>master.powerhouse?{...g,links:g.links.map(l=>({...l,label:l.href==="/hoy"?"Hoy":approvedLabels[l.href]||l.label,destination:immersiveNavDestination(l.href)}))}:g),
    [navPrefs,proNav,editMode,master.powerhouse],
  );

  const density = uiPrefs.density || "comfortable";
  const shellCollapsed = Boolean(uiPrefs.shellCollapsed);
  const sideCollapsed = Boolean(uiPrefs.sideCollapsed);
  const wrapClass = [
    "wrap",
    master.powerhouse?"powerhouse-preview powerhouse-pro powerhouse-flows patrimonial":"",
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
      <Suspense fallback={<LoadingSkeleton animated={false} />}>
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
        <DeferredPageReady route={route} onReady={setCommittedRoute} />
      </Suspense>
    ) : null;
    return (
      <NoticeProvider state={state}>
      <MasterContext.Provider value={{...master,powerhouse:false,actualPowerhouse:master.powerhouse,route}}>
      <SimpleApp
        key={`dia-${day.epoch}`}
        day={day}
        borradorRapido={borradorRapido}
        legacy={legacy}
        state={state}
        save={save}
        route={route}
        historyBack={historyBack}
        error={error}
        onDismissError={() => setError("")}
        undoInfo={undoInfo}
        runUndo={runUndo}
        dismissUndo={dismissUndo}
        loadError={loadError}
        onRetry={loadInitial}
        onPageReady={setCommittedRoute}
        onDownloadBackup={state ? downloadBackup : null}
      />
      </MasterContext.Provider>
      </NoticeProvider>
    );
  }

  const Page = pageFor(route);
  return (
    <NoticeProvider state={state}>
    <MasterContext.Provider value={{...master,route}}>
    <div className={wrapClass} style={{ "--workspace-nav-width": uiPrefs.navWidth + "px" }}>
      <TopShell
        powerhouse={master.powerhouse}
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
        {master.powerhouse&&mobileDrawer?<ImmersiveDock route={route} navOpen={navOpen} onToggle={toggleDrawer}/>:<button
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
        </button>}

        <SidePanel
          powerhouse={master.powerhouse}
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
          <Avisos clasico error={error} onCloseError={() => setError("")} undo={undoInfo} onUndo={runUndo} onDismissUndo={dismissUndo} />
          {isClientStore ? <AvisoEleccion /> : null}
          {isClientStore ? <AvisoChoques state={state} save={save} /> : null}
          <DayNotice day={day.notice} onDismiss={day.dismiss} variant="classic" waiting={Boolean(day.waiting)} />
          {!state && loadError ? (
            <div className="load-failure" role="alert">
              <h1>No se pudo cargar el panel</h1>
              <p className="load-failure-detail">{loadError}</p>
              <p className="hint">Tus datos no se borraron: siguen guardados donde estaban.</p>
              <div className="gap">
                <button type="button" className="button" onClick={loadInitial}>
                  Reintentar
                </button>
                <CopiaDanada className="button ghost" />
              </div>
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
              {master.powerhouse?<ImmersiveRelated route={route} draftScope={draftScope}/>:null}
              <ErrorBoundary screen route={route} onPageReady={setCommittedRoute}>
              <Suspense fallback={<LoadingSkeleton animated={false} />}>
              <Page
                key={`dia-${day.epoch}`}
                onQuickAdd={openQuickAdd}
                anchor={anchor}
                onPayment={row=>{setPayment(row);openQuickAdd();}}
                state={state}
                save={save}
                route={route}
                editMode={editMode}
                uiPrefs={uiPrefs}
                onUiPrefsChange={applyUiPrefs}
              />
              <DeferredPageReady route={route} onReady={setCommittedRoute} />
              </Suspense>
              </ErrorBoundary>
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
        immersive={master.powerhouse}
        onOpenQuickAdd={openQuickAdd}
        onToggleDensity={flipDensity}
        onToggleShell={flipShell}
        onToggleSide={flipSide}
        onDownloadBackup={state ? downloadBackup : null}
        density={density}
        shellCollapsed={shellCollapsed}
        sideCollapsed={sideCollapsed}
      />
    </div>
    </MasterContext.Provider>
    </NoticeProvider>
  );
}


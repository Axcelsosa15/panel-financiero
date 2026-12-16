import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { NAV_GROUPS, activeNavLabel } from "./navGroups";
import {
  applyNavPrefs,
  loadNavPrefs,
  saveNavPrefs,
} from "./navPrefs";
import {
  loadUiPrefs,
  saveUiPrefs,
  toggleDensity,
  toggleShellCollapsed,
  toggleSideCollapsed,
} from "./uiPrefs";
import CommandPalette from "./CommandPalette";
import QuickAddFab from "./QuickAddFab";
import SidePanel from "./SidePanel";
import TopShell from "./TopShell";
import Resumen from "./pages/Resumen";
import Detalle from "./pages/Detalle";
import Mes from "./pages/Mes";
import Semana from "./pages/Semana";
import Dia from "./pages/Dia";
import Deudas from "./pages/Deudas";
import Presupuesto from "./pages/Presupuesto";
import Categorias from "./pages/Categorias";
import Proximos from "./pages/Proximos";
import Simulador from "./pages/Simulador";
import Anual from "./pages/Anual";
import Ayuda from "./pages/Ayuda";
import Ajustes from "./pages/Ajustes";
import Cuentas from "./pages/Cuentas";
import PropFirms from "./pages/PropFirms";
import Equity from "./pages/Equity";
import Balance from "./pages/Balance";

import { parseHashRoute } from "./hashRoute";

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
    const onChange = () => {
      const { path, anchor: nextAnchor } = readHashParts();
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

function pageFor(route) {
  if (route === "/" || route === "") return Resumen;
  if (route.startsWith("/balance")) return Balance;
  if (route.startsWith("/detalle")) return Detalle;
  if (/^\/mes\/\d+\/semana\/\d+/.test(route)) return Semana;
  if (/^\/mes\/\d+\/dia\//.test(route)) return Dia;
  if (route.startsWith("/mes")) return Mes;
  if (route.startsWith("/cuentas")) return Cuentas;
  if (route.startsWith("/equity") || route.startsWith("/inversiones")) return Equity;
  if (route.startsWith("/prop-firms")) return PropFirms;
  if (route.startsWith("/deudas")) return Deudas;
  if (route.startsWith("/presupuesto")) return Presupuesto;
  if (route.startsWith("/categorias")) return Categorias;
  if (route.startsWith("/proximos")) return Proximos;
  if (route.startsWith("/simulador")) return Simulador;
  if (route.startsWith("/anual")) return Anual;
  if (route.startsWith("/ajustes")) return Ajustes;
  if (route.startsWith("/ayuda")) return Ayuda;
  return Resumen;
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
  const [busy, setBusy] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState(() => (
    typeof window !== "undefined" ? window.matchMedia("(max-width: 700px)").matches : false
  ));
  const [editMode, setEditMode] = useState(false);
  const [navPrefs, setNavPrefs] = useState(() => loadNavPrefs());
  const [uiPrefs, setUiPrefs] = useState(() => loadUiPrefs());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const reload = useCallback(async () => {
    setState(await api.state());
  }, []);

  useEffect(() => {
    reload().catch((loadError) => setError(loadError.message));
  }, [reload]);

  // Defer section scroll until the data-backed page has rendered (not the loading placeholder).
  // Also covers same-page hash changes once state is already loaded.
  useEffect(() => {
    if (!state || !anchor) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state, route, anchor]);

  // Close drawer on route *or* same-page anchor changes (e.g. #/cuentas#transferencia).
  useEffect(() => {
    setNavOpen(false);
  }, [route, anchor]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const sync = () => setMobileDrawer(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!navOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.classList.add("side-panel-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("side-panel-open");
    };
  }, [navOpen]);

  useEffect(() => {
    if (!editMode) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setEditMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editMode]);

  const openPalette = useCallback(() => {
    setQuickAddOpen(false);
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback(() => setPaletteOpen(false), []);

  const openQuickAdd = useCallback(() => {
    setPaletteOpen(false);
    setQuickAddOpen(true);
  }, []);

  const closeQuickAdd = useCallback(() => setQuickAddOpen(false), []);

  const applyDensity = useCallback((next) => {
    const saved = saveUiPrefs(next);
    setUiPrefs(saved);
  }, []);

  const flipDensity = useCallback(() => {
    setUiPrefs((prev) => saveUiPrefs(toggleDensity(prev)));
  }, []);

  const flipShell = useCallback(() => {
    setUiPrefs((prev) => saveUiPrefs(toggleShellCollapsed(prev)));
  }, []);

  const flipSide = useCallback(() => {
    setUiPrefs((prev) => saveUiPrefs(toggleSideCollapsed(prev)));
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented) return;
      const metaK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      if (metaK) {
        event.preventDefault();
        if (paletteOpen) closePalette();
        else openPalette();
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
  }, [paletteOpen, quickAddOpen, editMode, openPalette, closePalette, openQuickAdd, route]);

  async function save(action) {
    setBusy(true);
    setError("");
    try {
      await action();
      await reload();
    } catch (saveError) {
      setError(saveError.message || "No se pudo guardar");
      throw saveError;
    } finally {
      setBusy(false);
    }
  }

  function updateNavPrefs(next) {
    const saved = saveNavPrefs(next);
    setNavPrefs(saved);
  }

  const navGroups = useMemo(
    () => applyNavPrefs(NAV_GROUPS, navPrefs, { includeHidden: editMode }),
    [navPrefs, editMode],
  );

  const density = uiPrefs.density || "comfortable";
  const shellCollapsed = Boolean(uiPrefs.shellCollapsed);
  const sideCollapsed = Boolean(uiPrefs.sideCollapsed);
  const wrapClass = [
    "wrap",
    editMode ? "is-editing" : "",
    density === "compact" ? "density-compact" : "",
    shellCollapsed ? "shell-collapsed" : "",
    sideCollapsed && !editMode ? "side-collapsed" : "",
  ].filter(Boolean).join(" ");

  // Sticky side panel offset = measured sticky header height (not a fixed rem guess).
  useEffect(() => {
    const shell = document.querySelector(".shell-top");
    if (!shell) return undefined;
    const root = document.documentElement;
    const apply = () => {
      const height = Math.ceil(shell.getBoundingClientRect().height);
      root.style.setProperty("--shell-offset", `${height}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(shell);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
      root.style.removeProperty("--shell-offset");
    };
  }, [shellCollapsed, density, state, route, editMode]);

  const Page = pageFor(route);
  return (
    <div className={wrapClass}>
      <TopShell
        route={route}
        state={state}
        busy={busy}
        density={density}
        editMode={editMode}
        shellCollapsed={shellCollapsed}
        onOpenPalette={openPalette}
        onToggleDensity={() => applyDensity(toggleDensity(uiPrefs))}
        onToggleShell={flipShell}
        onToggleEdit={() => {
          setEditMode((on) => !on);
          if (!editMode) setNavOpen(true);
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
          onClick={() => setNavOpen((open) => !open)}
        >
          <span>{navOpen ? "Cerrar menú" : "Menú"}</span>
          <span className="nav-toggle-meta" aria-hidden="true">
            {navOpen ? "◀" : "▶"} · {activeNavLabel(route)}
          </span>
        </button>

        <SidePanel
          open={navOpen}
          onClose={() => setNavOpen(false)}
          route={route}
          state={state}
          navGroups={navGroups}
          editMode={editMode}
          navPrefs={navPrefs}
          onUpdateNavPrefs={updateNavPrefs}
          mobileDrawer={mobileDrawer}
          collapsed={sideCollapsed}
          onToggleCollapsed={flipSide}
        />

        <div className="app-main">
          {error ? <div className="error" role="alert">{error}</div> : null}
          {state ? (
            <Page state={state} save={save} route={route} editMode={editMode} />
          ) : (
            <p className="loading">Cargando el panel…</p>
          )}
        </div>
      </div>

      {state ? (
        <QuickAddFab
          open={quickAddOpen}
          onOpen={openQuickAdd}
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

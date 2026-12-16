import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { NAV_GROUPS, activeNavLabel, linkIsActive } from "./navGroups";
import {
  applyNavPrefs,
  loadNavPrefs,
  moveNavLink,
  saveNavPrefs,
  toggleNavHidden,
} from "./navPrefs";
import { loadUiPrefs, saveUiPrefs, toggleDensity, toggleShellCollapsed } from "./uiPrefs";
import CommandPalette from "./CommandPalette";
import QuickAddFab from "./QuickAddFab";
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

  useEffect(() => {
    setNavOpen(false);
  }, [route]);

  useEffect(() => {
    if (!navOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
  const wrapClass = [
    "wrap",
    editMode ? "is-editing" : "",
    density === "compact" ? "density-compact" : "",
    shellCollapsed ? "shell-collapsed" : "",
  ].filter(Boolean).join(" ");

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
            Modo edición: reordena u oculta páginas en la barra (↑ ↓ Ocultar). Los campos amarillos de esta
            pantalla son editables al salir de este modo. Preferencias de menú: solo en este navegador.
            <span className="edit-banner-keys"> Esc = Listo</span>
          </p>
          <button type="button" className="ghost" onClick={() => setEditMode(false)}>
            Listo
          </button>
        </div>
      ) : null}
      <button
        type="button"
        className="nav-toggle"
        aria-expanded={navOpen}
        aria-controls="main-nav"
        onClick={() => setNavOpen((open) => !open)}
      >
        <span>{navOpen ? "Cerrar menú" : "Menú"}</span>
        <span className="nav-toggle-meta" aria-hidden="true">
          {navOpen ? "▲" : "▼"} · {activeNavLabel(route)}
        </span>
      </button>
      <nav id="main-nav" className={navOpen ? "nav is-open" : "nav"} aria-label="Secciones">
        {navGroups.map((group) => (
          <div className="nav-group" key={group.id}>
            <p className="nav-group-title">{group.title}</p>
            <div className="nav-group-links">
              {group.links.map((link) => {
                const { href, label, hidden } = link;
                const active = linkIsActive(href, route);
                if (!editMode) {
                  return (
                    <a
                      key={href}
                      className={active ? "active" : ""}
                      href={`#${href}`}
                      aria-current={active ? "page" : undefined}
                    >
                      {label}
                    </a>
                  );
                }
                return (
                  <div
                    key={href}
                    className={hidden ? "nav-edit-item is-hidden" : "nav-edit-item"}
                  >
                    <a
                      className={active ? "active" : ""}
                      href={`#${href}`}
                      aria-current={active ? "page" : undefined}
                    >
                      {label}
                    </a>
                    <div className="nav-edit-controls">
                      <button
                        type="button"
                        className="ghost nav-edit-btn"
                        aria-label={`Subir ${label}`}
                        onClick={() => updateNavPrefs(moveNavLink(navPrefs, href, -1))}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="ghost nav-edit-btn"
                        aria-label={`Bajar ${label}`}
                        onClick={() => updateNavPrefs(moveNavLink(navPrefs, href, 1))}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="ghost nav-edit-btn"
                        aria-label={hidden ? `Mostrar ${label}` : `Ocultar ${label}`}
                        onClick={() => updateNavPrefs(toggleNavHidden(navPrefs, href))}
                      >
                        {hidden ? "Mostrar" : "Ocultar"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {navOpen ? (
          <button
            type="button"
            className="nav-close ghost"
            onClick={() => setNavOpen(false)}
          >
            Cerrar
          </button>
        ) : null}
      </nav>
      {error ? <div className="error" role="alert">{error}</div> : null}
      {state ? <Page state={state} save={save} route={route} editMode={editMode} /> : <p className="loading">Cargando el panel…</p>}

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
        density={density}
        shellCollapsed={shellCollapsed}
      />
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { fecha } from "./format";
import { NAV_GROUPS, activeNavLabel, linkIsActive } from "./navGroups";
import {
  applyNavPrefs,
  loadNavPrefs,
  moveNavLink,
  saveNavPrefs,
  toggleNavHidden,
} from "./navPrefs";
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
import Cuentas from "./pages/Cuentas";
import PropFirms from "./pages/PropFirms";
import Inversiones from "./pages/Inversiones";
import Balance from "./pages/Balance";

function useRoute() {
  const [route, setRoute] = useState(() => window.location.hash.replace(/^#/, "") || "/");
  useEffect(() => {
    const onChange = () => setRoute(window.location.hash.replace(/^#/, "") || "/");
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

function pageFor(route) {
  if (route === "/" || route === "") return Resumen;
  if (route.startsWith("/balance")) return Balance;
  if (route.startsWith("/detalle")) return Detalle;
  if (/^\/mes\/\d+\/semana\/\d+/.test(route)) return Semana;
  if (/^\/mes\/\d+\/dia\//.test(route)) return Dia;
  if (route.startsWith("/mes")) return Mes;
  if (route.startsWith("/cuentas")) return Cuentas;
  if (route.startsWith("/inversiones")) return Inversiones;
  if (route.startsWith("/prop-firms")) return PropFirms;
  if (route.startsWith("/deudas")) return Deudas;
  if (route.startsWith("/presupuesto")) return Presupuesto;
  if (route.startsWith("/categorias")) return Categorias;
  if (route.startsWith("/proximos")) return Proximos;
  if (route.startsWith("/simulador")) return Simulador;
  if (route.startsWith("/anual")) return Anual;
  if (route.startsWith("/ayuda")) return Ayuda;
  return Resumen;
}

export default function App() {
  const route = useRoute();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [navPrefs, setNavPrefs] = useState(() => loadNavPrefs());

  const reload = useCallback(async () => {
    setState(await api.state());
  }, []);

  useEffect(() => {
    reload().catch((loadError) => setError(loadError.message));
  }, [reload]);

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

  const Page = pageFor(route);
  return (
    <div className={editMode ? "wrap is-editing" : "wrap"}>
      <header className="topbar">
        <a className="brand" href="#/">Panel financiero</a>
        <div className="topbar-actions">
          <div className="who">
            {state ? `${state.household.name} · Hoy ${fecha(state.today)}` : "Cargando"}
            {busy ? <span className="busy"> · Guardando…</span> : null}
          </div>
          <button
            type="button"
            className={editMode ? "edit-toggle is-on" : "edit-toggle"}
            aria-pressed={editMode}
            onClick={() => {
              setEditMode((on) => !on);
              if (!editMode) setNavOpen(true);
            }}
          >
            {editMode ? "Listo" : "Editar"}
          </button>
        </div>
      </header>
      {editMode ? (
        <div className="edit-banner" role="status">
          <p>
            Modo edición: reordena u oculta páginas en la barra, y mira los campos amarillos de esta pantalla.
            Los cambios de la barra se guardan en este navegador.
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
    </div>
  );
}

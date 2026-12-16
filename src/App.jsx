import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { fecha } from "./format";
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

const LINKS = [
  ["/", "Resumen"],
  ["/balance", "Balance"],
  ["/detalle", "Detalle"],
  ["/mes", "Mes"],
  ["/cuentas", "Cuentas"],
  ["/inversiones", "Inversiones"],
  ["/prop-firms", "Prop firms"],
  ["/deudas", "Deudas"],
  ["/presupuesto", "Presupuesto"],
  ["/categorias", "Categorías"],
  ["/proximos", "Próximos pagos"],
  ["/simulador", "Simulador"],
  ["/anual", "Resumen anual"],
  ["/ayuda", "Cómo usar"],
];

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

function activeLabel(route) {
  const match = LINKS.find(([href]) => (href === "/" ? route === "/" : route === href || route.startsWith(`${href}/`)));
  return match?.[1] || "Resumen";
}

export default function App() {
  const route = useRoute();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const reload = useCallback(async () => {
    setState(await api.state());
  }, []);

  useEffect(() => {
    reload().catch((loadError) => setError(loadError.message));
  }, [reload]);

  useEffect(() => {
    setNavOpen(false);
  }, [route]);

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

  const Page = pageFor(route);
  return (
    <div className="wrap">
      <header className="topbar">
        <a className="brand" href="#/">Panel financiero</a>
        <div className="who">
          {state ? `${state.household.name} · Hoy ${fecha(state.today)}` : "Cargando"}
          {busy ? <span className="busy"> · Guardando…</span> : null}
        </div>
      </header>
      <button
        type="button"
        className="nav-toggle"
        aria-expanded={navOpen}
        aria-controls="main-nav"
        onClick={() => setNavOpen((open) => !open)}
      >
        <span>Menú</span>
        <span aria-hidden="true">{navOpen ? "▲" : "▼"} · {activeLabel(route)}</span>
      </button>
      <nav id="main-nav" className={navOpen ? "nav is-open" : "nav"} aria-label="Secciones">
        {LINKS.map(([href, label]) => {
          const active = href === "/" ? route === "/" : route === href || route.startsWith(`${href}/`);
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
        })}
      </nav>
      {error ? <div className="error" role="alert">{error}</div> : null}
      {state ? <Page state={state} save={save} route={route} /> : <p className="loading">Cargando el panel…</p>}
    </div>
  );
}

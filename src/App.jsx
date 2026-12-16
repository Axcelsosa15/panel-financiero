import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { fecha } from "./format";
import Resumen from "./pages/Resumen";
import Detalle from "./pages/Detalle";
import Mes from "./pages/Mes";
import Deudas from "./pages/Deudas";
import Presupuesto from "./pages/Presupuesto";
import Categorias from "./pages/Categorias";
import Proximos from "./pages/Proximos";
import Simulador from "./pages/Simulador";
import Anual from "./pages/Anual";
import Ayuda from "./pages/Ayuda";

const LINKS = [
  ["/", "Resumen"],
  ["/detalle", "Detalle"],
  ["/mes", "Mes"],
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
  if (route.startsWith("/detalle")) return Detalle;
  if (route.startsWith("/mes")) return Mes;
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

  const reload = useCallback(async () => {
    setState(await api.state());
  }, []);

  useEffect(() => {
    reload().catch((loadError) => setError(loadError.message));
  }, [reload]);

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
      <nav className="nav" aria-label="Secciones">
        {LINKS.map(([href, label]) => {
          const active = href === "/" ? route === "/" : route === href || route.startsWith(`${href}/`);
          return <a key={href} className={active ? "active" : ""} href={`#${href}`}>{label}</a>;
        })}
      </nav>
      {error ? <div className="error" role="alert">{error}</div> : null}
      {state ? <Page state={state} save={save} route={route} /> : <p>Cargando el panel…</p>}
    </div>
  );
}

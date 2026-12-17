import { useEffect, useRef, useState } from "react";
import LoadingSkeleton from "../LoadingSkeleton";
import Futuro from "./Futuro";
import GastoRapido from "./GastoRapido";
import Hoy from "./Hoy";
import Organizar from "./Organizar";
import Rutina from "./Rutina";
import { FLOWS, hrefOf, simpleRoute } from "./routes.js";
import { longDate } from "./simpleModel.js";
import "./simple.css";

const PAGES = { hoy: Hoy, organizar: Organizar, futuro: Futuro };

/**
 * Modo simple: 3 flujos (Hoy, Organizar, Futuro) con 3 pestañas cada uno.
 * Usa el mismo estado y el mismo save() que el panel completo, así que todo lo
 * que se anota aquí aparece allá y al revés.
 */
export default function SimpleApp({
  state,
  save,
  route,
  error,
  onDismissError,
  undoInfo,
  runUndo,
  dismissUndo,
  loadError,
  onRetry,
}) {
  const current = simpleRoute(route);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setSheetOpen(false);
  }, [route]);

  const flow = current?.flow || null;
  const Page = flow ? PAGES[flow.id] : null;
  const title = flow ? flow.label : "Tu rutina";

  return (
    <div className="simple">
      <header className="s-top">
        <div className="s-top-inner">
          <a className="s-logo" href={hrefOf("/hoy")} aria-label="Inicio: Hoy">P.</a>
          <nav className="s-flows s-flows-top" aria-label="Flujos">
            {FLOWS.map((item) => (
              <a
                key={item.id}
                href={hrefOf(item.tabs[0].path)}
                aria-current={flow?.id === item.id ? "page" : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <button type="button" className="s-primary s-quick-btn" onClick={() => setSheetOpen(true)} disabled={!state}>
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
            <nav className="s-seg s-subtabs" aria-label={`Pestañas de ${flow.label}`}>
              {flow.tabs.map((tab) => (
                <a
                  key={tab.id}
                  href={hrefOf(tab.path)}
                  className={current.tab?.id === tab.id ? "is-on" : ""}
                  aria-current={current.tab?.id === tab.id ? "page" : undefined}
                >
                  {tab.label}
                </a>
              ))}
            </nav>
          ) : null}
        </div>

        {error ? (
          <div className="s-alert" role="alert">
            <span>{error}</span>
            <button type="button" className="s-icon" onClick={onDismissError} aria-label="Cerrar aviso">×</button>
          </div>
        ) : null}

        {undoInfo ? (
          <div className="s-undo" role="status">
            <span>{undoInfo.count === 1 ? "Se quitó" : "Se quitaron"} {undoInfo.label}.</span>
            <button type="button" className="s-ghost s-small" onClick={runUndo}>Deshacer</button>
            <button type="button" className="s-link-btn" onClick={dismissUndo}>Descartar</button>
          </div>
        ) : null}

        {!state && loadError ? (
          <section className="s-card" role="alert">
            <h2>No se pudo cargar el panel</h2>
            <p className="s-muted">{loadError}</p>
            <p className="s-muted">Tus datos no se borraron: siguen guardados en este navegador o en el servidor.</p>
            <button type="button" className="s-primary" onClick={onRetry}>Reintentar</button>
          </section>
        ) : null}

        {!state && !loadError ? <LoadingSkeleton /> : null}

        {state ? (
          Page ? <Page tab={current.tab.id} state={state} save={save} /> : <Rutina />
        ) : null}

        <footer className="s-foot">
          <a href={hrefOf("/rutina")} aria-current={!flow ? "page" : undefined}>Tu rutina</a>
          <span aria-hidden="true">·</span>
          <a href="#/panorama">Panel completo →</a>
        </footer>
      </div>

      <nav className="s-flows s-flows-bottom" aria-label="Flujos (abajo)">
        {FLOWS.map((item) => (
          <a
            key={item.id}
            href={hrefOf(item.tabs[0].path)}
            aria-current={flow?.id === item.id ? "page" : undefined}
          >
            <span className="s-flow-dot" aria-hidden="true" />
            {item.label}
          </a>
        ))}
        <button type="button" className="s-bottom-add" onClick={() => setSheetOpen(true)} disabled={!state} aria-label="Gasto rápido">
          +
        </button>
      </nav>

      {sheetOpen && state ? (
        <QuickSheet onClose={() => setSheetOpen(false)}>
          <GastoRapido state={state} save={save} autoFocus onSaved={() => setSheetOpen(false)} />
        </QuickSheet>
      ) : null}
    </div>
  );
}

function QuickSheet({ onClose, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.activeElement;
    return () => {
      window.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div className="s-sheet-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="s-sheet" role="dialog" aria-modal="true" aria-labelledby="s-sheet-title" ref={ref}>
        <header className="s-card-head">
          <h2 id="s-sheet-title">Gasto rápido</h2>
          <button type="button" className="s-icon" onClick={onClose} aria-label="Cerrar">×</button>
        </header>
        {children}
      </div>
    </div>
  );
}

import { useEffect, useId, useRef, useState } from "react";
import DataLinks from "./DataLinks";
import { buildDataLinks } from "./dataLinks";
import { sideConexionesDockClass } from "./sidePanelMode";

/**
 * Contextual Conexiones foot for the side panel.
 * Sticky bottom tab chrome toggles/focuses the board; rail keeps compact “C”.
 */
export default function SideConexiones({ route, state, onNavigate, rail = false }) {
  const connectionCount = state ? buildDataLinks(route, state).length : 0;
  // Closed by default so the full Flujo de caja / Patrimonio neto / Laboratorio rail stays reachable.
  const [open, setOpen] = useState(false);
  const bodyRef = useRef(null);
  const panelId = useId();
  const boardClosed = !rail && !open;

  // Keep closed board out of focus/AT while CSS max-height animates (no HTML hidden).
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return undefined;
    if (boardClosed) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
    return undefined;
  }, [boardClosed]);

  function focusBody() {
    const el = bodyRef.current;
    if (!el) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({
      block: "nearest",
      behavior: reduceMotion ? "auto" : "smooth",
    });
    const target = el.querySelector("a, button") || el;
    if (typeof target.focus === "function") {
      try {
        target.focus({ preventScroll: true });
      } catch {
        target.focus();
      }
    }
  }

  function toggleBoard() {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => focusBody());
      }
      return next;
    });
  }

  const countLabel = connectionCount
    ? `${connectionCount} conexiones`
    : "Sin saltos aquí";

  return (
    <div className={sideConexionesDockClass({ open, rail })}>
      <section
        id={panelId}
        ref={bodyRef}
        className="side-conexiones"
        aria-label="Conexiones"
        tabIndex={-1}
        aria-hidden={rail ? undefined : !open}
      >
        <div className="side-conexiones-head">
          <div className="side-conexiones-titles">
            <h2 className="side-conexiones-title">Conexiones</h2>
            <p className="side-conexiones-hint">Saltos de esta página</p>
          </div>
          <a
            className="side-conexiones-all"
            href="#/ajustes"
            title="Catálogo completo en Configuración"
            onClick={onNavigate}
          >
            Configuración
          </a>
        </div>
        {!state ? (
          <p className="hint side-conexiones-empty">Cargando saltos…</p>
        ) : connectionCount ? (
          <DataLinks route={route} state={state} label="" onNavigate={onNavigate} />
        ) : (
          <p className="hint side-conexiones-empty">
            Sin saltos aquí. Ver catálogo en{" "}
            <a href="#/ajustes" onClick={onNavigate}>Configuración</a>.
          </p>
        )}
      </section>

      {rail ? (
        <a
          className="side-conexiones-tab side-conexiones-rail"
          href="#/ajustes"
          title={
            connectionCount
              ? `${connectionCount} conexiones · ver en Configuración`
              : "Conexiones · ver catálogo en Configuración"
          }
          aria-label={
            connectionCount
              ? `Conexiones (${connectionCount}). Abrir Configuración`
              : "Conexiones. Abrir Configuración"
          }
          onClick={onNavigate}
        >
          <span className="side-conexiones-tab-mark" aria-hidden="true">C</span>
          {connectionCount ? (
            <span className="side-conexiones-count">{connectionCount}</span>
          ) : null}
        </a>
      ) : (
        <button
          type="button"
          className="side-conexiones-tab"
          aria-expanded={open}
          aria-controls={panelId}
          title={open ? `Ocultar conexiones · ${countLabel}` : `Mostrar conexiones · ${countLabel}`}
          onClick={toggleBoard}
        >
          <span className="side-conexiones-tab-mark" aria-hidden="true">C</span>
          <span className="side-conexiones-tab-label">Conexiones</span>
          {connectionCount ? (
            <span className="side-conexiones-count is-inline">{connectionCount}</span>
          ) : null}
          <span
            className={open ? "side-conexiones-tab-chevron is-open" : "side-conexiones-tab-chevron"}
            aria-hidden="true"
          >
            ▴
          </span>
        </button>
      )}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSalida } from "./simple/useSalida.js";

const GUARDADO_MS = 5000;
const DESHACER_MS = 12000;

/**
 * Cierra solo después de `ms`, salvo que el dedo, el ratón o el foco estén
 * encima. Con ms = 0 no hay cuenta.
 */
function useCierreSolo(clave, ms, cerrar) {
  const [quieto, setQuieto] = useState(false);
  const ref = useRef(cerrar);
  useEffect(() => { ref.current = cerrar; });
  useEffect(() => { setQuieto(false); }, [clave]);
  useEffect(() => {
    if (!clave || !ms || quieto) return undefined;
    const timer = setTimeout(() => ref.current?.(), ms);
    return () => clearTimeout(timer);
  }, [clave, ms, quieto]);
  return {
    onPointerEnter: () => setQuieto(true),
    onPointerLeave: () => setQuieto(false),
    onFocus: () => setQuieto(true),
    onBlur: () => setQuieto(false),
  };
}

/** Caja de avisos que se despide: guarda lo último que enseñó mientras sale. */
function Caja({ className, children }) {
  const hay = children.some(Boolean);
  const ultimo = useRef(children);
  useEffect(() => { if (hay) ultimo.current = children; });
  const { saliendo } = useSalida(hay);
  const caja = useRef(null);
  useLayoutEffect(() => {
    const box = caja.current;
    if (!box || !className.startsWith("avisos-abajo") || (!hay && !saliendo)) return undefined;
    const docks = [...document.querySelectorAll(".s-flows-bottom, .im-mobile-dock")];
    const fit = () => {
      const clearance = docks.reduce((max, dock) => {
        const rect = dock.getBoundingClientRect();
        return rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0
          ? Math.max(max, window.innerHeight - rect.top + 8) : max;
      }, 0);
      const value = `${Math.ceil(clearance)}px`;
      if (box.style.getPropertyValue("--notice-dock-clearance") !== value) box.style.setProperty("--notice-dock-clearance", value);
    };
    // Only the live notice box owns the offset, never the financial page.
    // A resize of the real dock (including enlarged text) lifts the notice.
    // Rebind after each React commit so a changed layout cannot leave an old dock observed.
    fit();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    docks.forEach(dock => observer?.observe(dock));
    window.addEventListener("resize", fit);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", fit);
    };
  });
  return <div ref={caja} className={`avisos ${className}${saliendo ? " is-saliendo" : ""}`} inert={saliendo ? "" : undefined}>{saliendo ? ultimo.current : children}</div>;
}

function MotionMark({ error = false }) {
  return (
    <svg className="aviso-motion-icon" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="8" />
      {error ? <><path d="M10 5.5v5" /><circle cx="10" cy="13.5" r=".65" fill="currentColor" stroke="none" /></> : <path d="m6.3 10 2.4 2.5 5-5.2" />}
    </svg>
  );
}

/**
 * Avisos de guardar, borrar y fallar, siempre a la vista. Antes vivían arriba de
 * la página: al anotar un gasto con la página deslizada, «Guardado» y «Deshacer»
 * salían 500 px fuera de la pantalla.
 *
 *  - Error: arriba, por encima de cualquier hoja, hasta que lo cierras.
 *  - Guardado: abajo, se va solo.
 *  - Deshacer: abajo; pasado un rato se encoge a un botón, pero sigue ahí
 *    mientras se pueda deshacer.
 */
export default function Avisos({ error, onCloseError, saved = "", onCloseSaved, undo, onUndo, onDismissUndo, clasico = false }) {
  const [corto, setCorto] = useState(false);
  const [recuperado, setRecuperado] = useState("");
  const claveUndo = undo ? `${undo.savedAt || ""}|${undo.count}|${undo.label}` : "";
  useEffect(() => { setCorto(false); }, [claveUndo]);
  // Una baja nueva ya dice lo suyo: «Recuperado» de la anterior sobra.
  useEffect(() => { if (claveUndo) setRecuperado(""); }, [claveUndo]);

  const paso = undo ? `${undo.alta ? "Se guardó" : undo.count === 1 ? "Se quitó" : "Se quitaron"} ${undo.label}` : "";
  const listo = saved || recuperado;
  const cerrarListo = () => { setRecuperado(""); if (saved) onCloseSaved?.(); };
  const pausaListo = useCierreSolo(listo, GUARDADO_MS, cerrarListo);
  const pausaUndo = useCierreSolo(corto ? "" : claveUndo, DESHACER_MS, () => setCorto(true));

  const deshacer = async () => {
    const texto = undo?.label;
    const alta = undo?.alta;
    if ((await onUndo?.()) && texto) setRecuperado(`${alta ? "Quitaste" : "Recuperaste"} ${texto}.`);
  };

  const boton = clasico ? "button" : "s-ghost s-small";
  const discreto = clasico ? "ghost undo-bar-dismiss" : "s-link-btn";
  const caja = clasico ? "undo-bar" : "s-undo";
  return (
    <>
      <Caja className="avisos-error">
        {[error ? (
          <div className={`${clasico ? "error" : "s-alert"} aviso motion-feedback`} role="alert" key="error">
            <MotionMark error />
            <span className="error-text">{error}</span>
            <button type="button" className={clasico ? "error-dismiss" : "s-icon"} onClick={onCloseError} aria-label="Cerrar aviso">×</button>
          </div>
        ) : null]}
      </Caja>
      <Caja className={`avisos-abajo ${clasico ? "is-clasico" : "is-diario"}`}>
        {[listo ? (
          <div className={`${clasico ? "aviso-listo" : "s-undo s-saved-note"} aviso motion-feedback`} role="status" key={listo} {...pausaListo}>
            <MotionMark />
            <span className="undo-bar-text">{listo}</span>
            <button type="button" className={boton} onClick={cerrarListo}>Cerrar</button>
          </div>
        ) : null,
        undo && !corto ? (
          <div className={`${caja} aviso`} role="status" key={claveUndo} {...pausaUndo}>
            <span className="undo-bar-text">{paso}.</span>
            <div className="aviso-acciones">
              <button type="button" className={boton} onClick={deshacer}>Deshacer</button>
              {/* El atajo va fuera del botón: dentro ensuciaría su nombre accesible. */}
              {clasico ? (
                <span className="undo-bar-hint" aria-hidden="true">
                  <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">Z</kbd>
                </span>
              ) : null}
              <button type="button" className={discreto} onClick={onDismissUndo}>Descartar</button>
            </div>
          </div>
        ) : null,
        undo && corto ? (
          <button type="button" className="aviso aviso-corto" key="corto" onClick={() => setCorto(false)} aria-label={`Ver cómo deshacer: ${paso.charAt(0).toLowerCase()}${paso.slice(1)}`}>
            <span aria-hidden="true">↶</span> Deshacer…
          </button>
        ) : null]}
      </Caja>
    </>
  );
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Un botón que siempre contesta: ocupado mientras trabaja y hecho cuando acaba.
 * Guarda su ancho de reposo para que «Guardar» → «Guardando…» no empuje a los
 * vecinos. Ocupado no es apagado: conserva su color (interaccion.css).
 */
export default function BotonAccion({ ocupado = false, hecho = false, textoOcupado = "Guardando…", textoHecho = "Guardado", disabled = false, children, type = "button", ...resto }) {
  const ref = useRef(null);
  const ancho = useRef(0);
  const activo = ocupado || hecho;
  useLayoutEffect(() => {
    const boton = ref.current;
    if (!boton) return;
    if (activo) {
      if (ancho.current) boton.style.minWidth = `${ancho.current}px`;
    } else {
      boton.style.minWidth = "";
      ancho.current = boton.offsetWidth;
    }
  }, [activo, children]);
  return (
    <button ref={ref} type={type} disabled={disabled || ocupado} aria-busy={ocupado || undefined} {...resto}>
      {ocupado ? <span className="boton-estado"><svg className="boton-gira" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" /><path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>{textoOcupado}</span>
        : hecho ? <span className="boton-estado"><svg className="boton-hecho" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 8.4 3 3 6-6.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>{textoHecho}</span>
          : children}
    </button>
  );
}

/** «Hecho» durante un momento, para botones que siguen en pantalla al terminar. */
export function useHecho(ms = 1400) {
  const [hecho, setHecho] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const marcar = useCallback(() => {
    clearTimeout(timer.current);
    setHecho(true);
    timer.current = setTimeout(() => setHecho(false), ms);
  }, [ms]);
  return [hecho, marcar];
}

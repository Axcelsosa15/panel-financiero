import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Un botón que siempre contesta: ocupado mientras trabaja y hecho cuando acaba.
 * Guarda su ancho de reposo para que «Guardar» → «Guardando…» no empuje a los
 * vecinos. Ocupado no es apagado: conserva su color (interaccion.css).
 */
/*
 * Un solo ResizeObserver para todos los botones. Antes cada botón leía su
 * offsetWidth en cada render (y justo después de escribir min-width): con 20
 * botones en pantalla eran 20 recálculos de layout seguidos al cambiar de
 * pestaña. El observador entrega el ancho cuando el navegador ya hizo el
 * layout del cuadro, sin forzar ninguno.
 */
const medidas = new WeakMap();
let observador = null;
function observarAncho(boton, alMedir) {
  if (typeof ResizeObserver !== "function") return null;
  observador ??= new ResizeObserver((entradas) => {
    for (const entrada of entradas) {
      const caja = entrada.borderBoxSize?.[0];
      medidas.get(entrada.target)?.(caja ? caja.inlineSize : entrada.target.offsetWidth);
    }
  });
  medidas.set(boton, alMedir);
  observador.observe(boton);
  return () => {
    medidas.delete(boton);
    observador.unobserve(boton);
  };
}

export default function BotonAccion({ ocupado = false, hecho = false, textoOcupado = "Guardando…", textoHecho = "Guardado", disabled = false, children, type = "button", ...resto }) {
  const ref = useRef(null);
  const ancho = useRef(0);
  const activo = ocupado || hecho;
  const activoAhora = useRef(activo);
  const observado = useRef(false);
  // Va antes que el efecto de abajo: así, al montar, ya no hace falta medir a mano.
  useLayoutEffect(() => {
    const boton = ref.current;
    if (!boton) return undefined;
    // Ocupado, el ancho es el de reposo sostenido por min-width: no se mide.
    const dejar = observarAncho(boton, (medido) => { if (!activoAhora.current) ancho.current = medido; });
    observado.current = Boolean(dejar);
    return () => {
      observado.current = false;
      dejar?.();
    };
  }, []);
  useLayoutEffect(() => {
    activoAhora.current = activo;
    const boton = ref.current;
    if (!boton) return;
    if (activo) {
      if (ancho.current) boton.style.minWidth = `${ancho.current}px`;
    } else {
      if (boton.style.minWidth) boton.style.minWidth = "";
      // Sin ResizeObserver (navegadores viejos) se mide como antes.
      if (!observado.current) ancho.current = boton.offsetWidth;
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

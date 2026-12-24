import { useEffect, useRef } from "react";

const TELEFONO = "(max-width: 760px)";
/** Bajar más de un tercio de la hoja, o un gesto rápido, la cierra. */
const PARTE = 0.33;
const RAPIDO = 0.5; // px por ms

/**
 * La hoja baja con el dedo desde su cabecera y se cierra al soltarla abajo.
 * Solo la cabecera: el cuerpo sigue deslizándose como siempre.
 */
export function useArrastreHoja(ref, onCerrar, activa = true) {
  const cerrar = useRef(onCerrar);
  useEffect(() => { cerrar.current = onCerrar; });

  useEffect(() => {
    const hoja = ref.current;
    const asa = hoja?.querySelector(".s-card-head");
    if (!activa || !asa) return undefined;
    let gesto = null;

    const mover = (y) => {
      gesto.y = Math.max(0, y);
      hoja.style.transform = gesto.y ? `translateY(${gesto.y}px)` : "";
    };
    const onDown = (event) => {
      if (event.button || gesto || event.target.closest("button, a, input") || !window.matchMedia(TELEFONO).matches) return;
      gesto = { id: event.pointerId, inicio: event.clientY, y: 0, antes: event.clientY, cuando: event.timeStamp, ritmo: 0 };
      asa.setPointerCapture(event.pointerId);
    };
    const onMove = (event) => {
      if (event.pointerId !== gesto?.id) return;
      const ms = event.timeStamp - gesto.cuando;
      if (ms > 0) {
        gesto.ritmo = (event.clientY - gesto.antes) / ms;
        gesto.antes = event.clientY;
        gesto.cuando = event.timeStamp;
      }
      mover(event.clientY - gesto.inicio);
    };
    const onUp = (event) => {
      if (event.pointerId !== gesto?.id) return;
      const { y, ritmo, cuando } = gesto;
      gesto = null;
      // Un dedo que se quedó quieto antes de soltar ya no lleva velocidad.
      const rapido = ritmo > RAPIDO && event.timeStamp - cuando < 80 && y > 24;
      if (event.type === "pointerup" && (y > hoja.offsetHeight * PARTE || rapido)) {
        // La salida sigue desde donde la soltaste (ver s-hoja-baja).
        hoja.style.setProperty("--hoja-y", `${y}px`);
        cerrar.current();
        return;
      }
      hoja.style.transform = "";
      if (y && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        hoja.animate?.([{ transform: `translateY(${y}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
      }
    };
    // Sin esto Chrome toma el gesto por un impulso de scroll y se traga el
    // toque siguiente: «+» no reabría la hoja recién bajada.
    const onTouchMove = (event) => { if (gesto && event.cancelable) event.preventDefault(); };
    asa.addEventListener("touchmove", onTouchMove, { passive: false });
    asa.addEventListener("pointerdown", onDown);
    asa.addEventListener("pointermove", onMove);
    asa.addEventListener("pointerup", onUp);
    asa.addEventListener("pointercancel", onUp);
    asa.addEventListener("lostpointercapture", onUp);
    return () => {
      asa.removeEventListener("touchmove", onTouchMove);
      asa.removeEventListener("pointerdown", onDown);
      asa.removeEventListener("pointermove", onMove);
      asa.removeEventListener("pointerup", onUp);
      asa.removeEventListener("pointercancel", onUp);
      asa.removeEventListener("lostpointercapture", onUp);
    };
  }, [activa, ref]);
}

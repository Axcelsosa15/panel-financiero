import { useEffect, useLayoutEffect, useRef } from "react";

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

  // Cleanup of a visible gesture must happen before the closing frame paints.
  useLayoutEffect(() => {
    const hoja = ref.current;
    const asa = hoja?.querySelector(".s-card-head");
    if (!activa || !asa) return undefined;
    let gesto = null;
    let retorno = null;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)");
    const telefono = window.matchMedia(TELEFONO);
    // A CSS media-query change can otherwise replay the entrance of an
    // already-open sheet. The entry animation and a drag must never own the
    // same transform. This marker outlives the preferences and breakpoint.
    const entradaGestionada = hoja.classList.contains("s-sheet-quick") || hoja.classList.contains("disp-traza");
    const offsetVisible = () => {
      const transform = getComputedStyle(hoja).transform;
      if (transform === "none") return 0;
      try { return Math.max(0, new DOMMatrixReadOnly(transform).m42); } catch { return 0; }
    };
    const finalizarEntrada = (conservar = false) => {
      if (!entradaGestionada || hoja.dataset.entradaFinalizada === "si") return 0;
      const y = conservar ? offsetVisible() : 0;
      if (conservar) hoja.style.transform = y ? `translateY(${y}px)` : "";
      hoja.dataset.entradaFinalizada = "si";
      return y;
    };
    const onEntradaEnd = event => {
      if (event.target === hoja && !event.pseudoElement && ["s-hoja-sube", "s-hoja-crece", "disp-traza-sube"].includes(event.animationName)) finalizarEntrada();
    };
    if (reducido.matches) finalizarEntrada();

    const cancelarGesto = (paraCerrar = false) => {
      if (!gesto) return;
      const { id, y } = gesto;
      gesto = null; // lostpointercapture must not settle/close this gesture twice.
      if (paraCerrar) hoja.style.setProperty("--hoja-y", `${y}px`);
      hoja.style.transform = "";
      if (asa.hasPointerCapture(id)) asa.releasePointerCapture(id);
    };

    // WAAPI temporarily owns transform on a short/cancelled swipe. If a
    // second finger grabs the handle during that return, transfer ownership
    // at the actual visible offset, not at the old origin or target.
    const pararRetorno = (conservar = false) => {
      if (!retorno) return 0;
      let y = 0;
      if (conservar) {
        y = offsetVisible();
      }
      const animation = retorno;
      retorno = null;
      hoja.style.transform = y ? `translateY(${y}px)` : "";
      animation.cancel();
      return y;
    };
    const onMotionChange = (event) => {
      finalizarEntrada();
      if (event.matches && !gesto) pararRetorno();
    };
    const onViewportChange = (event) => {
      finalizarEntrada();
      if (event.matches) return;
      // A mobile vertical swipe has no meaning on the desktop-centered sheet.
      cancelarGesto();
      pararRetorno();
    };

    const mover = (y) => {
      gesto.y = Math.max(0, y);
      hoja.style.transform = gesto.y ? `translateY(${gesto.y}px)` : "";
    };
    const onDown = (event) => {
      if (event.button || gesto || event.target.closest("button, a, input") || !telefono.matches) return;
      const yRetorno = pararRetorno(true);
      const base = Math.max(yRetorno, finalizarEntrada(true));
      gesto = { id: event.pointerId, inicio: event.clientY, base, y: base, antes: event.clientY, cuando: event.timeStamp, ritmo: 0 };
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
      mover(gesto.base + event.clientY - gesto.inicio);
    };
    const onUp = (event) => {
      if (event.pointerId !== gesto?.id) return;
      const { y, base, ritmo, cuando } = gesto;
      gesto = null;
      // Un dedo que se quedó quieto antes de soltar ya no lleva velocidad.
      const recorrido = y - base;
      const rapido = ritmo > RAPIDO && event.timeStamp - cuando < 80 && recorrido > 24;
      if (event.type === "pointerup" && ((recorrido > 12 && y > hoja.offsetHeight * PARTE) || rapido)) {
        // La salida sigue desde donde la soltaste (ver s-hoja-baja).
        hoja.style.setProperty("--hoja-y", `${y}px`);
        cerrar.current();
        return;
      }
      hoja.style.transform = "";
      if (y && !reducido.matches && hoja.animate) {
        const animation = hoja.animate([{ transform: `translateY(${y}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
        retorno = animation;
        animation.onfinish = () => { if (retorno === animation) retorno = null; };
      }
    };
    // Sin esto Chrome toma el gesto por un impulso de scroll y se traga el
    // toque siguiente: «+» no reabría la hoja recién bajada.
    const onTouchMove = (event) => { if (gesto && event.cancelable) event.preventDefault(); };
    hoja.addEventListener("animationend", onEntradaEnd);
    reducido.addEventListener?.("change", onMotionChange);
    telefono.addEventListener?.("change", onViewportChange);
    asa.addEventListener("touchmove", onTouchMove, { passive: false });
    asa.addEventListener("pointerdown", onDown);
    asa.addEventListener("pointermove", onMove);
    asa.addEventListener("pointerup", onUp);
    asa.addEventListener("pointercancel", onUp);
    asa.addEventListener("lostpointercapture", onUp);
    return () => {
      // Closing via button/Escape mid-drag or mid-return must start from
      // the visible offset and release the old pointer/animation immediately.
      cancelarGesto(true);
      if (retorno) {
        const y = pararRetorno(true);
        hoja.style.setProperty("--hoja-y", `${y}px`);
        hoja.style.transform = "";
      }
      hoja.removeEventListener("animationend", onEntradaEnd);
      reducido.removeEventListener?.("change", onMotionChange);
      telefono.removeEventListener?.("change", onViewportChange);
      asa.removeEventListener("touchmove", onTouchMove);
      asa.removeEventListener("pointerdown", onDown);
      asa.removeEventListener("pointermove", onMove);
      asa.removeEventListener("pointerup", onUp);
      asa.removeEventListener("pointercancel", onUp);
      asa.removeEventListener("lostpointercapture", onUp);
    };
  }, [activa, ref]);
}

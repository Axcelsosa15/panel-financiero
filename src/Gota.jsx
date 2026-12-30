import { useEffect, useLayoutEffect, useRef } from "react";
import { cambiarAlTocar } from "./simple/alTocar.js";

const DURA_MS = 280;
/** Si la pantalla no llega a cambiar, la marca vuelve a su sitio. */
const ESPERA_MS = 1500;
const CURVA = "cubic-bezier(0.32, 0.72, 0, 1)";

/** Lo que pinta la pestaña activa: su fondo o, si no tiene, su raya. */
function marcaDe(link) {
  const raya = link.querySelector(".s-flow-dot");
  const estilo = getComputedStyle(link);
  const sinFondo = estilo.backgroundImage === "none" && /^(transparent|rgba\(.*, 0\))$/.test(estilo.backgroundColor);
  return sinFondo && raya?.offsetWidth ? { nodo: raya, tipo: "raya" } : { nodo: link, tipo: "fondo" };
}

/**
 * La marca de la pestaña activa se desliza hasta la que tocaste, en vez de
 * saltar. Va como último hijo del <nav>. Sale con el toque, sin esperar a que se
 * dibuje la pantalla nueva, y solo existe mientras se mueve: quieta, la barra es
 * la de siempre y cada apariencia pinta su pestaña con su CSS.
 *
 * `activa`: id de la pestaña activa; al cambiar, la pantalla nueva ya está puesta.
 */
export default function Gota({ activa }) {
  const ref = useRef(null);
  const viaje = useRef(null);

  useLayoutEffect(() => {
    const este = viaje.current;
    if (!este) return;
    // Back/Forward, a redirected hash or another navigation source can
    // select a different tab while the marker is still moving. Never hide
    // the real active tab behind a marker headed to an obsolete destination.
    const activo = ref.current?.parentElement?.querySelector('a[aria-current="page"]');
    if (activo !== este.destino) {
      este.soltar(true);
      return;
    }
    este.puesta = true;
    este.soltar();
  }, [activa]);

  useEffect(() => {
    const gota = ref.current;
    const nav = gota.parentElement;
    let limpieza = 0;
    const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = (event) => {
      if (event.matches) viaje.current?.soltar(true);
    };
    // A resize (especially phone rotation) invalidates the captured pixel
    // coordinates. Let the CSS active tab take over immediately; it knows the
    // new layout, and the obsolete marker must not cover it.
    const onResize = () => viaje.current?.soltar(true);

    const onClick = (event) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const destino = event.target.closest("a[href]");
      const actual = nav.querySelector('a[aria-current="page"]');
      if (!destino || destino.hasAttribute("data-salir-del-marco") || !nav.contains(destino) || !actual || !gota.animate) return;
      if (movimientoReducido.matches) return;
      const anterior = viaje.current;
      if (destino === (anterior?.destino || actual)) return;

      const { nodo, tipo } = anterior || marcaDe(actual);
      // En un toque a mitad de viaje sale de donde se ve, no de donde salió antes.
      const desde = (anterior ? gota : nodo).getBoundingClientRect();
      const barra = nav.getBoundingClientRect();
      const meta = (tipo === "raya" ? destino.querySelector(".s-flow-dot") : destino)?.getBoundingClientRect();
      if (!meta?.width || !desde.width) return;
      if (!anterior) {
        if (tipo === "raya") nav.style.setProperty("--raya-quieta", getComputedStyle(destino.querySelector(".s-flow-dot")).backgroundColor);
        const pinta = getComputedStyle(nodo);
        gota.style.backgroundColor = pinta.backgroundColor;
        gota.style.backgroundImage = pinta.backgroundImage;
        gota.style.borderRadius = pinta.borderRadius;
        gota.style.boxShadow = pinta.boxShadow;
      } else {
        anterior.cerrar();
      }
      cancelAnimationFrame(limpieza);
      gota.style.left = `${meta.left - barra.left - nav.clientLeft + nav.scrollLeft}px`;
      gota.style.top = `${meta.top - barra.top - nav.clientTop + nav.scrollTop}px`;
      gota.style.width = `${meta.width}px`;
      gota.style.height = `${meta.height}px`;
      nav.dataset.gota = tipo;
      const animacion = gota.animate([
        { transform: `translate(${desde.left - meta.left}px, ${desde.top - meta.top}px) scale(${desde.width / meta.width}, ${desde.height / meta.height})` },
        { transform: "none" },
      ], { duration: DURA_MS, easing: CURVA });

      // A reversal can land on the still-selected link before the first
      // navigation commits. In that case activa never changes, so there is
      // no layout effect to acknowledge this final destination.
      const este = { destino, nodo, tipo, puesta: destino === actual, llego: false };
      este.cerrar = () => {
        clearTimeout(este.espera);
        animacion.onfinish = null;
        animacion.cancel();
        if (viaje.current === este) viaje.current = null;
      };
      este.soltar = (ya = false) => {
        if (!ya && !(este.puesta && este.llego)) return;
        este.cerrar();
        // «fin»: la pestaña recupera su fondo sin transición, o parpadearía.
        nav.dataset.gota = "fin";
        limpieza = requestAnimationFrame(() => {
          limpieza = requestAnimationFrame(() => { delete nav.dataset.gota; });
        });
      };
      animacion.onfinish = () => { este.llego = true; este.soltar(); };
      este.espera = setTimeout(() => este.soltar(true), ESPERA_MS);
      viaje.current = este;
    };

    // A secondary reflection follows the mouse without changing selection.
    // Pointer work only runs when a real mouse moves over a tab bar; scanning
    // or animation loops while idle would tax large financial pages.
    const onPointerMove = (event) => {
      if (!nav.classList.contains("pf-ordered-tabs") || event.pointerType !== "mouse") return;
      const bar = nav.getBoundingClientRect();
      nav.style.setProperty("--pf-hover-x", `${event.clientX - bar.left}px`);
      nav.style.setProperty("--pf-hover-y", `${event.clientY - bar.top}px`);
      nav.dataset.pfHover = "";
    };
    const onPointerLeave = () => {
      delete nav.dataset.pfHover;
      nav.style.removeProperty("--pf-hover-x");
      nav.style.removeProperty("--pf-hover-y");
    };
    nav.addEventListener("pointermove", onPointerMove, { passive:true });
    nav.addEventListener("pointerleave", onPointerLeave);
    const dejarDeTocar = cambiarAlTocar(nav);
    nav.addEventListener("click", onClick);
    window.addEventListener("resize", onResize);
    movimientoReducido.addEventListener?.("change", onMotionChange);
    return () => {
      dejarDeTocar();
      nav.removeEventListener("click", onClick);
      nav.removeEventListener("pointermove", onPointerMove);
      nav.removeEventListener("pointerleave", onPointerLeave);
      onPointerLeave();
      window.removeEventListener("resize", onResize);
      movimientoReducido.removeEventListener?.("change", onMotionChange);
      cancelAnimationFrame(limpieza);
      viaje.current?.cerrar();
      delete nav.dataset.gota;
    };
  }, []);

  return <span className="gota" ref={ref} aria-hidden="true" />;
}

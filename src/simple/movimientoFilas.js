import { useLayoutEffect, useRef } from "react";

const CURVA = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const SUBE_MS = 180;
const SE_VA_MS = 120;
const ENTRA_MS = 150;
/** Si la fila sigue ahí pasado esto, el guardado falló o tardó: no se mueve nada. */
const ESPERA_MS = 1000;

const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const enPantalla = (top, bottom) => bottom > 0 && top < window.innerHeight;

/** Lo que queda debajo de una fila: sus hermanas y las de cada caja que la contiene. */
function debajoDe(fila, raiz) {
  const nodos = [];
  for (let nodo = fila; nodo && nodo !== raiz; nodo = nodo.parentElement) {
    for (let otro = nodo.nextElementSibling; otro; otro = otro.nextElementSibling) nodos.push(otro);
  }
  return nodos;
}

/** La fila ya no existe: su copia se desvanece donde estaba. */
function despedir({ copia, caja, lista }, raiz) {
  if (!enPantalla(caja.top, caja.bottom)) return;
  copia.style.cssText = `position:fixed;top:${caja.top}px;left:${caja.left}px;width:${caja.width}px;height:${caja.height}px;margin:0;box-sizing:border-box;pointer-events:none;`;
  // Si era la única de su sección, la lista se fue con ella.
  (lista.isConnected ? lista : raiz).append(copia);
  const adios = copia.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SE_VA_MS, easing: "ease-out", fill: "forwards" });
  adios.onfinish = () => copia.remove();
  adios.oncancel = () => copia.remove();
}

function copiaDe(fila) {
  const copia = fila.cloneNode(true);
  copia.removeAttribute("id");
  copia.setAttribute("aria-hidden", "true");
  copia.inert = true;
  copia.classList.add("s-fila-sale");
  // cloneNode no copia lo elegido en un <select>.
  const elegidos = fila.querySelectorAll("select");
  copia.querySelectorAll("select").forEach((select, i) => { select.value = elegidos[i].value; });
  return copia;
}

/**
 * Llamar justo antes de guardar una baja. Cuando React quita las filas, lo de
 * abajo sube hasta su sitio en vez de saltar. No retrasa el guardado: los datos
 * cambian igual que siempre y esto solo se ve encima.
 * @param {Array<Element|null>} filas
 */
export function suavizarBaja(filas) {
  const quitadas = filas.filter(Boolean);
  const raiz = quitadas[0]?.closest(".s-stack");
  if (!raiz?.animate || sinMovimiento()) return;

  const techo = raiz.getBoundingClientRect().top;
  const antes = new Map();
  for (const fila of quitadas) {
    for (const nodo of debajoDe(fila, raiz)) if (!antes.has(nodo)) antes.set(nodo, nodo.getBoundingClientRect().top - techo);
  }
  const salen = quitadas
    .map((fila) => ({ fila, caja: fila.getBoundingClientRect(), lista: fila.parentElement }))
    .filter(({ caja }) => enPantalla(caja.top, caja.bottom))
    .map((dato) => ({ ...dato, copia: copiaDe(dato.fila) }));

  const observador = new MutationObserver(() => {
    if (quitadas.some((fila) => fila.isConnected)) return;
    terminar();
    if (!raiz.isConnected) return;
    const techoNuevo = raiz.getBoundingClientRect().top;
    // Primero se mide todo y después se anima: así hay un solo cálculo de layout.
    const saltos = new Map();
    const visibles = new Set();
    for (const [nodo, top] of antes) {
      if (!nodo.isConnected) continue;
      const caja = nodo.getBoundingClientRect();
      const salto = top - (caja.top - techoNuevo);
      saltos.set(nodo, salto);
      if (enPantalla(caja.top, caja.bottom + Math.max(0, salto))) visibles.add(nodo);
    }
    for (const [nodo, salto] of saltos) {
      if (!visibles.has(nodo)) continue;
      // Si la caja que lo contiene también sube, aquí va solo la diferencia.
      let padre = nodo.parentElement;
      while (padre && padre !== raiz && !visibles.has(padre)) padre = padre.parentElement;
      const propio = salto - (saltos.get(padre) || 0);
      if (Math.abs(propio) < 1) continue;
      nodo.animate([{ transform: `translateY(${propio}px)` }, { transform: "none" }], { duration: SUBE_MS, easing: CURVA });
    }
    salen.forEach((dato) => despedir(dato, raiz));
  });
  const reloj = setTimeout(() => observador.disconnect(), ESPERA_MS);
  function terminar() {
    clearTimeout(reloj);
    observador.disconnect();
  }
  observador.observe(raiz, { childList: true, subtree: true });
}

/** «Pagado» confirma con un gesto corto; solo al marcar, no al abrir la lista. */
export function confirmarMarca(casilla) {
  if (!casilla.animate || sinMovimiento()) return;
  casilla.animate([{ scale: 0.75 }, { scale: 1.2, offset: 0.55 }, { scale: 1 }], { duration: SUBE_MS, easing: "ease-out" });
}

/**
 * Dónde estaba cada vista. Va aparte porque Semana y Día se montan de nuevo en
 * cada cambio; la vista (`.s-view`) sigue siendo la misma, y al llegar desde
 * otra pantalla es nueva y ya trae su propia entrada.
 */
const lugares = new WeakMap();

/**
 * Al pasar de un mes (semana, día) a otro, el contenido entra desde el lado
 * hacia el que vas. La barra de arriba se queda quieta: es donde está el dedo.
 * @param {"mes"|"semana"|"dia"} pantalla
 * @param {number|null} orden  crece hacia adelante en el tiempo
 * @returns ref para la caja `.s-stack` de la pantalla
 */
export function useEntradaLateral(pantalla, orden) {
  const raiz = useRef(null);
  useLayoutEffect(() => {
    const vista = raiz.current?.closest(".s-view");
    if (!vista || orden == null) return;
    const antes = lugares.get(vista);
    lugares.set(vista, { pantalla, orden });
    if (antes?.pantalla !== pantalla || antes.orden === orden || !vista.animate || sinMovimiento()) return;
    const lado = orden > antes.orden ? 14 : -14;
    const cajas = [...raiz.current.children]
      .filter((nodo) => !nodo.matches(".s-mes-bar, .s-mes-weeks"))
      .map((nodo) => [nodo, nodo.getBoundingClientRect()]);
    for (const [nodo, caja] of cajas) {
      if (!enPantalla(caja.top, caja.bottom)) continue;
      nodo.animate([{ opacity: 0.35, transform: `translateX(${lado}px)` }, { opacity: 1, transform: "none" }], { duration: ENTRA_MS, easing: CURVA });
    }
  }, [pantalla, orden]);
  return raiz;
}

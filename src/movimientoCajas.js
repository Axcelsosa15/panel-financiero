import { useLayoutEffect, useRef } from "react";

/**
 * Mover, quitar o agregar una caja (un widget de Hoy, un panel del layout):
 * cada una se desliza a su lugar nuevo en vez de saltar. Solo cambia lo que se
 * ve; el orden se guarda igual y al momento. Las cajas se reconocen por su
 * nombre en `data-mueve`, no por su nodo: React puede volver a crear una
 * tarjeta al cambiarla de grupo y aun así se desliza.
 */
const CURVA = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const MUEVE_MS = 200;
const ENTRA_MS = 160;
const SE_VA_MS = 120;
/** Si el cambio no llegó a la pantalla en esto, no se mueve nada. */
const ESPERA_MS = 1000;
/** Lo mínimo a la vista de la caja movida: su barra de botones. */
const BARRA = 60;

const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const enPantalla = (caja) => caja.bottom > 0 && caja.top < window.innerHeight && caja.height > 0;
const cajasDe = (raiz) => [...raiz.querySelectorAll("[data-mueve]")];
const claveDe = (nodo) => nodo?.closest("[data-mueve]")?.dataset.mueve;
const nombreDe = (boton) => boton.getAttribute("aria-label") || boton.textContent;
const limite = (valor, tope) => Math.max(-tope, Math.min(tope, valor));

/** Copia que se queda desvaneciéndose donde estaba la caja: nadie la lee ni la toca. */
function copiaDe(nodo) {
  const copia = nodo.cloneNode(true);
  for (const parte of [copia, ...copia.querySelectorAll("*")]) {
    // Sin `name`, un radio copiado no le quita la marca al de verdad.
    for (const { name } of [...parte.attributes]) if (name === "id" || name === "name" || name.startsWith("data-")) parte.removeAttribute(name);
  }
  copia.setAttribute("aria-hidden", "true");
  copia.inert = true;
  copia.classList.add("caja-sale");
  return copia;
}

function despedir({ copia, caja }, raiz) {
  Object.assign(copia.style, {
    position: "fixed", top: `${caja.top}px`, left: `${caja.left}px`, width: `${caja.width}px`, height: `${caja.height}px`,
    margin: "0", boxSizing: "border-box", pointerEvents: "none", zIndex: "0",
  });
  raiz.append(copia);
  const adios = copia.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SE_VA_MS, easing: "ease-out", fill: "forwards" });
  adios.onfinish = () => copia.remove();
  adios.oncancel = () => copia.remove();
}

/** El foco sigue al botón que tocaste, aunque su tarjeta se haya creado de nuevo. */
function devolverFoco({ boton, clave, vecina }, porClave) {
  if (document.activeElement === boton && !boton.disabled) return;
  const botones = [...(porClave.get(clave) || porClave.get(vecina))?.querySelectorAll("button") || []];
  // Si quitaste la tarjeta, sigue el mismo botón de la que ocupó su lugar.
  const igual = botones.find((otro) => (porClave.has(clave) ? nombreDe(otro) === nombreDe(boton) : otro.className === boton.className)) || botones[0];
  // Llegó al borde y su flecha se apagó: queda la otra.
  const destino = igual?.disabled ? [...igual.parentElement.querySelectorAll("button")].find((otro) => !otro.disabled) : igual;
  destino?.focus({ preventScroll: true });
}

/**
 * Cuánto falta para que se vea la caja que moviste. Lo que tapan la barra de
 * arriba y lo que flota abajo lo dice su CSS (`scroll-margin`).
 */
function faltaPara(nodo) {
  const { top } = nodo.getBoundingClientRect();
  const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(nodo);
  const techo = parseFloat(scrollMarginTop) || 0;
  const piso = window.innerHeight - (parseFloat(scrollMarginBottom) || 0) - BARRA;
  return top < techo ? top - techo : Math.max(0, top - piso);
}

/**
 * @param {React.RefObject<HTMLElement>} raiz  caja que contiene los `[data-mueve]`
 * @returns {{reacomodar: (fija?: (boton: Element|null) => string) => void, alTocar: (event) => void}}
 *   `reacomodar` se llama justo antes de cambiar el orden. `fija` dice qué
 *   (selector) no debe cambiar de sitio en la pantalla; sin ella la página no se
 *   desplaza. `alTocar` va en `onClickCapture` de la raíz: Safari no enfoca los
 *   botones al tocarlos, y hace falta saber cuál fue.
 */
export function useReacomodo(raiz) {
  const pendiente = useRef(null);
  const vivas = useRef(new Map());
  const tocado = useRef(null);

  useLayoutEffect(() => {
    const antes = pendiente.current;
    pendiente.current = null;
    const caja = raiz.current;
    if (!antes || !caja || performance.now() - antes.cuando > ESPERA_MS) return;

    const nodos = cajasDe(caja);
    const porClave = new Map(nodos.map((nodo) => [nodo.dataset.mueve, nodo]));
    // Una tarjeta recién creada trae su propia entrada; aquí no está entrando, se está moviendo.
    for (const nodo of nodos) for (const vieja of nodo.getAnimations?.() || []) vieja.cancel();

    // La página se queda donde estaba; en el editor, el editor bajo el dedo.
    const fija = antes.fija && caja.querySelector(antes.fija);
    const corrida = fija ? fija.getBoundingClientRect().top - antes.fijaTop : antes.scroll - window.scrollY;
    if (Math.abs(corrida) >= 1) window.scrollBy({ top: corrida, behavior: "instant" });
    const movida = !fija && porClave.get(antes.clave);
    const falta = movida ? faltaPara(movida) : 0;
    if (falta) window.scrollBy({ top: falta, behavior: "instant" });
    if (antes.conFoco) devolverFoco(antes, porClave);
    if (!caja.animate || sinMovimiento()) return;

    // Primero se mide todo y después se anima: así hay un solo cálculo de layout.
    const ahora = new Map(nodos.map((nodo) => [nodo, nodo.getBoundingClientRect()]));
    const saltos = new Map();
    for (const [nodo, donde] of ahora) {
      const previa = antes.cajas.get(nodo.dataset.mueve);
      if (previa) saltos.set(nodo, { x: previa.left - donde.left, y: previa.top - donde.top });
    }
    for (const [nodo, donde] of ahora) {
      const clave = nodo.dataset.mueve;
      const previa = antes.cajas.get(clave);
      if (!enPantalla(donde) && !(previa && enPantalla(previa))) continue;
      if (!previa) {
        nodo.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: ENTRA_MS, easing: CURVA });
        continue;
      }
      // Si la caja que la contiene también se mueve, aquí va solo la diferencia.
      const madre = saltos.get(nodo.parentElement.closest("[data-mueve]")) || { x: 0, y: 0 };
      const x = limite(saltos.get(nodo).x - madre.x, window.innerWidth);
      const y = limite(saltos.get(nodo).y - madre.y, window.innerHeight);
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      const viaje = nodo.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: MUEVE_MS, easing: CURVA });
      if (clave !== antes.clave) continue;
      // La que moviste pasa por encima de las demás.
      nodo.style.zIndex = "2";
      vivas.current.set(nodo, viaje);
      viaje.onfinish = viaje.oncancel = () => {
        if (vivas.current.get(nodo) !== viaje) return;
        vivas.current.delete(nodo);
        nodo.style.zIndex = "";
      };
    }
    for (const [clave, copia] of antes.copias) if (!porClave.has(clave)) despedir({ copia: copia(), caja: antes.cajas.get(clave) }, caja);
  });

  const alTocar = (event) => {
    tocado.current = event.target.closest?.("button") || null;
    // Solo cuenta para lo que hace este mismo toque.
    setTimeout(() => { tocado.current = null; }, 0);
  };
  const reacomodar = (cual) => {
    const caja = raiz.current;
    if (!caja) return;
    const boton = tocado.current;
    const fija = cual?.(boton) || "";
    const nodos = cajasDe(caja);
    const clave = claveDe(boton);
    const lugar = nodos.findIndex((nodo) => nodo.dataset.mueve === clave);
    const nodoFijo = fija ? caja.querySelector(fija) : null;
    pendiente.current = {
      cuando: performance.now(),
      boton,
      clave,
      vecina: (nodos[lugar + 1] || nodos[lugar - 1])?.dataset.mueve,
      conFoco: !!clave && document.activeElement === boton,
      scroll: window.scrollY,
      fija: nodoFijo ? fija : "",
      fijaTop: nodoFijo?.getBoundingClientRect().top,
      // A media animación se mide donde se ve, no donde va a quedar: otro toque sigue desde ahí.
      cajas: new Map(nodos.map((nodo) => [nodo.dataset.mueve, nodo.getBoundingClientRect()])),
      // Solo se copia lo que de verdad se fue, así que aquí queda la receta. El nodo quitado
      // conserva su contenido aunque ya no esté en la página.
      copias: nodos.filter((nodo) => enPantalla(nodo.getBoundingClientRect())).map((nodo) => [nodo.dataset.mueve, () => copiaDe(nodo)]),
    };
  };
  return { reacomodar, alTocar };
}

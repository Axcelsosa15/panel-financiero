import { startTransition, useEffect, useRef, useState } from "react";
import { anchorRecordId } from "./hashRoute.js";
import { recargaPendiente } from "./scrollRecarga.js";
import { sessionTrail } from "./simple/navMemory.js";

/** La primera tanda llena la pantalla; las demás entran sin tirones. */
const TANDAS = [14, 80, 160, 260, Infinity];
/** La segunda tanda espera a que la pantalla termine de entrar (--t-pantalla). */
const ENTRADA_MS = 180;
const TODAS = TANDAS.length - 1;

const tandaInicial = () => (anchorRecordId("mov") != null || sessionTrail.restorationScroll() > 0 || recargaPendiente() ? TODAS : 0);

/**
 * Cuántas filas pintar ya. Un mes de 360 movimientos son 2,500 campos: pintarlos
 * de una vez congelaba la pantalla al abrirlo. Primero sale lo que se ve y el
 * resto entra por tandas, en transiciones que React corta si tocas algo.
 *
 * Con un sitio profundo al que ir (enlace a un movimiento, posición de
 * historial mayor que cero o recarga con scroll) se pintan todas de una vez:
 * si faltan filas, no hay adónde bajar. Volver al inicio conserva las tandas.
 */
export function useFilasPorPartes(clave) {
  const [avance, setAvance] = useState(() => ({ clave, tanda: tandaInicial() }));
  // Otro mes en la misma pantalla: se empieza de nuevo antes de pintar.
  if (avance.clave !== clave) setAvance({ clave, tanda: tandaInicial() });
  else if (avance.tanda !== TODAS && tandaInicial() === TODAS) setAvance({ clave, tanda: TODAS });
  const { tanda } = avance;
  useEffect(() => {
    if (tanda === TODAS) return undefined;
    let timer = 0;
    // Entre tanda y tanda se pinta un cuadro: así lo que ya está sale primero.
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => startTransition(() => setAvance({ clave, tanda: tanda + 1 })), tanda === 0 ? ENTRADA_MS : 0);
    });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [clave, tanda]);
  return TANDAS[tanda];
}

/**
 * Baja hasta un movimiento cuando su fila ya está pintada. La fila puede tardar:
 * una búsqueda la escondía o su tanda no ha llegado. Devuelve un ref: pon el id.
 */
export function useBajarAMovimiento() {
  const destino = useRef(null);
  // Sin dependencias a propósito: mira después de cada pintado hasta encontrarla.
  useEffect(() => {
    if (destino.current == null) return;
    const fila = document.getElementById(`mov-${destino.current}`);
    if (!fila) return;
    destino.current = null;
    window.requestAnimationFrame(() => fila.scrollIntoView({ block: "center" }));
  });
  return destino;
}

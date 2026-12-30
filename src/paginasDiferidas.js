import { lazy as reactLazy } from "react";

/**
 * React.lazy que además se puede adelantar. El arranque sigue sin ejecutar las
 * páginas; con la app ya abierta se traen a memoria en ratos libres. Sin eso, la
 * primera visita a cada pestaña borraba la página, enseñaba el esqueleto unos
 * cuadros y volvía a pintar, y se repetía entera después de cada actualización.
 */
const pendientes = [];

export function lazy(cargar) {
  let modulo = null;
  pendientes.push(() => cargar().then((traido) => { modulo = traido; }));
  // Ya en memoria: se entrega en el acto (sin promesa), para que React no llegue
  // a suspender. Una promesa resuelta aún enseñaría el esqueleto un cuadro.
  return reactLazy(() => (modulo ? { then: (listo) => listo(modulo) } : cargar()));
}

const enUnRatoLibre = (hacer) => (window.requestIdleCallback
  ? window.requestIdleCallback(hacer, { timeout: 2000 })
  : setTimeout(hacer, 60));

/**
 * Espera a que el service worker de esta versión ya mande: desde ahí las páginas
 * salen de su caché. Antes, adelantarlas le quitaría red a la copia para abrir
 * sin internet y, si la red se cae a medias, el navegador recuerda el fallo.
 */
async function copiaLista() {
  const sw = navigator.serviceWorker;
  if (!sw) return false;
  const registro = await sw.ready;
  if (!sw.controller || registro.installing || registro.waiting) {
    await new Promise((listo) => { sw.addEventListener("controllerchange", listo, { once: true }); });
  }
  return true;
}

/** Una página por rato libre, para no trabar un toque. Devuelve cómo pararlo. */
export function precargarPaginas() {
  let parado = false;
  const siguiente = () => enUnRatoLibre(async () => {
    if (parado || !pendientes.length) return;
    try {
      await pendientes[0]();
      pendientes.shift();
      siguiente();
    } catch { /* No se insiste; al visitarla se pide como siempre. */ }
  });
  copiaLista().then((lista) => { if (lista) siguiente(); }, () => {});
  return () => { parado = true; };
}

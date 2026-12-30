/**
 * Lo que se siente roto aunque no lance ningún error: la pantalla no responde,
 * salta sola, parpadea, se recarga en bucle o no llega a salir. Va al mismo
 * registro que los errores (registroErrores.js).
 *
 * Umbrales altos a propósito: aquí entra lo que una persona nota, no cada
 * milisegundo. Los saltos y los bloqueos sin toque solo los mide Chrome.
 */
import { AUTO_UPDATE_TRIED_KEY } from "./appUpdate.js";
import { anotarSenal } from "./registroErrores.js";

/** Al abrir todo se mueve y tarda: eso no es un fallo. */
const ARRANQUE_MS = 5000;
/** Para entonces las páginas ya se precargaron (paginasDiferidas.js). */
const PRECARGA_MS = 15000;
const TOQUE_MS = 1000;
const BLOQUEO_MS = 1500;
/** Más que esto es la computadora dormida, no la app. */
const DORMIDA_MS = 60000;
const SALTO = 0.25;
/** Lo mismo que Chrome da de margen tras un toque. */
const CAMBIO_MS = 500;
const RECARGAS = 4;
const RECARGAS_MS = 60000;
const CARGAS_KEY = "panel.cargas";
/** Quién cerró la página anterior. Si falta, murió sin despedirse (el navegador la tumbó). */
const SALIDA_KEY = "panel.salida";
const SALIDAS = { app: "la pidió la app", duda: "no se sabe quién recargó" };
/** Las pruebas de navegador lo ponen en sessionStorage para encender esto. */
const FORZAR_KEY = "panel.vigilar";

let activo = false;

/** Etiqueta y clases, nunca el texto: podría llevar nombres o montos. */
function nodo(elemento) {
  const base = elemento?.nodeType === 1 ? elemento : elemento?.parentElement;
  if (!base) return "?";
  const clases = String(base.getAttribute("class") || "").split(/\s+/).filter(Boolean).slice(0, 3).join(".");
  return `${base.tagName.toLowerCase()}${clases ? `.${clases}` : ""}`;
}

function observar(tipo, alVer, extra = {}) {
  try {
    if (!PerformanceObserver.supportedEntryTypes?.includes(tipo)) return;
    new PerformanceObserver((lista) => { for (const entrada of lista.getEntries()) alVer(entrada); }).observe({ type: tipo, ...extra });
  } catch { /* Este navegador no lo mide. */ }
}

/** Ratos en que esperar no es culpa de la app: un «¿seguro?» abierto o la pestaña escondida. */
const pausas = [];
function pausa(inicio, fin) {
  pausas.push([inicio, fin]);
  if (pausas.length > 10) pausas.shift();
}
const huboPausa = (inicio, fin) => document.hidden || pausas.some(([a, b]) => a <= fin && b >= inicio);

function vigilarPausas() {
  document.addEventListener("visibilitychange", () => pausa(performance.now(), performance.now()));
  for (const nombre of ["confirm", "alert", "prompt", "print"]) {
    const original = window[nombre];
    if (typeof original !== "function") continue;
    window[nombre] = (...datos) => {
      const inicio = performance.now();
      try { return original.apply(window, datos); } finally { pausa(inicio, performance.now()); }
    };
  }
}

function vigilarBloqueos() {
  let ultimo = -Infinity;
  const anotar = (inicio, ms, detalle) => {
    const fin = inicio + ms;
    if (inicio < ARRANQUE_MS || ms > DORMIDA_MS || huboPausa(inicio, fin)) return;
    // Un toque deja varias entradas y además su bloqueo: es una sola vez.
    if (inicio < ultimo) return;
    ultimo = fin + 500;
    anotarSenal("congelada", "La pantalla dejó de responder", `${Math.round(ms)} ms · ${detalle}`);
  };
  observar("event", (e) => { if (e.duration >= TOQUE_MS) anotar(e.startTime, e.duration, `${e.name} en ${nodo(e.target)}`); }, { durationThreshold: TOQUE_MS });
  observar("longtask", (e) => { if (e.duration >= BLOQUEO_MS) anotar(e.startTime, e.duration, "sin toque"); });
}

function vigilarSaltos() {
  // La misma cuenta de Chrome (CLS): movimientos seguidos sin que nadie tocara.
  let suma = 0;
  let primero = 0;
  let anterior = 0;
  let avisado = false;
  // Atrás, el selector del teléfono o el dictado los usa la persona, pero Chrome no ve un toque.
  let cambio = -Infinity;
  for (const evento of ["hashchange", "input", "change"]) {
    window.addEventListener(evento, () => { cambio = performance.now(); }, true);
  }
  observar("layout-shift", (e) => {
    if (e.hadRecentInput || e.startTime < ARRANQUE_MS) return;
    // Sale negativo si hubo otro cambio (Enter, otra letra) antes de llegar este aviso.
    if (e.startTime - cambio < CAMBIO_MS) return;
    if (e.startTime - anterior > 1000 || e.startTime - primero > 5000) { suma = 0; primero = e.startTime; avisado = false; }
    anterior = e.startTime;
    suma += e.value;
    if (avisado || suma < SALTO) return;
    avisado = true;
    anotarSenal("salto", "La pantalla se movió sola", `${Math.round(suma * 100)} % de la pantalla · ${(e.sources || []).slice(0, 3).map((s) => nodo(s.node)).join(", ")}`);
  });
}

/**
 * F5 y el botón del navegador no lanzan «navigate»; location.reload() sí. Eso
 * separa a la persona de la app. Donde no exista esa API queda en duda.
 */
function vigilarSalida() {
  const { navigation } = /** @type {any} */ (window);
  let salida = navigation ? "persona" : "duda";
  navigation?.addEventListener("navigate", (e) => { if (e.navigationType === "reload") salida = "app"; });
  window.addEventListener("pagehide", () => {
    try { sessionStorage.setItem(SALIDA_KEY, salida); } catch { /* Sin sessionStorage no se cuenta. */ }
  });
}

function vigilarRecargas() {
  try {
    const ahora = Date.now();
    const salida = sessionStorage.getItem(SALIDA_KEY);
    sessionStorage.removeItem(SALIDA_KEY);
    // Recargar a mano no es un fallo: la cuenta empieza de nuevo.
    const previas = salida === "persona" ? [] : JSON.parse(sessionStorage.getItem(CARGAS_KEY) || "[]");
    const cargas = [...(Array.isArray(previas) ? previas : []), ahora].filter((t) => ahora - t < RECARGAS_MS);
    if (cargas.length < RECARGAS) {
      sessionStorage.setItem(CARGAS_KEY, JSON.stringify(cargas));
      return;
    }
    sessionStorage.removeItem(CARGAS_KEY);
    const navegacion = /** @type {PerformanceNavigationTiming|undefined} */ (performance.getEntriesByType("navigation")[0]);
    const actualizo = Number(String(sessionStorage.getItem(AUTO_UPDATE_TRIED_KEY) || "").split("@").pop());
    anotarSenal("recargas", "La app se recargó varias veces en un minuto", [
      `${cargas.length} veces en ${Math.round((ahora - cargas[0]) / 1000)} s`,
      navegacion?.type || "",
      SALIDAS[salida] || "la página se cerró de golpe",
      ahora - actualizo < RECARGAS_MS ? "con actualización automática" : "sin actualización automática",
    ].filter(Boolean).join(" · "));
  } catch { /* Sin sessionStorage no se puede contar. */ }
}

function vigilarBlanco() {
  setTimeout(() => {
    if (document.hidden) return;
    if (!document.getElementById("root")?.textContent?.trim()) anotarSenal("blanco", "La app abrió en blanco");
  }, 10000);
}

/**
 * El esqueleto gris salió en vez de la página. Un instante es un parpadeo;
 * varios segundos, una página que no abre. Devuelve a quién avisar al quitarlo.
 */
export function esqueletoVisto() {
  const inicio = performance.now();
  return () => {
    const ms = performance.now() - inicio;
    if (!activo || inicio < PRECARGA_MS || huboPausa(inicio, inicio + ms)) return;
    if (ms < 400) anotarSenal("parpadeo", "La página se borró un instante al abrirla", `${Math.round(ms)} ms`);
    else if (ms > 3000) anotarSenal("lenta", "Una página tardó en abrir", `${Math.round(ms)} ms`);
  };
}

export function vigilarExperiencia() {
  try {
    // Un robot que prueba la app no es una persona usándola: ensuciaría la lista.
    let forzado = false;
    try { forzado = sessionStorage.getItem(FORZAR_KEY) === "1"; } catch { /* sin almacenamiento */ }
    if (navigator.webdriver && !forzado) return;
    activo = true;
    vigilarPausas();
    vigilarBloqueos();
    vigilarSaltos();
    vigilarRecargas();
    vigilarSalida();
    vigilarBlanco();
  } catch { /* Vigilar nunca impide abrir la app. */ }
}

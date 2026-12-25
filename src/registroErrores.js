/**
 * Registro de fallos (TD7): si algo se rompe en el teléfono, queda anotado.
 *
 * Se guarda primero en el aparato (funciona sin internet y sin sesión) y sube a
 * `panel_errors` después de una sincronización. Lleva solo texto técnico:
 * nunca el hogar, y antes de guardar se tapan montos, correos y claves.
 *
 * Nada de aquí puede romper la app: todo falla en silencio.
 */
import { errorSummary } from "./errorSummary.js";
import { isNetworkFailure } from "./sync/authMessages.js";

export const ERRORES_KEY = "panel-financiero-errores-v1";
const MAX_COLA = 20;
const MAX_VISTOS = 50;
/** Quedarse sin red no es un fallo de la app, y ResizeObserver avisa sin que nada se rompa. */
const RUIDO = /ResizeObserver loop|^Script error\.?$|AbortError|aborted/i;

/** Tapa lo que podría ser de la persona: montos, correos, claves y lo que va tras «?». */
export function limpiar(texto) {
  return String(texto ?? "")
    .replace(/eyJ[\w-]+(\.[\w-]+)*/g, "[clave]")
    .replace(/[^\s@"'(]+@[^\s@"')]+\.[a-z]{2,}/gi, "[correo]")
    .replace(/\?[^\s)"':]*/g, "")
    .replace(/-?\$\s?\d[\d.,]*/g, "[monto]")
    .replace(/\b\d{1,3}(,\d{3})+(\.\d+)?\b|\b\d+\.\d{1,2}\b/g, "[monto]");
}

function leer() {
  try {
    const guardado = JSON.parse(localStorage.getItem(ERRORES_KEY) || "null");
    if (Array.isArray(guardado?.cola) && guardado.vistos && typeof guardado.vistos === "object") return guardado;
  } catch {
    // ilegible: se empieza de nuevo
  }
  return { cola: [], vistos: {} };
}

function guardar(registro) {
  try {
    localStorage.setItem(ERRORES_KEY, JSON.stringify(registro));
  } catch {
    // sin espacio: el hogar va primero
  }
}

const firmaDe = (fallo) => `${fallo.origen}|${fallo.mensaje}|${fallo.ruta}`;

/** El archivo principal lleva un hash por build: dice qué versión falló. */
function version() {
  const src = document.querySelector('script[type="module"][src]')?.getAttribute("src") || "";
  return src.split("/").pop().slice(0, 60) || null;
}

/** @param {"pantalla"|"codigo"|"promesa"|"sync"} origen */
export function anotarError(error, origen) {
  try {
    const crudo = errorSummary(error);
    if (RUIDO.test(crudo) || error?.name === "AbortError" || isNetworkFailure(error)) return;
    const fallo = {
      ocurrio_at: new Date().toISOString(),
      origen,
      // En el mensaje sobran los números largos; en la pila son líneas de código.
      mensaje: limpiar(crudo).replace(/\d{3,}/g, "[n]").slice(0, 300) || "Error sin mensaje",
      pila: limpiar(error?.stack).slice(0, 1500) || null,
      ruta: limpiar(window.location.hash).slice(0, 120) || null,
      version: version(),
      aparato: window.matchMedia("(max-width: 760px)").matches ? "móvil" : "computadora",
      veces: 1,
    };
    const registro = leer();
    const firma = firmaDe(fallo);
    const repetido = registro.cola.find((otro) => firmaDe(otro) === firma);
    if (repetido) {
      repetido.veces = Math.min(repetido.veces + 1, 100000);
    } else {
      // El mismo fallo sube una vez al día: uno en bucle no llena nada.
      if (registro.vistos[firma] === fallo.ocurrio_at.slice(0, 10)) return;
      registro.cola = [...registro.cola, fallo].slice(-MAX_COLA);
    }
    guardar(registro);
  } catch {
    // anotar un fallo nunca provoca otro
  }
}

let subiendo = false;

/** Sube lo anotado. Si la tabla no existe o algo falla, queda para la próxima. */
export async function subirErrores(supabase) {
  if (subiendo) return;
  subiendo = true;
  try {
    const { cola } = leer();
    if (!cola.length) return;
    const { error } = await supabase.from("panel_errors").insert(cola);
    if (error) return;
    // Se vuelve a leer: pudo entrar otro fallo mientras subía.
    const ahora = leer();
    const subidas = new Set(cola.map(firmaDe));
    const vistos = Object.entries(ahora.vistos).concat(cola.map((fallo) => [firmaDe(fallo), fallo.ocurrio_at.slice(0, 10)]));
    guardar({ cola: ahora.cola.filter((fallo) => !subidas.has(firmaDe(fallo))), vistos: Object.fromEntries(vistos.slice(-MAX_VISTOS)) });
  } catch {
    // sin red: queda para la próxima
  } finally {
    subiendo = false;
  }
}

export function vigilarErrores() {
  window.addEventListener("error", (event) => { if (event.error) anotarError(event.error, "codigo"); });
  window.addEventListener("unhandledrejection", (event) => anotarError(event.reason, "promesa"));
}

/** Lo anotado en este aparato que todavía no sube a la nube. */
export function fallosPendientes() {
  return leer().cola.map((fallo) => ({ ...fallo }));
}

const COLUMNAS = "ocurrio_at, origen, mensaje, ruta, version, aparato, veces";

/**
 * Los fallos más recientes que ya subieron (la nube guarda 200 por persona y
 * 90 días). RLS deja ver solo los propios. Lanza si no se pudo leer: la
 * tarjeta lo dice en vez de enseñar «sin fallos».
 */
export async function leerFallosNube(supabase, limite = 50) {
  const { data, error } = await supabase
    .from("panel_errors")
    .select(COLUMNAS)
    .order("id", { ascending: false })
    .limit(limite);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Junta lo del aparato y lo de la nube en una lista corta: el mismo fallo
 * (origen, mensaje y pantalla) es una fila que suma sus veces y recuerda la
 * última vez y en qué aparatos pasó. Lo más reciente va primero.
 */
export function juntarFallos(locales = [], nube = [], limite = 20) {
  const grupos = new Map();
  const sumar = (fallo, pendiente) => {
    if (!fallo || typeof fallo.mensaje !== "string") return;
    const firma = firmaDe(fallo);
    const veces = Number.isFinite(Number(fallo.veces)) && Number(fallo.veces) > 0 ? Number(fallo.veces) : 1;
    const cuando = String(fallo.ocurrio_at || "");
    const grupo = grupos.get(firma) || {
      firma,
      origen: fallo.origen,
      mensaje: fallo.mensaje,
      ruta: fallo.ruta || null,
      ultima: cuando,
      veces: 0,
      aparatos: [],
      versiones: [],
      pendiente: false,
    };
    grupo.veces += veces;
    if (cuando > grupo.ultima) grupo.ultima = cuando;
    if (fallo.aparato && !grupo.aparatos.includes(fallo.aparato)) grupo.aparatos.push(fallo.aparato);
    if (fallo.version && !grupo.versiones.includes(fallo.version)) grupo.versiones.push(fallo.version);
    if (pendiente) grupo.pendiente = true;
    grupos.set(firma, grupo);
  };
  for (const fallo of nube) sumar(fallo, false);
  for (const fallo of locales) sumar(fallo, true);
  return [...grupos.values()].sort((a, b) => (a.ultima < b.ultima ? 1 : a.ultima > b.ultima ? -1 : 0)).slice(0, limite);
}

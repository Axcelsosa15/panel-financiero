/**
 * Retos y lista de espera de 48 h (Hoy › Retos), guardados con el hogar.
 *
 * Viven en los ajustes, como el escenario de Cheque, para que viajen con el
 * respaldo, la importación y la nube sin tabla nueva. Lo que se guarda es lo
 * que la persona decidió; el avance (días limpios, cuánto llevas gastado, si ya
 * pasaron las 48 h) se calcula al abrir la pestaña y nunca se guarda.
 *
 * Nada de aquí es dinero: una compra en espera no es gasto hasta que se anota
 * en Hoy › Anotar, por el mismo camino que cualquier otro gasto.
 *
 * Lo usan los dos runtimes (server/index.js y src/clientStore.js) y la
 * importación (server/importModel.js), así que un JSON viejo sin `retos` entra
 * igual y uno con basura falla con un mensaje claro en vez de guardarse.
 */

import { optionalUserAmount } from "./fieldParsers.js";

export const RETO_TIPOS = ["sin-impulsos", "categoria", "manual"];
export const RETO_MAX_DIAS = 365;
export const RETO_DIAS = [3, 7, 14, 21, 30];
export const ESPERA_DECISIONES = ["comprar", "no"];
export const MAX_RETOS = 60;
export const MAX_ESPERA = 120;
const SECCIONES = ["fijo", "variable"];

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

function isDay(value) {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function isMoment(value) {
  return typeof value === "string" && ISO_TIME.test(value) && Number.isFinite(Date.parse(value));
}

function text(value, max) {
  const out = String(value ?? "").replace(/\s+/g, " ").trim();
  return out.length > max ? out.slice(0, max).trim() : out;
}

function positiveId(value, used, fail, what) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) fail(`${what} sin id válido`);
  if (used.has(id)) fail(`${what} con id repetido`);
  used.add(id);
  return id;
}

function money(value, fail, what, { optional = false, strict = false } = {}) {
  const missing = value == null || value === "" || (typeof value === "string" && !value.trim());
  if (missing) {
    if (optional) return null;
    fail(`${what}: falta el monto`);
  }
  const reject = message => fail(`${what}: el monto tiene que ser un número de 0 o más. ${message}`);
  // A finite numeric legacy value was already normalized, not newly typed.
  // Preserve old rounding while refusing any overflow before JSON can turn
  // Infinity into null and invalidate every other challenge.
  if (!strict && typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) reject("Número no válido");
    if (!Number.isSafeInteger(Math.round(value * 100))) reject("Monto demasiado grande");
    return Math.round(value * 100) / 100;
  }
  return optionalUserAmount(value, reject);
}

function normalizeReto(raw, used, fail, strict) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("Un reto no es válido");
  const id = positiveId(raw.id, used, fail, "Un reto");
  if (!RETO_TIPOS.includes(raw.tipo)) fail("Tipo de reto no válido");
  if (!isDay(raw.inicio)) fail("El reto necesita una fecha de inicio");
  const dias = Number(raw.dias);
  // The original templates remain backward compatible; explicitly named
  // personalized rules support arbitrary bounded civil-day durations.
  const nombre = raw.nombre == null ? "" : text(raw.nombre,80);
  const regla = raw.regla == null ? "" : text(raw.regla,240);
  const custom = raw.tipo === "manual" || Boolean(nombre);
  if (custom ? !Number.isInteger(dias) || dias < 1 || dias > RETO_MAX_DIAS : !RETO_DIAS.includes(dias))
    fail(custom ? `Un reto dura de 1 a ${RETO_MAX_DIAS} días` : `Un reto dura ${RETO_DIAS.join(", ")} días`);
  if (raw.tipo === "manual" && (!nombre || !regla)) fail("Escribe un nombre y una regla para el reto personal");
  const out = { id, tipo: raw.tipo, inicio: raw.inicio, dias, dejado: raw.dejado === true };
  if (nombre) out.nombre = nombre;
  if (regla) out.regla = regla;
  if (raw.tipo === "manual") {
    if (raw.objetivoDias != null) {
      if (typeof raw.objetivoDias !== "number" || !Number.isInteger(raw.objetivoDias) || raw.objetivoDias < 1 || raw.objetivoDias > dias)
        fail("El criterio debe pedir de 1 a la duración del reto en días");
      out.objetivoDias=raw.objetivoDias;
    }
    if (raw.marcas != null && !Array.isArray(raw.marcas)) fail("Las marcas del reto no son válidas");
    const marcas = raw.marcas || [];
    const seen = new Set();
    const inicioMs = Date.parse(raw.inicio+"T00:00:00Z");
    out.marcas = marcas.map(mark=>{
      if (!mark || typeof mark.cumplido !== "boolean" || !isDay(mark.date) || seen.has(mark.date))
        fail("Marca del reto no válida");
      const delta = (Date.parse(mark.date+"T00:00:00Z")-inicioMs)/86400000;
      if (delta < 0 || delta >= dias) fail("Marca fuera de la duración del reto");
      seen.add(mark.date);
      return {date:mark.date,cumplido:mark.cumplido};
    }).sort((a,b)=>a.date.localeCompare(b.date));
  }
  if (raw.tipo === "categoria") {
    const categoria = String(raw.categoria ?? "").trim();
    if (!categoria) fail("El reto de categoría necesita la categoría");
    const seccion = SECCIONES.includes(raw.seccion) ? raw.seccion : "variable";
    out.categoria = categoria;
    out.seccion = seccion;
    out.limite = money(raw.limite, fail, "El reto de categoría", {strict});
  }
  return out;
}

function normalizeEspera(raw, used, fail, strict) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("Una compra en espera no es válida");
  const id = positiveId(raw.id, used, fail, "Una compra en espera");
  const nombre = text(raw.nombre, 80);
  if (!nombre) fail("Escribe qué quieres comprar");
  if (!isMoment(raw.creado)) fail("La compra en espera necesita la hora en que la anotaste");
  const decision = raw.decision == null ? null : raw.decision;
  if (decision != null && !ESPERA_DECISIONES.includes(decision)) fail("Decisión no válida");
  const decidido = decision == null ? null : (isDay(raw.decidido) ? raw.decidido : null);
  if (decision != null && !decidido) fail("La decisión necesita su fecha");
  return {
    id,
    nombre,
    monto: money(raw.monto, fail, "La compra en espera", { optional: true, strict }),
    creado: raw.creado,
    decision,
    decidido,
  };
}

/**
 * @param {unknown} raw  { retos: [...], espera: [...] } o null
 * @param {(message: string) => never} fail
 * @returns {{ retos: object[], espera: object[] } | null}  null cuando no hay nada
 */
export function normalizeRetos(raw, fail, {strict = false} = {}) {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) fail("Los retos no son válidos");
  const retosIn = raw.retos == null ? [] : raw.retos;
  const esperaIn = raw.espera == null ? [] : raw.espera;
  if (!Array.isArray(retosIn) || !Array.isArray(esperaIn)) fail("Los retos no son válidos");
  if (retosIn.length > MAX_RETOS) fail(`Caben hasta ${MAX_RETOS} retos`);
  if (esperaIn.length > MAX_ESPERA) fail(`Caben hasta ${MAX_ESPERA} compras en espera`);
  const retoIds = new Set();
  const esperaIds = new Set();
  const retos = retosIn.map((row) => normalizeReto(row, retoIds, fail, strict));
  const espera = esperaIn.map((row) => normalizeEspera(row, esperaIds, fail, strict));
  if (!retos.length && !espera.length) return null;
  return { retos, espera };
}

/**
 * Lectura tolerante para lo que ya está guardado: si algo viejo o roto no pasa
 * la validación, la pestaña arranca vacía en vez de tumbar el panel entero.
 */
export function leerRetos(raw) {
  try {
    return normalizeRetos(raw, (message) => {
      throw new Error(message);
    });
  } catch {
    return null;
  }
}


/** A named category is a reference: rename its matching challenges only,
 * never challenge types/labels for another section or free-text purchases. */
export function renameRetoCategory(raw, oldName, newName, section) {
  if (!raw || !section || oldName === newName) return raw;
  return {...raw, retos:raw.retos.map(reto=>reto.tipo==="categoria" && reto.seccion===section && reto.categoria===oldName
    ? {...reto,categoria:newName} : reto)};
}

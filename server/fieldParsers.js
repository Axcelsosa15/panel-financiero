/**
 * Parseo y enums compartidos por los dos almacenes.
 *
 * Antes este bloque estaba duplicado palabra por palabra en server/index.js y
 * src/clientStore.js. Esa copia es la causa de fondo de los desajustes entre el
 * runtime Node (SQLite) y el de Pages (localStorage): cambiar una regla en un
 * lado dejaba el otro aceptando datos distintos. Aquí hay una sola versión.
 *
 * Cada parser recibe `fail` porque el error es distinto en cada runtime:
 * el servidor le cuelga un status HTTP y el cliente solo lanza. Es el mismo
 * patrón que ya usaba validation.js (assertApr).
 */

export const SECTIONS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);
export const ACCOUNT_KINDS = new Set(["efectivo", "banco", "tarjeta", "otro"]);
export const PROP_STATUSES = new Set(["activa", "aprobada", "pagada", "quemada"]);
export const ASSET_CLASSES = new Set(["efectivo_broker", "acciones", "fondos", "crypto", "otro"]);
export const GROUPS = new Set(["fijo", "variable", "ahorro", "ingreso", "metodo"]);
export const BUDGET_GROUPS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);

/** Hora local del movimiento, independiente de la fecha contable. */
export function optionalTime(value, fail) {
  if (isEmpty(value)) return null;
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) fail("Hora no válida");
  return value.length === 5 ? value + ":00" : value;
}

/** Alta desde un movimiento: se valida antes de crear y vincular. */
export function parseNewTxnAccount(body, accounts, fail) {
  if (!isEmpty(body.accountId)) fail("Elige una cuenta existente o crea una nueva, no ambas");
  const input = body.newAccount;
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("Cuenta nueva no válida");
  const name = String(input.name || "").trim();
  if (!name) fail("Ponle nombre a la cuenta");
  if (!ACCOUNT_KINDS.has(input.kind)) fail("Tipo de cuenta no válido");
  if (accounts.some((a) => a.name.trim().toLowerCase() === name.toLowerCase())) fail("Ya existe una cuenta con ese nombre; selecciónala");
  return { name, kind: input.kind, openingBalance: optionalNumber(input.openingBalance, fail) };
}

export function isEmpty(value) {
  return value == null || value === "";
}

/**
 * Número opcional tolerante con lo que se teclea de verdad:
 * «1,234.56» (miles con coma) y «1,5» (coma decimal) entran igual.
 * @param {(message: string) => never} fail
 */
export function optionalNumber(value, fail) {
  if (isEmpty(value)) return null;
  let text = String(value).trim().replace(/\s/g, "");
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, "");
  else text = text.replace(",", ".");
  const number = Number(text);
  if (!Number.isFinite(number)) fail("Número no válido");
  return number;
}

/** Tope de un monto: nadie anota más de cien millones en este panel. */
export const AMOUNT_MAX = 100_000_000;

/**
 * Monto de dinero con la misma regla en todo el panel (los dos almacenes, cada
 * formulario y el JSON importado): número opcional, sin negativos salvo donde
 * se pide (saldo inicial de una cuenta, mover lo apartado), máximo 2 decimales
 * y un tope. Antes cada formulario decidía: unos quitaban el «-», otros no.
 * @param {(message: string) => never} fail
 * @param {{ allowNegative?: boolean }} [options]
 */
export function optionalAmount(value, fail, { allowNegative = false } = {}) {
  const number = optionalNumber(value, fail);
  if (number == null) return null;
  if (number < 0 && !allowNegative) fail("El monto no puede ser negativo");
  if (Math.abs(number) > AMOUNT_MAX) fail("Ese monto es demasiado grande (máximo $100,000,000)");
  const cents = Math.round(number * 100);
  if (Math.abs(cents - number * 100) > 1e-6) fail("Usa máximo 2 decimales en el monto");
  return cents / 100;
}

/**
 * Lo que se tecleó en un formulario, con la misma regla que el almacén.
 * Convertir antes con replace(",", ".") volvía «1,250» un 1.25.
 * @returns {{ value: number | null, error: string }}
 */
export function leerMonto(value) {
  // «1.250» puede ser mil doscientos cincuenta o uno con veinticinco: no se adivina.
  if (/^\s*\d{1,3}(\.\d{3})+\s*$/.test(String(value ?? ""))) {
    const texto = String(value).trim();
    return { value: null, error: `«${texto}» no queda claro. Escríbelo sin punto de miles: ${texto.replace(/\./g, "")}` };
  }
  try {
    return { value: optionalAmount(value, (message) => { throw new Error(message); }), error: "" };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

export function optionalText(value) {
  if (isEmpty(value)) return null;
  return String(value);
}

/** @param {(message: string) => never} fail */
export function optionalDate(value, fail) {
  if (isEmpty(value)) return null;
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) fail("Fecha no válida");
  return text;
}

/** @param {(message: string) => never} fail */
export function optionalDay(value, fail) {
  if (isEmpty(value)) return null;
  const day = Number(value);
  if (!Number.isInteger(day) || day < 1 || day > 31) fail("El día tiene que estar entre 1 y 31");
  return day;
}

/**
 * Meses de atraso: entero 0–600 (50 años). No acepta decimales: «2.5 meses
 * atrasado» no existe como dato, se redondea al ciclo vencido.
 * @param {(message: string) => never} fail
 */
export function optionalMonths(value, fail) {
  if (isEmpty(value)) return null;
  const months = Number(value);
  if (!Number.isInteger(months) || months < 0 || months > 600) {
    fail("Los meses atrasados tienen que ser un entero entre 0 y 600");
  }
  return months;
}

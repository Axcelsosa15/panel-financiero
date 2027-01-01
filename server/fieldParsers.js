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

/** Account labels identify accounts in pickers. Only a new/changed name
 * must be unique; an unchanged legacy duplicate may still edit its balance. */
export function accountNameTaken(accounts, rawName, current = null) {
  const name = String(rawName || "").trim();
  if (!name || (current && name === String(current.name || "").trim())) return false;
  const key = name.toLowerCase();
  return (accounts || []).some(a => (!current || String(a.id) !== String(current.id)) &&
    String(a.name || "").trim().toLowerCase() === key);
}
/** Same normalization as the account-name guard. An offline join may
 * preserve two independent creations with identical labels; do not guess
 * whether they represent the same real bank account. */
export function ambiguousAccountLabels(accounts) {
  const byName=new Map(),ids=new Set();
  for(const account of accounts||[]){
    const name=String(account?.name||"").trim().toLowerCase();
    if(!name)continue;
    if(byName.has(name)){ids.add(byName.get(name));ids.add(account.id);}
    else byName.set(name,account.id);
  }
  return ids;
}
export function parseAccountName(rawName, accounts, fail, current = null) {
  const name = String(rawName || "").trim();
  if (!name) fail("Ponle nombre a la cuenta");
  if (accountNameTaken(accounts, name, current)) fail("Ya existe una cuenta con ese nombre; selecciónala");
  return name;
}

/** Alta desde un movimiento: se valida antes de crear y vincular. */
export function parseNewTxnAccount(body, accounts, fail) {
  if (!isEmpty(body.accountId)) fail("Elige una cuenta existente o crea una nueva, no ambas");
  const input = body.newAccount;
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("Cuenta nueva no válida");
  const name = parseAccountName(input.name, accounts, fail);
  if (!ACCOUNT_KINDS.has(input.kind)) fail("Tipo de cuenta no válido");
  return { name, kind: input.kind, openingBalance: optionalUserAmount(input.openingBalance, fail, { allowNegative: true }) };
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
  // Do not coerce arrays/objects from API/JSON into a scalar: [] and [null]
  // otherwise become 0 and silently overwrite an unknown financial value.
  if (typeof value !== "string" && typeof value !== "number") fail("Número no válido");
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

/** Human-entered decimal notation. Stored/imported numeric data is not
 * reinterpreted; ambiguous strings are rejected at write time only.
 * With a whole part of 0 («0.005») the dot can only be decimal: nobody writes
 * thousands as 0.xxx, and «sin punto de miles» would suggest 0005 = $5.00. */
const ambiguousDot = value => typeof value === "string" && /^[+-]?(?!0\.)\d{1,3}(\.\d{3})+$/.test(value.trim().replace(/\s/g, ""));

export function decimalInputProblem(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  const text = value.trim().replace(/\s/g, "");
  if (ambiguousDot(value)) {
    return `«${text}» no queda claro. Escríbelo sin punto de miles: ${text.replace(/\./g, "")}. O usa máximo 2 decimales.`;
  }
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+|\d{1,3}(?:,\d{3})+(?:\.\d+)?)$/.test(text)) {
    return "Número no válido. Usa formato decimal, por ejemplo 1,250.50.";
  }
  return "";
}

export function optionalUserAmount(value, fail, options) {
  if (typeof value === "string" && !value.trim()) return null;
  const issue = decimalInputProblem(value);
  // Preserve the explicit ambiguity explanation even for three decimals.
  if (ambiguousDot(value)) fail(issue);
  const amount = optionalAmount(value, fail, options);
  if (issue) fail(issue);
  return amount;
}

/** Lo que se tecleó en un formulario, sin adivinar separadores. */
export function leerMonto(value) {
  try {
    return { value: optionalUserAmount(value, (message) => { throw new Error(message); }), error: "" };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

/** APR entry is in percent units (4.25 means 0.0425). An invalid
 * non-empty literal is never a request to clear or reinterpret a rate. */
export function leerAprPorcentaje(value) {
  if(value==null||(typeof value==="string"&&!value.trim()))return {value:null,error:""};
  if(typeof value!=="number"&&typeof value!=="string")return {value:null,error:"APR no válido"};
  const raw=String(value).trim();
  if(!/^(?:\d+(?:[.,]\d{1,4})?|[.,]\d{1,4})\s*%?$/.test(raw))
    return {value:null,error:"Escribe un APR de 0 a 100 %, con hasta 4 decimales"};
  const number=Number(raw.replace(/\s*%$/,"").replace(",","."));
  if(!Number.isFinite(number)||number<0||number>100)return {value:null,error:"El APR debe estar entre 0 y 100 %"};
  return {value:number/100,error:""};
}
export function aprPorcentaje(value) {
  const parsed=leerAprPorcentaje(value);
  if(parsed.error)throw new Error(parsed.error);
  return parsed.value;
}

export function optionalText(value) {
  if (isEmpty(value)) return null;
  return String(value);
}

/** @param {(message: string) => never} fail */
export function optionalDate(value, fail) {
  if (isEmpty(value)) return null;
  if (typeof value !== "string") fail("Fecha no válida");
  // The public API has historically accepted ISO timestamps, preserving the
  // supplied civil date (not converting the time zone). Keep that contract,
  // but reject junk suffixes, invalid time and impossible calendar days.
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/.exec(value);
  if (!match) fail("Fecha no válida");
  const [year, month, day] = match.slice(1,4).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Same calendar admission rule as importModel.realDate, so every accepted
  // live write can be exported and restored without date normalization.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
      (value.length > 10 && !Number.isFinite(Date.parse(value)))) fail("Fecha no válida");
  return value.slice(0, 10);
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

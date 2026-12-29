/**
 * Vistas guardadas de movimientos: un filtro con nombre (p. ej. «Tarjeta sin
 * revisar»). Viven en settings.ledgerViews para viajar con el respaldo, la
 * importación, SQLite y la nube, sin migración de Supabase.
 *
 * Lo usan los dos runtimes (server/index.js y src/clientStore.js) y la
 * importación. Un JSON viejo sin `ledgerViews` entra igual; basura se rechaza
 * al guardar y se ignora al leer una base local rota.
 */

import { AMOUNT_MAX } from "./fieldParsers.js";

export const MAX_LEDGER_VIEWS = 24;
export const LEDGER_VIEW_NAME_MAX = 40;
export const LEDGER_VIEW_QUERY_MAX = 80;

const SECTIONS = new Set(["all", "ingreso", "fijo", "variable", "ahorro", "deuda", "transferencia"]);
const PAID = new Set(["all", "paid", "pending"]);
const AVISOS = new Set(["all", "with", "without"]);

function failDefault(message) {
  throw new Error(message);
}

function asId(value) {
  if (value == null || value === "") return null;
  if (typeof value !== "number" && (typeof value !== "string" || !/^[1-9]\d*$/.test(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function asAmount(value) {
  if (value == null || value === "") return null;
  if (typeof value !== "number" && (typeof value !== "string" || !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value))) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > AMOUNT_MAX) return null;
  const cents = Math.round(number * 100);
  if (!Number.isSafeInteger(cents) || Math.abs(number * 100 - cents) > 1e-5) return null;
  return cents / 100;
}

function asText(value, max) {
  if (value == null) return "";
  const text = String(value).trim();
  if (text.length > max) return null;
  return text;
}

/**
 * @typedef {{
 *   query: string,
 *   sectionId: string,
 *   fromMonthId: number | null,
 *   toMonthId: number | null,
 *   accountId: "all" | "none" | number,
 *   method: string,
 *   methodLiteral?: boolean,
 *   invalid?: boolean,
 *   minAmount: number | null,
 *   maxAmount: number | null,
 *   paid: string,
 *   avisos: string,
 * }} LedgerFilter
 */

/** Filtro vacío: no recorta nada. @returns {LedgerFilter} */
export function emptyLedgerFilter() {
  return {
    query: "",
    sectionId: "all",
    fromMonthId: null,
    toMonthId: null,
    accountId: "all",
    method: "all",
    minAmount: null,
    maxAmount: null,
    paid: "all",
    avisos: "all",
  };
}

/**
 * @param {unknown} raw
 * @returns {LedgerFilter | null}
 */
export function leerLedgerFilter(raw) {
  if (raw == null) return emptyLedgerFilter();
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = /** @type {Record<string, unknown>} */ (raw);
  if (src.invalid || (src.methodLiteral !== undefined && typeof src.methodLiteral !== "boolean")) return null;
  const query = typeof (src.query ?? "") === "string" ? asText(src.query ?? "", LEDGER_VIEW_QUERY_MAX) : null;
  if (query == null) return null;
  const sectionId = src.sectionId == null || src.sectionId === "" ? "all" : String(src.sectionId);
  if (!SECTIONS.has(sectionId)) return null;
  const fromMonthId = src.fromMonthId == null || src.fromMonthId === "" || src.fromMonthId === "all"
    ? null
    : asId(src.fromMonthId);
  const toMonthId = src.toMonthId == null || src.toMonthId === "" || src.toMonthId === "all"
    ? null
    : asId(src.toMonthId);
  if ((src.fromMonthId != null && src.fromMonthId !== "" && src.fromMonthId !== "all" && fromMonthId == null)
    || (src.toMonthId != null && src.toMonthId !== "" && src.toMonthId !== "all" && toMonthId == null)) {
    return null;
  }
  /** @type {LedgerFilter["accountId"]} */
  let accountId = "all";
  if (src.accountId != null && src.accountId !== "" && src.accountId !== "all") {
    if (src.accountId === "none") accountId = "none";
    else {
      const id = asId(src.accountId);
      if (id == null) return null;
      accountId = id;
    }
  }
  const methodLiteral = src.methodLiteral === true;
  let method = "all";
  if (methodLiteral) {
    if (src.method !== "all" && src.method !== "none") return null;
    method = src.method;
  } else if (src.method != null && src.method !== "" && src.method !== "all") {
    if (src.method === "none") method = "none";
    else {
      // El libro admite métodos de pago de cualquier longitud.
      // Reusar ese texto literal nunca debe quitar los demás filtros.
      const text = typeof src.method === "string" ? src.method.trim() : null;
      if (!text) return null;
      method = text;
    }
  }
  const minAmount = src.minAmount == null || src.minAmount === "" ? null : asAmount(src.minAmount);
  const maxAmount = src.maxAmount == null || src.maxAmount === "" ? null : asAmount(src.maxAmount);
  if ((src.minAmount != null && src.minAmount !== "" && minAmount == null)
    || (src.maxAmount != null && src.maxAmount !== "" && maxAmount == null)) {
    return null;
  }
  if (minAmount != null && maxAmount != null && minAmount > maxAmount) return null;
  const paid = src.paid == null || src.paid === "" ? "all" : String(src.paid);
  if (!PAID.has(paid)) return null;
  const avisos = src.avisos == null || src.avisos === "" ? "all" : String(src.avisos);
  if (!AVISOS.has(avisos)) return null;
  return {
    query,
    sectionId,
    fromMonthId,
    toMonthId,
    accountId,
    method,
    ...(methodLiteral ? {methodLiteral:true} : {}),
    minAmount,
    maxAmount,
    paid,
    avisos,
  };
}

function leerVista(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = /** @type {Record<string, unknown>} */ (raw);
  const id = asId(src.id);
  const name = asText(src.name, LEDGER_VIEW_NAME_MAX);
  const filter = leerLedgerFilter(src.filter);
  if (id == null || !name || !filter) return null;
  return { id, name, filter };
}

/**
 * Lectura tolerante: una lista rota no tumba la carga.
 * @param {unknown} raw
 * @returns {Array<{ id: number, name: string, filter: ReturnType<typeof emptyLedgerFilter> }> | null}
 */
export function leerLedgerViews(raw) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) return null;
  const out = [];
  const ids = new Set();
  const names = new Set();
  for (const row of raw) {
    const view = leerVista(row);
    if (!view || ids.has(view.id) || names.has(view.name.toLowerCase())) continue;
    ids.add(view.id);
    names.add(view.name.toLowerCase());
    out.push(view);
    if (out.length >= MAX_LEDGER_VIEWS) break;
  }
  return out.length ? out : null;
}

/**
 * @param {unknown} raw
 * @param {(message: string) => any} [fail]
 * @returns {Array<{ id: number, name: string, filter: ReturnType<typeof emptyLedgerFilter> }> | null}
 */
export function normalizeLedgerViews(raw, fail = failDefault) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) fail("Las vistas de movimientos no son válidas");
  const lista = /** @type {any[]} */ (raw);
  if (lista.length > MAX_LEDGER_VIEWS) fail(`Caben hasta ${MAX_LEDGER_VIEWS} vistas de movimientos`);
  const out = [];
  const ids = new Set();
  const names = new Set();
  for (const row of lista) {
    const view = leerVista(row);
    if (!view) fail("Hay una vista de movimientos no válida");
    if (ids.has(view.id)) fail("Hay dos vistas de movimientos con el mismo id");
    const key = view.name.toLowerCase();
    if (names.has(key)) fail("Hay dos vistas de movimientos con el mismo nombre");
    ids.add(view.id);
    names.add(key);
    out.push(view);
  }
  return out.length ? out : null;
}

/**
 * Merge can legitimately bring independently created views with the same
 * display name. Preserve their ids and complete filters; only disambiguate
 * labels before any tolerant reader would otherwise discard a row.
 * @param {unknown} raw
 */
export function reconcileMergedLedgerViews(raw) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) throw new Error("Las vistas sincronizadas no son válidas");
  if (raw.length > MAX_LEDGER_VIEWS) {
    failDefault(`Se combinaron ${raw.length} vistas (máximo ${MAX_LEDGER_VIEWS}). Quita las que no necesites en uno de tus dispositivos y vuelve a sincronizar; no se guardó una lista incompleta.`);
  }
  const views = raw.map(leerVista);
  if (views.some(view => !view)) failDefault("Una vista de movimientos cambió de forma entre dispositivos. Revísala antes de sincronizar.");
  const reserved = new Set(views.map(view => view.name.toLowerCase()));
  const used = new Set();
  const labels = new Map();
  // Stable preference for the lower persisted id, independent of the order
  // in which the two devices presented their lists. Reserve all originals
  // up front, so an existing suffix is never renamed by a new collision.
  for (const view of [...views].sort((a,b)=>a.id-b.id)) {
    const original = view.name;
    let name = original;
    if (used.has(original.toLowerCase())) {
      let n = 2;
      do {
        const suffix = ` (${n++})`;
        name = original.slice(0,LEDGER_VIEW_NAME_MAX-suffix.length).trimEnd()+suffix;
      } while (reserved.has(name.toLowerCase()) || used.has(name.toLowerCase()));
    }
    used.add(name.toLowerCase());
    labels.set(view.id,name);
  }
  return normalizeLedgerViews(views.map(view=>({...view,name:labels.get(view.id)})));
}

export function nextLedgerViewId(views) {
  let max = 0;
  for (const view of views || []) {
    if (Number.isSafeInteger(view?.id) && view.id > max) max = view.id;
  }
  return max + 1;
}

/**
 * Reescribe ids de cuenta o mes cuando la unión renumeró filas.
 * @param {unknown} views
 * @param {{ accounts?: Map<string, number>, months?: Map<string, number> }} moves
 */
export function remapLedgerViews(views, moves = {}) {
  const list = leerLedgerViews(views);
  if (!list) return list;
  const accounts = moves.accounts;
  const months = moves.months;
  return list.map((view) => {
    const filter = { ...view.filter };
    if (accounts && filter.accountId !== "all" && filter.accountId !== "none" && accounts.has(String(filter.accountId))) {
      const nextAccount = accounts.get(String(filter.accountId));
      if (nextAccount != null) filter.accountId = nextAccount;
    }
    if (months && filter.fromMonthId != null && months.has(String(filter.fromMonthId))) {
      const nextFrom = months.get(String(filter.fromMonthId));
      if (nextFrom != null) filter.fromMonthId = nextFrom;
    }
    if (months && filter.toMonthId != null && months.has(String(filter.toMonthId))) {
      const nextTo = months.get(String(filter.toMonthId));
      if (nextTo != null) filter.toMonthId = nextTo;
    }
    return { ...view, filter };
  });
}

export function ledgerViewAnchor(id) {
  return `vista-${id}`;
}

export function ledgerViewIdFromAnchor(anchor) {
  const match = String(anchor || "").match(/^vista-(\d+)$/);
  return match ? Number(match[1]) : null;
}

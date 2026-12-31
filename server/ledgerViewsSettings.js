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
  const creationId = src.creationId;
  if (creationId != null && (typeof creationId !== "string" || !/^[0-9a-f]{32}$/.test(creationId))) return null;
  return { id, name, filter, ...(typeof creationId==="string" ? {creationId} : {}) };
}

/**
 * Lectura tolerante: una lista rota no tumba la carga.
 * @param {unknown} raw
 * @returns {Array<{ id: number, name: string, filter: ReturnType<typeof emptyLedgerFilter>, creationId?: string }> | null}
 */
export function leerLedgerViews(raw) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) return null;
  const out = [];
  const ids = new Set();
  const names = new Set();
  const creations = new Set();
  for (const row of raw) {
    const view = leerVista(row);
    if (!view || ids.has(view.id) || names.has(view.name.toLowerCase()) || (view.creationId && creations.has(view.creationId))) continue;
    if (view.creationId) creations.add(view.creationId);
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
 * @returns {Array<{ id: number, name: string, filter: ReturnType<typeof emptyLedgerFilter>, creationId?: string }> | null}
 */
export function normalizeLedgerViews(raw, fail = failDefault) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) fail("Las vistas de movimientos no son válidas");
  const lista = /** @type {any[]} */ (raw);
  if (lista.length > MAX_LEDGER_VIEWS) fail(`Caben hasta ${MAX_LEDGER_VIEWS} vistas de movimientos`);
  const out = [];
  const ids = new Set();
  const names = new Set();
  const creations = new Set();
  for (const row of lista) {
    const view = leerVista(row);
    if (!view) fail("Hay una vista de movimientos no válida");
    if (ids.has(view.id)) fail("Hay dos vistas de movimientos con el mismo id");
    if (view.creationId && creations.has(view.creationId)) fail("Hay dos vistas de movimientos con la misma identidad");
    if (view.creationId) creations.add(view.creationId);
    const key = view.name.toLowerCase();
    if (names.has(key)) fail("Hay dos vistas de movimientos con el mismo nombre");
    ids.add(view.id);
    names.add(key);
    out.push(view);
  }
  return out.length ? out : null;
}

/** A normal settings edit cannot change an existing view's identity.
 * A legacy-shaped request omitting a previously known token keeps it.
 * @param {unknown} raw
 * @param {unknown} current
 * @param {(message:string)=>any} [fail]
 */
export function normalizeLedgerViewUpdate(raw,current,fail=failDefault) {
  const next=normalizeLedgerViews(raw,fail);
  if(!next)return null;
  const previous=new Map((leerLedgerViews(current)||[]).map(row=>[row.id,row]));
  return normalizeLedgerViews(next.map(row=>{
    const before=previous.get(row.id);
    if(!before||before.creationId===row.creationId)return row;
    if(!row.creationId&&before.creationId)return {...row,creationId:before.creationId};
    fail("La identidad de una vista existente no puede cambiar. Crea otra vista con un nuevo id.");
    return row;
  }),fail);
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

/** Stable identity for a newly saved filter, never derived from existing ids. */
export function newLedgerViewCreationId() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,"0")).join("");
}

/** Numeric link id from the immutable operation identity, not a recycled counter. */
export function nextLedgerViewId(views, creationId = newLedgerViewCreationId()) {
  if (!/^[0-9a-f]{32}$/.test(creationId)) throw new Error("Identidad de vista no válida");
  const used = new Set((views || []).map(view=>view.id));
  // 13 hexadecimal digits are at most 2^52 - 1, exactly representable.
  let id = Number.parseInt(creationId.slice(0,13),16) || 1;
  while (used.has(id)) id += 1;
  return id;
}

/**
 * Reescribe ids de cuenta o mes cuando la unión renumeró filas.
 * @param {unknown} views
 * @param {{ accounts?: Map<string, number>, months?: Map<string, number> }} moves
 */
export function remapLedgerViews(views, moves = {}) {
  const list = leerLedgerViews(views);
  if (!list) return list;
  return list.map(view=>({...view,filter:remapLedgerViewFilter(view.filter,moves)}));
}

/** @param {LedgerFilter} original
 * @param {{ accounts?: Map<string, number>, months?: Map<string, number> }} moves */
export function remapLedgerViewFilter(original,moves={}) {
  const filter = {...original};
  const {accounts,months} = moves;
  if (accounts && filter.accountId !== "all" && filter.accountId !== "none" && accounts.has(String(filter.accountId))) {
    const next = accounts.get(String(filter.accountId));
    if (next != null) filter.accountId = next;
  }
  for (const key of ["fromMonthId","toMonthId"]) {
    if (months && filter[key] != null && months.has(String(filter[key]))) {
      const next = months.get(String(filter[key]));
      if (next != null) filter[key] = next;
    }
  }
  return filter;
}

/**
 * Al borrar una cuenta o un mes (AUD-065): las vistas guardadas que la
 * filtraban dejan de apuntar a ese id, que se puede volver a usar para una
 * cuenta o un mes nuevos. La cuenta vuelve a «todas» y el mes a «sin límite».
 * @param {unknown} views
 * @param {{ accountId?: number | null, monthId?: number | null }} gone
 */
export function forgetLedgerViewRefs(views, { accountId = null, monthId = null } = {}) {
  const list = leerLedgerViews(views);
  if (!list) return { views, changed: false };
  let changed = false;
  const next = list.map((view) => {
    const filter = { ...view.filter };
    if (accountId != null && filter.accountId !== "all" && filter.accountId !== "none" && Number(filter.accountId) === accountId) {
      filter.accountId = "all"; changed = true;
    }
    for (const key of ["fromMonthId", "toMonthId"]) {
      if (monthId != null && filter[key] != null && Number(filter[key]) === monthId) { filter[key] = null; changed = true; }
    }
    return { ...view, filter };
  });
  return { views: changed ? next : views, changed };
}

/**
 * Al renombrar un método de pago (PF-AUDIT-103): las vistas guardadas que
 * filtraban por el nombre viejo pasan al nuevo, como los movimientos. Un nombre
 * que se escribe igual que «all» o «none» va como texto literal.
 * @param {unknown} views
 * @param {string} from
 * @param {string} to
 */
export function renameLedgerViewMethod(views, from, to) {
  const list = leerLedgerViews(views);
  if (!list || from === to) return { views, changed: false };
  const literal = (name) => name === "all" || name === "none";
  let changed = false;
  const next = list.map((view) => {
    const filter = /** @type {any} */ ({ ...view.filter });
    const usa = filter.methodLiteral ? filter.method === from : !literal(filter.method) && filter.method === from;
    if (!usa) return view;
    changed = true;
    filter.method = to;
    if (literal(to)) filter.methodLiteral = true;
    else delete filter.methodLiteral;
    return { ...view, filter };
  });
  return { views: changed ? next : views, changed };
}

/** Keep both alternatives of an existing notice aligned to rekeyed references. */
export function remapLedgerViewConflicts(notices,moves={}) {
  if (!Array.isArray(notices)) return notices;
  return notices.map(notice=>{
    if(notice?.lista!=="settings.ledgerViews")return notice;
    const remap = value=>{
      if(notice.ruta?.length===1&&notice.ruta[0]==="filter"){
        const filter=leerLedgerFilter(value);
        return filter?remapLedgerViewFilter(filter,moves):value;
      }
      const field=notice.ruta?.length===2&&notice.ruta[0]==="filter"?notice.ruta[1]:null;
      const map=field==="accountId"?moves.accounts:["fromMonthId","toMonthId"].includes(field)?moves.months:null;
      return map?.get(String(value))??value;
    };
    return {...notice,queda:remap(notice.queda),descartado:remap(notice.descartado)};
  });
}

export function ledgerViewAnchor(id) {
  return `vista-${id}`;
}

export function ledgerViewIdFromAnchor(anchor) {
  const match = String(anchor || "").match(/^vista-(\d+)$/);
  return match ? Number(match[1]) : null;
}

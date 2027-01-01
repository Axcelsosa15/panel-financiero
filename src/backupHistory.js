/**
 * Copias internas del hogar, aparte del modelo principal.
 *
 * Una copia por día con cambios: se conservan las últimas 7 y, además, la
 * última de cada semana durante 8 semanas. Un hogar vacío no escribe ni
 * recorta. Si el almacén está lleno, la escritura falla y las copias
 * anteriores siguen donde estaban.
 */
import { MODEL_VERSION, STORAGE_KEY, getStorage } from "./storageSafety.js";

export const HISTORY_KEY = `${STORAGE_KEY}.historial`;
export const DOWNLOAD_KEY = `${STORAGE_KEY}.ultima-descarga`;
export const BACKUP_SNOOZE_KEY = `${STORAGE_KEY}.respaldo-recordar`;
export const DAILY_COPIES = 7;
export const WEEKLY_COPIES = 8;
/** Techo del historial: deja sitio al modelo vivo y a su respaldo de deshacer. */
export const HISTORY_MAX_CHARS = 1_500_000;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** AAAA-MM-DD en la zona local, para el nombre del archivo y la copia del día. */
export function dayKey(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function exportJsonName(date = new Date()) {
  return `panel-financiero-${dayKey(date)}.json`;
}

/** El archivo descargado lleva versión; el modelo vivo no cambia por esto. */
export function withFormatVersion(model) {
  if (!model || typeof model !== "object" || Array.isArray(model)) return model;
  // Version 2 is a file-format fence, not a live model-version change.
  // An older SQLite importer understands v1 but drops this extension.
  // Preserve the raw book even when malformed so recovery can inspect it.
  if(model.settings && Object.hasOwn(model.settings,"subscriptionsV1") &&
     (model.formatVersion==null||[MODEL_VERSION,String(MODEL_VERSION)].includes(model.formatVersion)))return {...model,formatVersion:2};
  if (model.formatVersion != null) return model;
  return { formatVersion: MODEL_VERSION, ...model };
}

/** Semana ISO (lunes a domingo) del día AAAA-MM-DD. */
export function isoWeekKey(day) {
  if (!DAY_RE.test(day || "")) return "";
  const [year, month, date] = day.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, date));
  const weekday = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - weekday);
  const isoYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

/** Las `count` semanas ISO que terminan en la semana de `now`. */
export function recentWeekKeys(now = new Date(), count = WEEKLY_COPIES) {
  const keys = [];
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let step = 0; step < count * 7 && keys.length < count; step += 1) {
    const key = isoWeekKey(dayKey(cursor));
    if (key && !keys.includes(key)) keys.push(key);
    cursor.setDate(cursor.getDate() - 1);
  }
  return keys;
}

/**
 * Días que se quedan: las últimas `daily` copias diarias, más la última
 * copia de cada una de las últimas `weekly` semanas.
 * @param {string[]} days
 * @returns {Set<string>}
 */
export function retainDays(days, { now = new Date(), daily = DAILY_COPIES, weekly = WEEKLY_COPIES } = {}) {
  const unique = [...new Set((days || []).filter((day) => DAY_RE.test(day)))].sort();
  const keep = new Set(unique.slice(-daily));
  const newestByWeek = new Map();
  for (const day of unique) {
    const week = isoWeekKey(day);
    const current = newestByWeek.get(week);
    if (!current || day > current) newestByWeek.set(week, day);
  }
  for (const week of recentWeekKeys(now, weekly)) {
    const day = newestByWeek.get(week);
    if (day) keep.add(day);
  }
  return keep;
}

function isCopy(entry) {
  return Boolean(
    entry
    && typeof entry.day === "string"
    && DAY_RE.test(entry.day)
    && entry.model
    && entry.model.household
    && entry.model.settings
    && Array.isArray(entry.model.debts),
  );
}

function summarize(entry) {
  return {
    id: entry.id || entry.day,
    day: entry.day,
    savedAt: entry.savedAt || "",
    txnCount: Number.isFinite(entry.txnCount) ? entry.txnCount : (Array.isArray(entry.model?.txns) ? entry.model.txns.length : 0),
  };
}

function readStore(store) {
  let text = null;
  try {
    text = store.getItem(HISTORY_KEY);
  } catch {
    return { status: "unreadable", copies: [] };
  }
  if (!text) return { status: "empty", copies: [] };
  try {
    const parsed = JSON.parse(text);
    const copies = Array.isArray(parsed?.copies) ? parsed.copies : null;
    if (!copies) return { status: "unreadable", copies: [] };
    return { status: "ok", copies: copies.filter(isCopy), incomplete: copies.some((copy) => !isCopy(copy)) };
  } catch {
    return { status: "unreadable", copies: [] };
  }
}

function latestByDay(copies) {
  const byDay = new Map();
  for (const copy of copies) {
    const prev = byDay.get(copy.day);
    if (!prev || String(copy.savedAt || "") >= String(prev.savedAt || "")) byDay.set(copy.day, copy);
  }
  return byDay;
}

/**
 * Guarda o actualiza la copia de hoy.
 * @returns {{ status: string, copies?: object[] }}
 */
export function recordDailyCopy(model, { storage, now = new Date(), blank = false } = {}) {
  if (blank || !model?.household || !model?.settings || !Array.isArray(model?.debts)) {
    return { status: "skipped-blank" };
  }
  const store = getStorage(storage);
  if (!store) return { status: "no-storage" };
  const existing = readStore(store);
  // Aunque parte del historial se pueda leer, las entradas descartadas pueden
  // contener datos recuperables. Una copia automática no debe eliminarlas.
  if (existing.status === "unreadable" || existing.incomplete) return { status: "kept-unreadable" };

  const day = dayKey(now);
  if (!day) return { status: "skipped-blank" };
  const entry = {
    id: day,
    savedAt: now.toISOString(),
    day,
    txnCount: Array.isArray(model.txns) ? model.txns.length : 0,
    model,
  };
  const byDay = latestByDay(existing.copies);
  byDay.set(day, entry);
  const keep = retainDays([...byDay.keys()], { now });
  let copies = [...byDay.values()]
    .filter((copy) => keep.has(copy.day))
    .sort((a, b) => a.day.localeCompare(b.day));
  // Reserva de cuota: el historial nunca debe llenar el almacén hasta
  // impedir guardar el modelo vivo. Se sueltan las copias más viejas
  // (nunca la de hoy) hasta caber bajo el techo.
  let serialized = JSON.stringify({ copies });
  while (copies.length > 1 && serialized.length > HISTORY_MAX_CHARS) {
    copies = copies.slice(1);
    serialized = JSON.stringify({ copies });
  }
  // The last size-checked string is exactly what this operation writes.
  // Una copia individual puede superar el techo. Conservar el historial
  // previo es preferible a ocupar el espacio reservado para el modelo vivo.
  if (serialized.length > HISTORY_MAX_CHARS) {
    return { status: "too-large", kept: existing.copies.length };
  }
  try {
    store.setItem(HISTORY_KEY, serialized);
  } catch {
    // setItem que lanza deja el valor anterior: las copias de antes siguen ahí.
    return { status: "quota", kept: existing.copies.length };
  }
  return { status: "saved", copies: copies.map(summarize) };
}

export function listDailyCopies({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return [];
  const existing = readStore(store);
  return existing.copies
    .map(summarize)
    .sort((a, b) => b.day.localeCompare(a.day) || String(b.savedAt).localeCompare(String(a.savedAt)));
}

/** Read-only metadata, distinguishing missing storage and corrupt entries.
 * @param {{storage?:Storage}} [options]
 */
export function readDailyCopiesStatus({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return { copies: [], incomplete: true };
  const existing = readStore(store);
  return { copies: existing.copies.map(summarize), incomplete: existing.status === "unreadable" || existing.incomplete === true };
}

export function readDailyCopy(id, { storage } = {}) {
  const store = getStorage(storage);
  if (!store || !id) return null;
  const existing = readStore(store);
  const copy = existing.copies.find((entry) => entry.id === id || entry.day === id);
  if (!copy) return null;
  return { ...summarize(copy), model: copy.model };
}

export function rememberDownload(when = new Date(), { storage } = {}) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.setItem(DOWNLOAD_KEY, when.toISOString());
    return true;
  } catch {
    return false;
  }
}

export function readLastDownload({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const text = store.getItem(DOWNLOAD_KEY);
    if (!text) return null;
    const ms = validDownloadTimestamp(text);
    return ms == null ? null : new Date(ms).toISOString();
  } catch {
    return null;
  }
}

/** Las marcas nuevas son ISO canónicas; fechas imposibles no dan seguridad. */
function validTimestamp(value) {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : null;
}

/** Descargas guardan ISO en UTC. También acepta el formato histórico sin
 * milisegundos, pero nunca la normalización de fechas civiles imposibles. */
function validDownloadTimestamp(value) {
  if (typeof value !== "string") return null;
  const canonical = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
    ? value.replace(/Z$/, ".000Z") : value;
  return validTimestamp(canonical);
}

/** Una sincronización reciente solo cuenta si se confirmó y no hay cambios pendientes. */
export function backupCloudCurrent(syncStatus, now = new Date()) {
  const last = validTimestamp(syncStatus?.lastSync);
  const elapsed = now.getTime() - last;
  return syncStatus?.state === "ok" && syncStatus.pending === false
    && last != null && elapsed >= 0 && elapsed <= DAY_MS;
}

/** A transient state is not evidence that a cloud copy is current. */
export function syncStatusPassing(status) {
  return ["off", "syncing"].includes(status?.state) || (status?.state === "ok" && status.pending === true);
}

/**
 * During a short sync keep the last settled evidence. At first launch there
 * is none: the calculation must not invent a successful upload.
 * @returns {object|null}
 */
export function settledSyncStatus(status, previous = null) {
  return syncStatusPassing(status) ? previous : status ?? null;
}

/**
 * Display-only grace for the first pending cloud check: a recent independent
 * copy (7–30 days) need not flash on screen for a moment before sign-in sync.
 * Never hide the fact that no backup has ever been downloaded, and always
 * show the real warning when grace expires or the check settles.
 */
export function backupReminderForDisplay(reminder, { initialChecking = false, graceElapsed = false } = {}) {
  return reminder && !reminder.never && initialChecking && !graceElapsed ? null : reminder;
}

function activeSnooze(until, now) {
  const expires = validTimestamp(until);
  const remaining = expires == null ? NaN : expires - now.getTime();
  return remaining > 0 && remaining <= WEEK_MS;
}

/** Posponer es una decisión local, nunca una falsa fecha de descarga.
 * @param {{ storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">, now?: Date }} options
 */
export function postponeBackupReminder({ storage, now = new Date() } = {}) {
  const store = getStorage(storage);
  if (!store || !Number.isFinite(now.getTime())) return false;
  try {
    store.setItem(BACKUP_SNOOZE_KEY, new Date(now.getTime() + WEEK_MS).toISOString());
    return true;
  } catch {
    return false;
  }
}

/** @param {{ storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">, now?: Date }} options */
export function readBackupSnooze({ storage, now = new Date() } = {}) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const until = store.getItem(BACKUP_SNOOZE_KEY);
    return activeSnooze(until, now) ? until : null;
  } catch {
    return null;
  }
}

/**
 * Aviso suave: 7 días, o 30 con nube confirmada en las últimas 24 horas.
 * La persona puede posponer el aviso de Hoy; los diagnósticos sin snoozeUntil
 * siguen diciendo el estado real de la copia independiente.
 * @returns {{ due: true, never: boolean, days: number|null, cloudCurrent: boolean } | null}
 */
export function backupReminder({ lastDownload = null, now = new Date(), hasData = true, syncStatus = null, snoozeUntil = null } = {}) {
  if (!hasData || activeSnooze(snoozeUntil, now)) return null;
  const cloudCurrent = backupCloudCurrent(syncStatus, now);
  const then = validDownloadTimestamp(lastDownload);
  const current = now.getTime();
  if (then == null || !Number.isFinite(current) || then > current) {
    return { due: true, never: true, days: null, cloudCurrent };
  }
  const elapsed = current - then;
  if (elapsed > (cloudCurrent ? 30 * DAY_MS : WEEK_MS)) {
    return { due: true, never: false, days: Math.floor(elapsed / DAY_MS), cloudCurrent };
  }
  return null;
}

/** Quita solo el historial de localStorage, cuando ya está en IndexedDB.
 * Si había entradas ilegibles, migrar las válidas no basta para borrar el original.
 */
export function clearHistoryKey({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return;
  const existing = readStore(store);
  if (existing.status === "unreadable" || existing.incomplete) return;
  store.removeItem(HISTORY_KEY);
}

/**
 * Borra el historial y la marca de descarga de este aparato. Al cerrar
 * sesión, la siguiente persona no debe ver ni restaurar copias ajenas.
 */
export function clearDailyCopies({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.removeItem(HISTORY_KEY);
    store.removeItem(DOWNLOAD_KEY);
    store.removeItem(BACKUP_SNOOZE_KEY);
    return true;
  } catch {
    return false;
  }
}

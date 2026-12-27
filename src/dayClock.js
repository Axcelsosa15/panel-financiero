/**
 * Reloj del panel y cuenta regresiva al cambio del día calendario (12:00 AM).
 *
 * El panel decide qué día es «hoy» con la hora local del teléfono o la
 * computadora (clientStore → compute(model, new Date())). Aquí se usa la misma
 * regla, así que el reloj y el «Hoy» del panel nunca hablan de días distintos.
 */

/** «2026-12-18» con la hora local, igual que isoDate() de finance.js. */
export function dayKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** La próxima medianoche local (el constructor de Date ya respeta el cambio de horario). */
export function nextMidnight(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

/** Milisegundos que faltan para las 12:00 AM. Siempre > 0. */
export function msToMidnight(now = new Date()) {
  return Math.max(1, nextMidnight(now) - now);
}

/**
 * Partes de la cuenta regresiva, como duración y no como hora: «3h 07m» y
 * aparte « 42s». Una duración escrita «3:07:42» se lee como una hora sin AM/PM,
 * y en el panel todas las horas van en 12 horas. Redondea hacia arriba para no
 * marcar 0 antes de tiempo. En el último minuto solo hay segundos («45s»).
 */
export function countdownParts(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = `${String(s).padStart(2, "0")}s`;
  if (h) return { main: `${h}h ${String(m).padStart(2, "0")}m`, seconds: ` ${ss}` };
  if (m) return { main: `${m}m`, seconds: ` ${ss}` };
  return { main: `${s}s`, seconds: "" };
}

/** «3h 07m 42s», «17m 05s» o «45s». */
export function countdownText(ms) {
  const { main, seconds } = countdownParts(ms);
  return main + seconds;
}

/** Igual que countdownText pero en palabras, para lectores de pantalla: «3 h 7 min». */
export function countdownWords(ms) {
  const totalMin = Math.max(0, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

/** «11:42:07 PM», en 12 horas como el resto del panel. */
export function clockText(now = new Date(), { seconds = true } = {}) {
  const h24 = now.getHours();
  const h = h24 % 12 || 12;
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${h}:${mm}${seconds ? `:${ss}` : ""} ${h24 < 12 ? "AM" : "PM"}`;
}

/**
 * ¿El reloj ya está en un día posterior al que muestra el panel?
 * Solo hacia adelante: si el panel va «adelantado» (otro servidor, otro huso)
 * no se fuerza nada.
 */
export function isPastPanelDay(today, now = new Date()) {
  if (!today || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  return dayKey(now) > today;
}

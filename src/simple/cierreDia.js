/**
 * Qué día cierra el Cierre (Hoy › Cierre).
 *
 * El panel cambia de día a las 12:00 AM, pero quien trabaja de noche cierra
 * «su día» después de medianoche. Antes de la hora de corte (5:00 AM) el
 * Cierre propone el día anterior; siempre se puede escoger cualquiera de los
 * últimos 7 días. Funciones puras: se prueban sin navegador.
 */
import { isoOf, longDate, parseIso } from "./simpleModel.js";

/** Antes de esta hora local el Cierre propone el día anterior. */
export const CORTE_HORA = 5;

function dayKey(now) {
  return isoOf(now);
}

export function diaAnterior(iso) {
  const date = parseIso(iso);
  return isoOf(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1));
}

/** El día que el Cierre propone al abrirse. */
export function cierreDefault(today, now = new Date()) {
  if (today && dayKey(now) === today && now.getHours() < CORTE_HORA) return diaAnterior(today);
  return today;
}

/**
 * El día que muestra el Cierre (PF-AUDIT-062): lo escogido a mano, o el día
 * del enlace, o lo que propone `cierreDefault` con la hora de ahora. Así la
 * propuesta cambia al pasar el corte de las 5:00 AM con la pantalla abierta.
 */
export function cierreDiaPropuesto({ elegido = null, initialDay = null, today, now = new Date() }) {
  return elegido || initialDay || cierreDefault(today, now);
}

/** Los últimos 7 días, del más nuevo al más viejo, con su nombre para escoger. */
export function cierreOpciones(week, today) {
  const ayer = today ? diaAnterior(today) : null;
  return [...(week || [])]
    .filter((day) => day?.date && (!today || day.date <= today))
    .reverse()
    .map((day) => {
      const fecha = longDate(day.date);
      const label = day.date === today ? `Hoy, ${fecha}` : day.date === ayer ? `Ayer, ${fecha}` : fecha.charAt(0).toUpperCase() + fecha.slice(1);
      return { date: day.date, label, closed: Boolean(day.closed), mood: day.mood || null, note: day.note || null };
    });
}

/**
 * Lo que dice la tarjeta «Cierre del día» en Hoy. Mira el mismo día que
 * propone el Cierre: antes de las 5:00 AM es la noche anterior, para que a
 * las 2 AM, con la noche ya cerrada, la tarjeta no invite a cerrar otra vez.
 * Devuelve { date, noche, closed, mood }: noche es true cuando el día es el
 * anterior a hoy.
 */
export function tarjetaCierre(journal, today, now = new Date()) {
  const date = cierreDefault(today, now);
  const noche = Boolean(today) && date !== today;
  if (!noche) {
    const hoy = journal?.today || null;
    return { date, noche, closed: Boolean(hoy), mood: hoy?.mood || null };
  }
  const day = (journal?.week || []).find((entry) => entry?.date === date) || null;
  return { date, noche, closed: Boolean(day?.closed), mood: day?.mood || null };
}

/** Ayer sigue pendiente tras el corte, pero solo antes de empezar a gastar hoy.
 * No se interpreta un cierre ausente como un juicio sobre el día. */
export function recuperarCierreAyer(journal, today, moves, now = new Date()) {
  if (!today || dayKey(now) !== today || now.getHours() < CORTE_HORA || journal?.today) return null;
  if ((moves || []).some(txn => ["fijo", "variable", "deuda", "ahorro"].includes(txn.section) && txn.transferGroupId == null && txn.transferLeg == null && Number(txn.amount) > 0)) return null;
  const ayer = diaAnterior(today);
  const entry = journal?.week?.find(day => day.date === ayer);
  return entry && !entry.closed ? ayer : null;
}

/** Un enlace de Cierre solo preselecciona fechas que el selector permite. */
export function fechaCierreEnlace(week, today, hash) {
  const requested = String(hash || "").match(/#cierre-(\d{4}-\d{2}-\d{2})$/)?.[1];
  return requested && cierreOpciones(week, today).some(option => option.date === requested) ? requested : null;
}

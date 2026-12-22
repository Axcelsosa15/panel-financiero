/**
 * Widgets de Hoy · Mi día: cuáles se ven. Es una preferencia de este aparato
 * (localStorage), igual que la densidad o la paleta: no toca tus datos ni la
 * base de datos.
 *
 * Se guarda lo que escondiste, no lo que se ve. Así un widget nuevo sale
 * visible la primera vez, sin que tengas que buscarlo.
 */

export const HOY_WIDGETS_KEY = "panel-financiero-hoy-widgets-v1";

/**
 * En el orden en que salen en la pantalla: cada tarjeta de Mi día se puede
 * quitar y poner, no solo algunas. `accent` es el color con el que la
 * tarjeta se reconoce en la pantalla (el mismo de su borde/título), para
 * encontrarla en el editor de un vistazo; acompaña al nombre, nunca lo
 * sustituye.
 */
export const HOY_WIDGETS = [
  { id: "atencion", label: "Necesita atención", hint: "Deudas atrasadas y lo que pide que lo mires", accent: "#b3261e" },
  { id: "cheque", label: "Disponible hasta el cobro", hint: "Consulta el escenario guardado de Cheque, sin cambiarlo", accent: "#173f33" },
  { id: "mes", label: "Te queda este mes", hint: "Mes, presupuesto por día y por semana, y cómo vas hoy", accent: "#213b32" },
  { id: "movimientos", label: "Movimientos de hoy", hint: "Lo anotado hoy y tu progreso del día", accent: "#1f6f6b" },
  { id: "proximo", label: "Lo próximo", hint: "El próximo pago o gasto planeado, con su urgencia", accent: "#9a5a0b" },
  { id: "cierre", label: "Cierre del día", hint: "Tu semana de cierres y la racha", accent: "#7a4a6e" },
  { id: "tope-dia", label: "Topes de hoy", hint: "Lo que te queda hoy en cada categoría con tope de día", accent: "#5c7a2e" },
  { id: "tope-semana", label: "Topes de la semana", hint: "Lo que te queda de lunes a domingo en cada categoría", accent: "#5c7a2e" },
  { id: "tope-mes", label: "Topes del mes", hint: "Lo que te queda este mes en cada categoría con límite", accent: "#5c7a2e" },
  { id: "otras", label: "De otras pestañas", hint: "Señales en orden de las demás pestañas", accent: "#46618c" },
];

const KNOWN = new Set(HOY_WIDGETS.map((widget) => widget.id));

export function normalizeHoyWidgets(raw) {
  const list = Array.isArray(raw?.hidden) ? raw.hidden : [];
  const hidden = [...new Set(list.filter((id) => KNOWN.has(id)))];
  return { hidden };
}

export function loadHoyWidgets(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(HOY_WIDGETS_KEY);
    return normalizeHoyWidgets(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeHoyWidgets(null);
  }
}

export function saveHoyWidgets(prefs, storage = globalThis.localStorage) {
  const next = normalizeHoyWidgets(prefs);
  try {
    storage?.setItem?.(HOY_WIDGETS_KEY, JSON.stringify(next));
  } catch {
    /* modo privado o sin espacio: vale para esta sesión */
  }
  return next;
}

export function isWidgetShown(prefs, id) {
  return !normalizeHoyWidgets(prefs).hidden.includes(id);
}

/** Vuelve a mostrar todos los widgets, como la primera vez. */
export function resetHoyWidgets() {
  return { hidden: [] };
}

/** Cuántos widgets están ocultos ahora. */
export function hiddenHoyWidgetsCount(prefs) {
  return normalizeHoyWidgets(prefs).hidden.length;
}

/** Quita o pone un widget. Un id que no existe no cambia nada. */
export function toggleHoyWidget(prefs, id) {
  const current = normalizeHoyWidgets(prefs);
  if (!KNOWN.has(id)) return current;
  const hidden = current.hidden.includes(id)
    ? current.hidden.filter((item) => item !== id)
    : [...current.hidden, id];
  return normalizeHoyWidgets({ hidden });
}

/**
 * Widgets de Hoy · Mi día: cuáles se ven. Es una preferencia de este aparato
 * (localStorage), igual que la densidad o la paleta: no toca tus datos ni la
 * base de datos.
 *
 * Se guarda lo que escondiste, no lo que se ve. Así un widget nuevo sale
 * visible la primera vez, sin que tengas que buscarlo.
 */

export const HOY_WIDGETS_KEY = "panel-financiero-hoy-widgets-v1";

/** En el orden en que salen en la pantalla. */
export const HOY_WIDGETS = [
  { id: "atencion", label: "Necesita atención", hint: "Deudas atrasadas y lo que pide que lo mires" },
  { id: "mes", label: "Te queda este mes", hint: "Tu presupuesto del mes y lo que llevas gastado" },
  { id: "tope-dia", label: "Topes de hoy", hint: "Lo que te queda hoy en cada categoría con tope de día" },
  { id: "tope-semana", label: "Topes de la semana", hint: "Lo que te queda de lunes a domingo en cada categoría" },
  { id: "tope-mes", label: "Topes del mes", hint: "Lo que te queda este mes en cada categoría con límite" },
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

/** Quita o pone un widget. Un id que no existe no cambia nada. */
export function toggleHoyWidget(prefs, id) {
  const current = normalizeHoyWidgets(prefs);
  if (!KNOWN.has(id)) return current;
  const hidden = current.hidden.includes(id)
    ? current.hidden.filter((item) => item !== id)
    : [...current.hidden, id];
  return normalizeHoyWidgets({ hidden });
}

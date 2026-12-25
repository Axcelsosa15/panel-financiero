/**
 * Widgets de Hoy · Mi día: cuáles se ven. Es una preferencia de este aparato
 * (localStorage), igual que la densidad o la paleta: no toca tus datos ni la
 * base de datos.
 *
 * Se guarda lo que escondiste, no lo que se ve. Así un widget nuevo sale
 * visible la primera vez, sin que tengas que buscarlo.
 *
 * También se guarda el orden que elegiste y las tarjetas del catálogo que
 * agregaste («Agregar widget»). Las del catálogo solo leen datos de otras
 * pestañas y empiezan apagadas, para que Hoy no crezca solo.
 */

export const HOY_WIDGETS_KEY = "panel-financiero-hoy-widgets-v1";

/**
 * En el orden en que salen en la pantalla: cada tarjeta de Mi día se puede
 * quitar y poner, no solo algunas. `accent` es el color con el que la
 * tarjeta se reconoce en la pantalla (el mismo de su borde/título), para
 * encontrarla en el editor de un vistazo; acompaña al nombre, nunca lo
 * sustituye. `icon` es la ruta de su ícono en NavIcon.
 */
export const HOY_WIDGETS = [
  { id: "disponible", label: "Para gastar", hint: "Hoy, esta semana hasta el cobro y este mes, sin lo ya comprometido", accent: "#2f5446", icon: "/cuentas" },
  { id: "cheque", label: "Margen hasta el cobro", hint: "Consulta el escenario guardado de Cheque, sin cambiarlo", accent: "#173f33", icon: "/cheque" },
  { id: "mes", label: "Presupuesto que te queda", hint: "Mes, presupuesto por día y por semana, y cómo vas hoy", accent: "#213b32", icon: "/presupuesto" },
  { id: "movimientos", label: "Movimientos de hoy", hint: "Lo anotado hoy y tu progreso del día", accent: "#1f6f6b", icon: "/detalle" },
  { id: "proximo", label: "Lo próximo", hint: "El próximo pago o gasto planeado, con su urgencia", accent: "#9a5a0b", icon: "/proximos" },
  { id: "cierre", label: "Cierre del día", hint: "Tu semana de cierres y la racha", accent: "#7a4a6e", icon: "/hoy" },
  { id: "tope-dia", label: "Topes de hoy", hint: "Lo que te queda hoy en cada categoría con tope de día", accent: "#5c7a2e", icon: "/categorias" },
  { id: "tope-semana", label: "Topes de la semana", hint: "Lo que te queda de lunes a domingo en cada categoría", accent: "#5c7a2e", icon: "/categorias" },
  { id: "tope-mes", label: "Topes del mes", hint: "Lo que te queda este mes en cada categoría con límite", accent: "#5c7a2e", icon: "/categorias" },
  { id: "otras", label: "De otras pestañas", hint: "Señales en orden de las demás pestañas", accent: "#46618c", icon: "/panorama" },
  { id: "atencion", label: "Necesita atención", hint: "Deudas atrasadas y lo que pide que lo mires", accent: "#b3261e", icon: "/ayuda" },
];

/**
 * Catálogo de «Agregar widget»: tarjetas que viven en otras pestañas y que
 * puedes traer a Hoy. Solo muestran datos; cada número se cambia en su
 * pestaña. Empiezan apagadas.
 */
export const HOY_CATALOGO = [
  { id: "liquidez", label: "Liquidez 14 días", hint: "Lo más bajo que llegaría tu saldo en dos semanas, de Cheque", accent: "#173f33", icon: "/anual", catalog: true },
  { id: "deuda", label: "Avance de la deuda", hint: "Deuda registrada, mínimo del mes y cuándo quedarías libre, de Deudas", accent: "#b3261e", icon: "/deudas", catalog: true },
  { id: "colchon", label: "Colchón de emergencia", hint: "Cuánto tienes de fondo y cuántos días de gasto cubre, de Metas", accent: "#1f6f6b", icon: "/cuentas", catalog: true },
  { id: "vence-semana", label: "Vence esta semana", hint: "Pagos y gastos fijos de los próximos 7 días, de Lo que viene", accent: "#9a5a0b", icon: "/mes", catalog: true },
  { id: "metas", label: "Metas", hint: "Cuántas metas llevas y cuánto apartar por semana, de Capital", accent: "#46618c", icon: "/equity", catalog: true },
  { id: "en-que-se-va", label: "En qué se va el mes", hint: "Las 3 categorías en que más gastaste este mes y cuántas veces", accent: "#7a4a12", icon: "/categorias", catalog: true },
  { id: "hora-gasto", label: "A qué hora gastas", hint: "Tus gastos variables del mes por madrugada, mañana, tarde y noche", accent: "#3d4f7a", icon: "/proximos", catalog: true },
];

export const TODOS_HOY_WIDGETS = [...HOY_WIDGETS, ...HOY_CATALOGO];

const BUILT_IN = new Set(HOY_WIDGETS.map((widget) => widget.id));
const CATALOG = new Set(HOY_CATALOGO.map((widget) => widget.id));
const KNOWN = new Set([...BUILT_IN, ...CATALOG]);

/**
 * Orden de siempre de cada diseño. «Para gastar» abre Hoy: la cifra se ve sin
 * deslizar aunque haya varias alertas. En el diseño de V3 Movimientos va junto a
 * Cheque, arriba del héroe; en el de siempre el héroe va primero y Cheque no
 * existe. El catálogo va antes de «De otras pestañas», y «Necesita atención»
 * cierra la página (lo pidió Axcel el 25 dic 2026).
 */
const CATALOG_IDS = HOY_CATALOGO.map((widget) => widget.id);
export const ORDEN_HOY = Object.freeze([
  "disponible", "cheque", "mes", "movimientos", "proximo", "cierre",
  "tope-dia", "tope-semana", "tope-mes", ...CATALOG_IDS, "otras", "atencion",
]);
export const ORDEN_HOY_V3 = Object.freeze([
  "disponible", "cheque", "movimientos", "mes", "proximo", "cierre",
  "tope-dia", "tope-semana", "tope-mes", ...CATALOG_IDS, "otras", "atencion",
]);

function uniqueKnown(list, allowed) {
  return [...new Set((Array.isArray(list) ? list : []).filter((id) => allowed.has(id)))];
}

export function normalizeHoyWidgets(raw) {
  return {
    hidden: uniqueKnown(raw?.hidden, BUILT_IN),
    added: uniqueKnown(raw?.added, CATALOG),
    order: uniqueKnown(raw?.order, KNOWN),
  };
}

/**
 * Versión del orden guardado. Un orden de antes (sin versión) trae «Necesita
 * atención» arriba porque ese era su lugar de fábrica: al leerlo pasa al final
 * una sola vez. Desde que guardas con esta versión, queda donde tú la pongas.
 */
const ORDEN_VERSION = 2;

function atencionAlFinal(raw) {
  if (!Array.isArray(raw?.order) || !raw.order.includes("atencion") || raw.version >= ORDEN_VERSION) return raw;
  return { ...raw, order: [...raw.order.filter((id) => id !== "atencion"), "atencion"] };
}

export function loadHoyWidgets(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(HOY_WIDGETS_KEY);
    return normalizeHoyWidgets(raw ? atencionAlFinal(JSON.parse(raw)) : null);
  } catch {
    return normalizeHoyWidgets(null);
  }
}

export function saveHoyWidgets(prefs, storage = globalThis.localStorage) {
  const next = normalizeHoyWidgets(prefs);
  try {
    // La versión solo importa si hay un orden tuyo que respetar.
    storage?.setItem?.(HOY_WIDGETS_KEY, JSON.stringify(next.order.length ? { ...next, version: ORDEN_VERSION } : next));
  } catch {
    /* modo privado o sin espacio: vale para esta sesión */
  }
  return next;
}

export function isCatalogWidget(id) {
  return CATALOG.has(id);
}

/** Las de siempre se ven salvo que las quites; las del catálogo solo si las agregaste. */
export function isWidgetShown(prefs, id) {
  const current = normalizeHoyWidgets(prefs);
  if (CATALOG.has(id)) return current.added.includes(id);
  return !current.hidden.includes(id);
}

/** Vuelve al diseño de siempre: todo lo de siempre visible, sin catálogo, orden de fábrica. */
export function resetHoyWidgets() {
  return { hidden: [], added: [], order: [] };
}

/** Cuántos widgets de siempre están ocultos ahora. */
export function hiddenHoyWidgetsCount(prefs) {
  return normalizeHoyWidgets(prefs).hidden.length;
}

/** ¿Cambiaste algo respecto al diseño de siempre? */
export function isHoyCustomized(prefs) {
  const current = normalizeHoyWidgets(prefs);
  return Boolean(current.hidden.length || current.added.length || current.order.length);
}

/** Quita o pone un widget (de siempre o del catálogo). Un id que no existe no cambia nada. */
export function toggleHoyWidget(prefs, id) {
  const current = normalizeHoyWidgets(prefs);
  if (CATALOG.has(id)) {
    const added = current.added.includes(id) ? current.added.filter((item) => item !== id) : [...current.added, id];
    return normalizeHoyWidgets({ ...current, added });
  }
  if (!BUILT_IN.has(id)) return current;
  const hidden = current.hidden.includes(id)
    ? current.hidden.filter((item) => item !== id)
    : [...current.hidden, id];
  return normalizeHoyWidgets({ ...current, hidden });
}

/**
 * Orden completo para el diseño: el tuyo primero y, después, cualquier widget
 * que todavía no tenga lugar (uno nuevo de una versión futura) en su sitio de
 * fábrica relativo a sus vecinos.
 */
export function ordenHoy(prefs, layoutV3 = false) {
  const base = layoutV3 ? ORDEN_HOY_V3 : ORDEN_HOY;
  const saved = normalizeHoyWidgets(prefs).order;
  if (!saved.length) return [...base];
  const result = [...saved];
  base.forEach((id, index) => {
    if (result.includes(id)) return;
    // Lo pone detrás del vecino de fábrica anterior que ya esté colocado.
    let at = 0;
    for (let i = index - 1; i >= 0; i -= 1) {
      const pos = result.indexOf(base[i]);
      if (pos >= 0) { at = pos + 1; break; }
    }
    result.splice(at, 0, id);
  });
  return result;
}

/** Ids que el editor enseña en «Tus widgets», en orden: los de siempre y los agregados. */
export function widgetsEnEditor(prefs, layoutV3 = false) {
  return ordenHoy(prefs, layoutV3).filter((id) =>
    (layoutV3 || id !== "cheque") && (BUILT_IN.has(id) || isWidgetShown(prefs, id)));
}

/** Del catálogo, lo que todavía puedes agregar. */
export function catalogoDisponible(prefs) {
  return HOY_CATALOGO.filter((widget) => !isWidgetShown(prefs, widget.id));
}

/**
 * Mueve un widget un lugar arriba (-1) o abajo (+1) entre los que ves en el
 * editor. Los que no están en el editor (cheque en el diseño de siempre, el
 * catálogo sin agregar) conservan su sitio.
 */
export function moveHoyWidget(prefs, id, dir, layoutV3 = false) {
  const current = normalizeHoyWidgets(prefs);
  const visible = widgetsEnEditor(current, layoutV3);
  const from = visible.indexOf(id);
  const to = from + (dir < 0 ? -1 : 1);
  if (from < 0 || to < 0 || to >= visible.length) return current;
  return moveHoyWidgetTo(current, id, visible[to], layoutV3);
}

/** Lo que se ve en Hoy ahora, en orden (sin los ocultos ni el catálogo sin agregar). */
export function widgetsEnPantalla(prefs, layoutV3 = false) {
  return widgetsEnEditor(prefs, layoutV3).filter((id) => isWidgetShown(prefs, id));
}

/**
 * Mover en la pantalla de Hoy (modo «Ordenar»): salta sobre los ocultos, para
 * que cada toque de ↑ ↓ cambie algo que ves.
 */
export function moveHoyWidgetEnPantalla(prefs, id, dir, layoutV3 = false) {
  const current = normalizeHoyWidgets(prefs);
  const visible = widgetsEnPantalla(current, layoutV3);
  const from = visible.indexOf(id);
  const to = from + (dir < 0 ? -1 : 1);
  if (from < 0 || to < 0 || to >= visible.length) return current;
  return moveHoyWidgetTo(current, id, visible[to], layoutV3);
}

/** Pone `id` en el lugar de `targetId` (arrastrar y soltar). */
export function moveHoyWidgetTo(prefs, id, targetId, layoutV3 = false) {
  const current = normalizeHoyWidgets(prefs);
  if (!KNOWN.has(id) || !KNOWN.has(targetId) || id === targetId) return current;
  const order = ordenHoy(current, layoutV3);
  const from = order.indexOf(id);
  const to = order.indexOf(targetId);
  order.splice(from, 1);
  order.splice(to, 0, id);
  return normalizeHoyWidgets({ ...current, order });
}

const DUO = new Set(["proximo", "cierre"]);
const FUERA_DE_REJILLA = new Set(["atencion", "disponible", "otras", "dash", "vacias"]);
const CIERRAN_HOY = new Set(["otras", "atencion"]);

/**
 * Bloques que Hoy pinta, en orden. Tipos:
 *  - "dash" (solo V3): acciones rápidas + Cheque en el lugar de Cheque, y
 *    Movimientos dentro si va justo después (así se ve el diseño de fábrica).
 *  - "duo": Lo próximo y Cierre del día lado a lado si van seguidos.
 *  - "tope": un periodo con datos. "topes-vacios": la invitación única, en el
 *    lugar del primer periodo sin datos.
 *  - "widget": cualquier otro, por su id.
 *  - "vacias": una línea con las tarjetas sin nada que enseñar, antes de lo que
 *    cierra la página. Tu orden guardado no cambia: con datos vuelven a su sitio.
 * `topesConDatos` es el Set de periodos ("dia", "semana", "mes") con datos.
 * `vacias` es el Set de ids que van en esa línea en vez de en su tarjeta.
 * En V3 los bloques de rejilla seguidos se agrupan en `{ type: "grid", blocks }`.
 */
export function bloquesHoy(prefs, layoutV3 = false, topesConDatos = new Set(), vacias = new Set()) {
  const order = ordenHoy(prefs, layoutV3);
  const shown = (id) => isWidgetShown(prefs, id) && (layoutV3 || id !== "cheque") && !vacias.has(id);
  const used = new Set();
  const blocks = [];
  let invitacion = false;
  const nextShown = (index) => order.slice(index + 1).find((id) => shown(id) && !used.has(id)) || null;
  order.forEach((id, index) => {
    if (used.has(id)) return;
    if (layoutV3 && id === "cheque") {
      used.add(id);
      const withMoves = nextShown(index) === "movimientos";
      if (withMoves) used.add("movimientos");
      blocks.push({ type: "dash", cheque: shown("cheque"), movimientos: withMoves });
      return;
    }
    if (!shown(id)) return;
    used.add(id);
    if (DUO.has(id)) {
      const ids = [id];
      const next = nextShown(index);
      if (next && DUO.has(next)) { ids.push(next); used.add(next); }
      blocks.push({ type: "duo", ids });
      return;
    }
    if (id.startsWith("tope-")) {
      const periodo = id.slice(5);
      if (topesConDatos.has(periodo)) blocks.push({ type: "tope", periodo });
      else if (!invitacion) { invitacion = true; blocks.push({ type: "topes-vacios" }); }
      return;
    }
    blocks.push({ type: "widget", id });
  });
  if (vacias.size) {
    let at = blocks.length;
    while (at > 0 && CIERRAN_HOY.has(blocks[at - 1].id)) at -= 1;
    blocks.splice(at, 0, { type: "vacias" });
  }
  if (!layoutV3) return blocks;
  const grouped = [];
  for (const block of blocks) {
    const key = block.type === "widget" ? block.id : block.type;
    if (FUERA_DE_REJILLA.has(key)) { grouped.push(block); continue; }
    const last = grouped[grouped.length - 1];
    if (last?.type === "grid") last.blocks.push(block);
    else grouped.push({ type: "grid", blocks: [block] });
  }
  return grouped;
}

/** Cuántas tarjetas quedan en la última fila de una rejilla de tres; 0 si está completa. */
export function sobranEnRejilla(blocks) {
  return blocks.reduce((total, block) => total + (block.type === "duo" ? block.ids.length : 1), 0) % 3;
}

/**
 * Hoy · Mi día: widgets que se quitan y se ponen (src/simple/hoyWidgets.js).
 *
 * Lo que fija este archivo:
 *  - Sin nada guardado, todos los widgets se ven («Necesita atención» incluido).
 *  - Quitar y poner es reversible y se guarda en este aparato.
 *  - Un id desconocido o basura en localStorage no rompe nada.
 *  - Un widget nuevo sale visible aunque ya tengas preferencias guardadas.
 *  - El orden se cambia con ↑ ↓ o arrastrando, y el de fábrica de cada diseño
 *    (V3 y el de siempre) no cambia si no tocas nada.
 *  - El catálogo («Agregar widget») empieza apagado, se agrega y se quita.
 *  - Los bloques que pinta Hoy salen en tu orden; Lo próximo y Cierre van
 *    lado a lado solo si los pones seguidos.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HOY_CATALOGO,
  HOY_WIDGETS,
  HOY_WIDGETS_KEY,
  ORDEN_HOY,
  ORDEN_HOY_V3,
  bloquesHoy,
  catalogoDisponible,
  isHoyCustomized,
  moveHoyWidget,
  moveHoyWidgetTo,
  ordenHoy,
  widgetsEnEditor,
  widgetsEnPantalla,
  moveHoyWidgetEnPantalla,
  hiddenHoyWidgetsCount,
  isWidgetShown,
  loadHoyWidgets,
  normalizeHoyWidgets,
  resetHoyWidgets,
  saveHoyWidgets,
  sobranEnRejilla,
  toggleHoyWidget,
} from "../src/simple/hoyWidgets.js";

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok  ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}

check("«Necesita atención» es un widget de Hoy", () => {
  assert.ok(HOY_WIDGETS.some((widget) => widget.id === "atencion" && widget.label === "Necesita atención"));
});

check("sin preferencias, todo se ve", () => {
  const prefs = loadHoyWidgets(memoryStorage());
  for (const widget of HOY_WIDGETS) assert.equal(isWidgetShown(prefs, widget.id), true, widget.id);
});

check("quitar y volver a poner «Necesita atención»", () => {
  const storage = memoryStorage();
  let prefs = saveHoyWidgets(toggleHoyWidget(loadHoyWidgets(storage), "atencion"), storage);
  assert.equal(isWidgetShown(prefs, "atencion"), false);
  assert.equal(isWidgetShown(loadHoyWidgets(storage), "atencion"), false, "se guarda en el aparato");
  assert.equal(isWidgetShown(prefs, "mes"), true, "los demás siguen");
  prefs = saveHoyWidgets(toggleHoyWidget(prefs, "atencion"), storage);
  assert.equal(isWidgetShown(loadHoyWidgets(storage), "atencion"), true);
});

check("un id desconocido no cambia nada", () => {
  assert.deepEqual(toggleHoyWidget({ hidden: [] }, "nope"), { hidden: [], added: [], order: [] });
});

check("basura guardada se ignora", () => {
  assert.deepEqual(loadHoyWidgets(memoryStorage({ [HOY_WIDGETS_KEY]: "{no es json" })), { hidden: [], added: [], order: [] });
  assert.deepEqual(normalizeHoyWidgets({ hidden: "atencion" }), { hidden: [], added: [], order: [] });
  assert.deepEqual(normalizeHoyWidgets({ hidden: ["atencion", "atencion", "viejo"] }), { hidden: ["atencion"], added: [], order: [] });
  // Del catálogo no se «oculta», se agrega; y nada de lo de siempre se «agrega».
  assert.deepEqual(normalizeHoyWidgets({ hidden: ["liquidez"], added: ["mes", "liquidez"], order: ["x", "mes", "mes"] }), { hidden: [], added: ["liquidez"], order: ["mes"] });
});

check("sin localStorage (modo privado) sigue funcionando", () => {
  const broken = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); } };
  assert.deepEqual(loadHoyWidgets(broken), { hidden: [], added: [], order: [] });
  assert.deepEqual(saveHoyWidgets({ hidden: ["mes"] }, broken), { hidden: ["mes"], added: [], order: [] });
});

check("cada tarjeta de Mi día se puede quitar y poner", () => {
  const ids = HOY_WIDGETS.map((widget) => widget.id);
  assert.deepEqual(ids, [
    "disponible", "cheque", "mes", "movimientos", "proximo", "cierre",
    "tope-dia", "tope-semana", "tope-mes", "otras", "atencion",
  ]);
  for (const widget of HOY_WIDGETS) {
    assert.ok(widget.label && widget.hint && /^#[0-9a-f]{6}$/i.test(widget.accent), widget.id);
    const prefs = toggleHoyWidget({ hidden: [] }, widget.id);
    assert.equal(isWidgetShown(prefs, widget.id), false, widget.id);
    assert.equal(isWidgetShown(toggleHoyWidget(prefs, widget.id), widget.id), true, widget.id);
  }
});

check("la descripción del héroe menciona día y semana", () => {
  const mes = HOY_WIDGETS.find((widget) => widget.id === "mes");
  assert.match(mes.hint, /por día/);
  assert.match(mes.hint, /por semana/);
});

check("mostrar todos restablece y el conteo de ocultos cuadra", () => {
  const storage = memoryStorage();
  let prefs = saveHoyWidgets({ hidden: ["movimientos", "cierre", "otras"] }, storage);
  assert.equal(hiddenHoyWidgetsCount(prefs), 3);
  prefs = saveHoyWidgets(resetHoyWidgets(), storage);
  assert.equal(hiddenHoyWidgetsCount(prefs), 0);
  for (const widget of HOY_WIDGETS) assert.equal(isWidgetShown(loadHoyWidgets(storage), widget.id), true, widget.id);
});

check("preferencias viejas no esconden los widgets nuevos", () => {
  const prefs = loadHoyWidgets(memoryStorage({
    [HOY_WIDGETS_KEY]: JSON.stringify({ hidden: ["atencion", "tope-mes"] }),
  }));
  assert.equal(isWidgetShown(prefs, "atencion"), false);
  assert.equal(isWidgetShown(prefs, "movimientos"), true);
  assert.equal(isWidgetShown(prefs, "proximo"), true);
  assert.equal(isWidgetShown(prefs, "cheque"), true);
  assert.equal(isWidgetShown(prefs, "cierre"), true);
  assert.equal(isWidgetShown(prefs, "otras"), true);
});

check("el orden de fábrica de cada diseño no cambia si no tocas nada", () => {
  assert.deepEqual(ordenHoy({}, false), [...ORDEN_HOY]);
  assert.deepEqual(ordenHoy({}, true), [...ORDEN_HOY_V3]);
  // En V3 Movimientos va junto a Cheque, antes del héroe; en el de siempre, después.
  assert.ok(ORDEN_HOY_V3.indexOf("movimientos") < ORDEN_HOY_V3.indexOf("mes"));
  assert.ok(ORDEN_HOY.indexOf("mes") < ORDEN_HOY.indexOf("movimientos"));
  assert.equal(isHoyCustomized({}), false);
  // Todo widget tiene lugar en los dos órdenes, y ninguno se repite.
  const ids = [...HOY_WIDGETS, ...HOY_CATALOGO].map((w) => w.id).sort();
  assert.deepEqual([...ORDEN_HOY].sort(), ids);
  assert.deepEqual([...ORDEN_HOY_V3].sort(), ids);
});

check("subir y bajar mueve entre los que ves, y se guarda", () => {
  const storage = memoryStorage();
  let prefs = saveHoyWidgets(moveHoyWidget(loadHoyWidgets(storage), "atencion", -1, false), storage);
  const editor = widgetsEnEditor(loadHoyWidgets(storage), false);
  assert.equal(editor.at(-1), "otras", "«Necesita atención» subió uno y así se queda al recargar");
  assert.equal(editor.at(-2), "atencion");
  assert.equal(isHoyCustomized(prefs), true);
  // El primero no sube y el último no baja.
  assert.deepEqual(moveHoyWidget(prefs, "disponible", -1, false), prefs);
  assert.deepEqual(moveHoyWidget(prefs, "otras", 1, false), prefs);
  // En el diseño de siempre Cheque no está en el editor ni cuenta para mover.
  assert.equal(widgetsEnEditor({}, false).includes("cheque"), false);
  assert.equal(widgetsEnEditor({}, true).includes("cheque"), true);
  prefs = moveHoyWidget({}, "movimientos", -1, false);
  assert.deepEqual(widgetsEnEditor(prefs, false).slice(0, 3), ["disponible", "movimientos", "mes"]);
  prefs = moveHoyWidget(prefs, "movimientos", -1, false);
  assert.deepEqual(widgetsEnEditor(prefs, false).slice(0, 2), ["movimientos", "disponible"]);
});

check("«Necesita atención» cierra la página, también con un orden guardado de antes", () => {
  assert.equal(ORDEN_HOY.at(-1), "atencion");
  assert.equal(ORDEN_HOY_V3.at(-1), "atencion");
  const viejo = ["disponible", "atencion", "cierre", "mes", "movimientos", "otras"];
  const storage = memoryStorage({ [HOY_WIDGETS_KEY]: JSON.stringify({ hidden: ["otras"], added: ["deuda"], order: viejo }) });
  const prefs = loadHoyWidgets(storage);
  assert.deepEqual(prefs, { hidden: ["otras"], added: ["deuda"], order: ["disponible", "cierre", "mes", "movimientos", "otras", "atencion"] }, "solo se mueve ella");
  for (const v3 of [false, true]) assert.equal(widgetsEnPantalla(prefs, v3).at(-1), "atencion");
  // Es una sola vez: si después la subes, se queda donde la pusiste.
  saveHoyWidgets(moveHoyWidgetTo(prefs, "atencion", "disponible", false), storage);
  assert.equal(loadHoyWidgets(storage).order[0], "atencion");
});

check("arrastrar pone el widget en el lugar del otro", () => {
  const prefs = moveHoyWidgetTo({}, "cierre", "disponible", false);
  assert.equal(ordenHoy(prefs, false)[0], "cierre");
  assert.equal(ordenHoy(prefs, false)[1], "disponible");
  assert.deepEqual(moveHoyWidgetTo({}, "cierre", "nope", false), { hidden: [], added: [], order: [] });
  assert.deepEqual(moveHoyWidgetTo({}, "cierre", "cierre", false), { hidden: [], added: [], order: [] });
});

check("un widget sin lugar en tu orden guardado entra junto a su vecino de fábrica", () => {
  // Orden guardado de antes de que existiera «tope-semana».
  const viejo = ORDEN_HOY.filter((id) => id !== "tope-semana");
  const orden = ordenHoy({ order: viejo }, false);
  assert.equal(orden.length, ORDEN_HOY.length);
  assert.equal(orden[orden.indexOf("tope-dia") + 1], "tope-semana");
  // Un orden guardado antes de «Para gastar» también la recibe arriba.
  assert.equal(ordenHoy({ order: ["mes", "atencion", "otras"] }, false)[0], "disponible");
});

check("el catálogo empieza apagado, se agrega y se quita", () => {
  for (const widget of HOY_CATALOGO) {
    assert.ok(widget.label && widget.hint && /^#[0-9a-f]{6}$/i.test(widget.accent), widget.id);
    assert.equal(isWidgetShown({}, widget.id), false, widget.id);
  }
  assert.deepEqual(catalogoDisponible({}).map((w) => w.id), HOY_CATALOGO.map((w) => w.id));
  const storage = memoryStorage();
  let prefs = saveHoyWidgets(toggleHoyWidget(loadHoyWidgets(storage), "liquidez"), storage);
  assert.equal(isWidgetShown(loadHoyWidgets(storage), "liquidez"), true);
  assert.equal(catalogoDisponible(prefs).some((w) => w.id === "liquidez"), false);
  assert.ok(widgetsEnEditor(prefs, false).includes("liquidez"), "lo agregado sale en Tus widgets");
  assert.equal(widgetsEnEditor(prefs, false).includes("metas"), false, "lo no agregado no sale en Tus widgets");
  prefs = saveHoyWidgets(toggleHoyWidget(prefs, "liquidez"), storage);
  assert.equal(isWidgetShown(loadHoyWidgets(storage), "liquidez"), false);
  // Volver al diseño de siempre también quita el catálogo y el orden.
  prefs = saveHoyWidgets(resetHoyWidgets(), storage);
  assert.equal(isHoyCustomized(prefs), false);
});

check("bloques del diseño de siempre: mismo orden que antes", () => {
  const blocks = bloquesHoy({}, false, new Set(["dia"]));
  assert.deepEqual(blocks, [
    { type: "widget", id: "disponible" },
    { type: "widget", id: "mes" },
    { type: "widget", id: "movimientos" },
    { type: "duo", ids: ["proximo", "cierre"] },
    { type: "tope", periodo: "dia" },
    { type: "topes-vacios" },
    { type: "widget", id: "otras" },
    { type: "widget", id: "atencion" },
  ]);
  // Cheque no existe en el diseño de siempre.
  assert.equal(JSON.stringify(blocks).includes("cheque"), false);
});

check("bloques de V3: Cheque y Movimientos arriba, el resto en la rejilla", () => {
  const blocks = bloquesHoy({}, true, new Set());
  assert.deepEqual(blocks, [
    { type: "widget", id: "disponible" },
    { type: "dash", cheque: true, movimientos: true },
    { type: "grid", blocks: [{ type: "widget", id: "mes" }, { type: "duo", ids: ["proximo", "cierre"] }, { type: "topes-vacios" }] },
    { type: "widget", id: "otras" },
    { type: "widget", id: "atencion" },
  ]);
  // Sin Cheque, las acciones rápidas siguen en su lugar.
  assert.deepEqual(bloquesHoy({ hidden: ["cheque"] }, true)[1], { type: "dash", cheque: false, movimientos: true });
  // Movimientos movido lejos de Cheque se pinta por su cuenta, en la rejilla.
  const lejos = bloquesHoy(moveHoyWidgetTo({}, "movimientos", "cierre", true), true);
  assert.deepEqual(lejos[1], { type: "dash", cheque: true, movimientos: false });
  assert.ok(JSON.stringify(lejos[2]).includes('"movimientos"'));
});

check("Lo próximo y Cierre van juntos solo si los pones seguidos", () => {
  const separados = bloquesHoy(moveHoyWidgetTo({}, "cierre", "disponible", false), false);
  assert.deepEqual(separados[0], { type: "duo", ids: ["cierre"] });
  assert.ok(separados.some((b) => b.type === "duo" && b.ids.length === 1 && b.ids[0] === "proximo"));
  const unoOculto = bloquesHoy({ hidden: ["cierre"] }, false);
  assert.ok(unoOculto.some((b) => b.type === "duo" && b.ids.join() === "proximo"));
});

check("un widget del catálogo agregado sale en su lugar", () => {
  const blocks = bloquesHoy({ added: ["deuda"] }, false);
  const ids = blocks.map((b) => b.id || b.type);
  assert.ok(ids.indexOf("deuda") > ids.indexOf("topes-vacios") && ids.indexOf("deuda") < ids.indexOf("otras"));
  const v3 = bloquesHoy({ added: ["deuda"] }, true);
  assert.ok(v3.find((b) => b.type === "grid").blocks.some((b) => b.id === "deuda"), "en V3 entra en la rejilla");
  // Ocultar todo deja Hoy sin tarjetas, pero no rompe.
  const todo = HOY_WIDGETS.map((w) => w.id);
  assert.deepEqual(bloquesHoy({ hidden: todo }, false), []);
});

check("las tarjetas vacías van en una línea antes de lo que cierra Hoy, sin tocar tu orden", () => {
  const prefs = { hidden: [], added: ["colchon", "deuda"], order: [] };
  const vacias = new Set(["proximo", "tope-dia", "tope-semana", "colchon"]);
  const blocks = bloquesHoy(prefs, false, new Set(["mes"]), vacias);
  assert.deepEqual(blocks.map((b) => b.id || b.ids?.join("+") || b.periodo || b.type), ["disponible", "mes", "movimientos", "cierre", "mes", "deuda", "vacias", "otras", "atencion"]);
  assert.deepEqual(prefs, { hidden: [], added: ["colchon", "deuda"], order: [] });
  // V3: fuera de la rejilla. Sin Cheque ni sus datos, las acciones rápidas se quedan.
  const v3 = bloquesHoy(prefs, true, new Set(["mes"]), new Set([...vacias, "cheque"]));
  assert.deepEqual(v3.map((b) => b.id || b.type), ["disponible", "dash", "grid", "vacias", "otras", "atencion"]);
  assert.equal(sobranEnRejilla(v3[2].blocks), 1, "mes, cierre, topes del mes y deuda: una de más");
  // Si subiste «Necesita atención», no se cuela delante de ella.
  const arriba = bloquesHoy({ order: ["atencion", "disponible"] }, false, new Set(["mes"]), vacias).map((b) => b.id || b.type);
  assert.ok(arriba.indexOf("vacias") > arriba.indexOf("mes") && arriba[0] === "atencion");
  assert.equal(JSON.stringify(bloquesHoy({}, true)).includes("vacias"), false, "sin vacías no hay línea");
});

check("cada widget tiene un ícono que existe en NavIcon", () => {
  const navIcon = readFileSync(new URL("../src/NavIcon.jsx", import.meta.url), "utf8");
  for (const widget of [...HOY_WIDGETS, ...HOY_CATALOGO]) {
    assert.ok(widget.icon && navIcon.includes(`"${widget.icon}":`), `${widget.id}: ícono ${widget.icon}`);
  }
});

check("mover en pantalla salta los ocultos", () => {
  // Con «Presupuesto que te queda este mes» oculto, subir Movimientos lo pone antes de «Para gastar» en un solo toque.
  const hidden = ["mes"];
  const prefs = { hidden };
  assert.deepEqual(widgetsEnPantalla(prefs, false).slice(0, 2), ["disponible", "movimientos"]);
  const movido = moveHoyWidgetEnPantalla(prefs, "movimientos", -1, false);
  assert.deepEqual(widgetsEnPantalla(movido, false).slice(0, 2), ["movimientos", "disponible"]);
  assert.deepEqual(movido.hidden, hidden, "lo oculto sigue oculto");
  // Los extremos no se mueven; un oculto tampoco.
  assert.deepEqual(moveHoyWidgetEnPantalla(prefs, "disponible", -1, false), { hidden, added: [], order: [] });
  assert.deepEqual(moveHoyWidgetEnPantalla(prefs, "mes", 1, false), { hidden, added: [], order: [] });
  assert.equal(widgetsEnPantalla({}, true).includes("liquidez"), false, "el catálogo sin agregar no está en pantalla");
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-hoy-widgets: FALLÓ");

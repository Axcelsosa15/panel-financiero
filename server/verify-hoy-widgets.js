/**
 * Hoy · Mi día: widgets que se quitan y se ponen (src/simple/hoyWidgets.js).
 *
 * Lo que fija este archivo:
 *  - Sin nada guardado, todos los widgets se ven («Necesita atención» incluido).
 *  - Quitar y poner es reversible y se guarda en este aparato.
 *  - Un id desconocido o basura en localStorage no rompe nada.
 *  - Un widget nuevo sale visible aunque ya tengas preferencias guardadas.
 */
import assert from "node:assert/strict";
import {
  HOY_WIDGETS,
  HOY_WIDGETS_KEY,
  hiddenHoyWidgetsCount,
  isWidgetShown,
  loadHoyWidgets,
  normalizeHoyWidgets,
  resetHoyWidgets,
  saveHoyWidgets,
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
  assert.deepEqual(toggleHoyWidget({ hidden: [] }, "nope"), { hidden: [] });
});

check("basura guardada se ignora", () => {
  assert.deepEqual(loadHoyWidgets(memoryStorage({ [HOY_WIDGETS_KEY]: "{no es json" })), { hidden: [] });
  assert.deepEqual(normalizeHoyWidgets({ hidden: "atencion" }), { hidden: [] });
  assert.deepEqual(normalizeHoyWidgets({ hidden: ["atencion", "atencion", "viejo"] }), { hidden: ["atencion"] });
});

check("sin localStorage (modo privado) sigue funcionando", () => {
  const broken = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); } };
  assert.deepEqual(loadHoyWidgets(broken), { hidden: [] });
  assert.deepEqual(saveHoyWidgets({ hidden: ["mes"] }, broken), { hidden: ["mes"] });
});

check("cada tarjeta de Mi día se puede quitar y poner", () => {
  const ids = HOY_WIDGETS.map((widget) => widget.id);
  assert.deepEqual(ids, [
    "atencion", "cheque", "mes", "movimientos", "proximo", "cierre",
    "tope-dia", "tope-semana", "tope-mes", "otras",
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

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-hoy-widgets: FALLÓ");

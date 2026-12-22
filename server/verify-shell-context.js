/**
 * Unit checks for sticky shell context + strip stats (UI only).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shellContext, shellGroup, shellGroupTitle, shellStripStats } from "../src/shellContext.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

check("group flujo resumen", shellGroup("/panorama"), "flujo");
check("group flujo mes", shellGroup("/mes/3/semana/1"), "flujo");
check("group patrimonio etapas", shellGroup("/etapas"), "patrimonio");
check("group patrimonio balance", shellGroup("/balance"), "patrimonio");
check("group patrimonio equity", shellGroup("/equity"), "patrimonio");
check("group patrimonio deudas", shellGroup("/deudas"), "patrimonio");
check("group herramientas ayuda", shellGroup("/ayuda"), "herramientas");
check("group herramientas ajustes", shellGroup("/ajustes"), "herramientas");

const state = {
  household: { name: "Casa Axcel" },
  today: "2026-03-15",
  activeMonth: { id: 3, label: "Mar-2026" },
  dashboard: {
    flow: 420,
    due15: 120,
    due15Count: 2,
    totalBalance: 8450,
    freeLabel: "Jun-2029",
  },
};

const ctx = shellContext("/mes", state);
check("context page Mes", ctx.page, "Mes");
check("context month", ctx.month, "Mar-2026");
check("context household", ctx.household, "Casa Axcel");
check("context groupTitle Presupuesto", ctx.groupTitle, "Presupuesto");

// El nombre del grupo es el mismo flujo que en el diseño nuevo (cambio A, 19 dic).
check("título Pasivos es Deudas", shellGroupTitle("/deudas"), "Deudas");
check("título Panorama es Patrimonio", shellGroupTitle("/panorama"), "Patrimonio");
check("título Próximos es Metas", shellGroupTitle("/proximos"), "Metas");
check("título Anual es Metas", shellGroupTitle("/anual"), "Metas");
check("título Etapas es Metas", shellGroupTitle("/etapas"), "Metas");
check("título Mapa financiero es Patrimonio", shellGroupTitle("/mapa-financiero"), "Patrimonio");
check("título Semana es Presupuesto", shellGroupTitle("/mes/3/semana/1"), "Presupuesto");
check("título ruta desconocida", shellGroupTitle("/no-existe"), "Hoy");

const flujo = shellStripStats("/panorama", state);
check("flujo strip length", flujo.length, 3);
check("flujo first id", flujo[0].id, "flow");
check("flujo has due", flujo.some((s) => s.id === "due"), true);

const patrimonio = shellStripStats("/deudas", state);
check("patrimonio first id", patrimonio[0].id, "debt");
check("patrimonio free label", patrimonio[1].value, "Jun-2029");
const partial=shellStripStats("/deudas",{...state,debts:{rows:[{name:"Pendiente QA",currentBalance:null}]}}).find(x=>x.id==="free");
check("proyección desconocida se muestra provisional",partial.label,"Plazo provisional");

const empty = shellStripStats("/panorama", null);
check("no state empty strip", empty, []);

// Una baldosa que vale «—» no dice nada y aun así se comía ~130px de pantalla
// en un móvil, justo encima del contenido.
const sinDatos = {
  activeMonth: { id: 12, label: "Dic-2026" },
  dashboard: { flow: 0, due15: 0, due15Count: 0, totalBalance: 0 },
};
const filtradas = shellStripStats("/", sinDatos);
check("sin flujo no hay baldosa de flujo", filtradas.some((s) => s.id === "flow"), false);
check("sin pagos no hay baldosa de pagos", filtradas.some((s) => s.id === "due"), false);
check("deuda en cero sí se muestra ($0 es un dato)", filtradas.some((s) => s.id === "debt"), true);
check("ninguna baldosa vale «—»", filtradas.every((s) => s.value !== "—"), true);

if (failures.length) {
  console.error("FAIL shell-context\n" + failures.join("\n"));
  process.exit(1);
}

// Cromado compartido: toques ≥44px y letra ≥0.8rem.
const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/workspace.css", import.meta.url), "utf8");
const design = readFileSync(new URL("../src/designSystem.css", import.meta.url), "utf8");
const panels = readFileSync(new URL("../src/panelWorkspace.css", import.meta.url), "utf8");
const clock = readFileSync(new URL("../src/dayClock.css", import.meta.url), "utf8");
const mobile = readFileSync(new URL("../src/mobile.css", import.meta.url), "utf8");
assert.match(workspace, /\.brand-row \.quick-add-header \{ min-height: 44px/, "«+ Nuevo» debe poder tocarse (44px)");
assert.match(workspace, /\.edit-toggle, \.cmd-trigger \{[^}]*min-height: 44px/, "Buscar y el menú de la vista deben poder tocarse (44px)");
assert.match(workspace, /\.nav a \{ min-height: 44px/, "los enlaces del menú deben poder tocarse (44px)");
assert.match(workspace, /\.side-collapse-toggle \{ min-height: 44px/, "colapsar el panel lateral debe poder tocarse (44px)");
assert.match(workspace, /\.workspace-button \{[^}]*min-height: 44px/, "«Personalizar layout» en escritorio debe poder tocarse (44px)");
assert.match(styles, /\.shell-month \{[^}]*min-height: 44px/, "el mes del shell debe poder tocarse (44px)");
assert.match(styles, /\.shell-new-design \{[^}]*min-height: 44px/, "«Ir al diseño nuevo» debe poder tocarse (44px)");
assert.match(styles, /\.cmd-kbd \{[^}]*font-size: 0\.8rem/, "el atajo ⌘K debe leerse (0.8rem)");
assert.match(styles, /\.nav-group-title \{[^}]*font-size: 0\.8rem/, "los títulos del menú deben leerse (0.8rem)");
assert.match(styles, /\.side-conexiones-title \{[^}]*font-size: 0\.8rem/, "CONEXIONES del panel lateral debe leerse (0.8rem)");
assert.match(styles, /\.side-conexiones-count \{[^}]*font-size: 0\.8rem/, "el conteo de Conexiones debe leerse (0.8rem)");
assert.match(design, /\.shell-stat-label \{[^}]*font-size: \.8rem/, "las etiquetas de la tira deben leerse (0.8rem)");
assert.match(design, /\.nav-group-title \{ font-size: \.8rem/, "los títulos del menú en el sistema visual deben leerse (0.8rem)");
assert.match(panels, /\.pw-actions \.pw-jump \{[^}]*min-height:44px/, "«Ir a panel» debe poder tocarse (44px)");
assert.match(panels, /\.pw-control-fields label \{[^}]*font-size: \.8rem/, "las etiquetas de Personalizar layout deben leerse (0.8rem)");
assert.match(panels, /\.pw-resize \{[^}]*width: 44px; height: 44px/, "el asa de redimensionar debe poder tocarse (44px)");
assert.match(clock, /\.day-clock-left \{[^}]*font-size: 0\.8rem/, "la cuenta regresiva debe leerse (0.8rem)");
assert.match(clock, /\.day-clock\.is-classic \.day-clock-left \{ font-size: 0\.8rem/, "el cierre del día en el shell debe leerse (0.8rem)");
assert.match(mobile, /\.shell-month \{[^}]*min-height: 44px/, "en el teléfono el mes del shell debe poder tocarse (44px)");
assert.match(mobile, /\.pw-toolbar button, \.pw-controls button, \.pw-toolbar select \{ min-height: 44px/, "en el teléfono Personalizar layout debe poder tocarse (44px)");
console.log("PASS shell-context");

/**
 * Mapa de pestañas (18 dic 2026): Plan se parte en Presupuesto y Deudas,
 * Simulador abre desde Deudas y desde Herramientas, y Metas estrena «Resumen
 * de metas». Regla de Axcel (17 dic): «no elimines ningun feature ni pestaña».
 *
 * Lo que fija este archivo, contra una foto tomada de main ANTES del cambio
 * (no contra lo que deriva el código, que sería compararlo consigo mismo):
 *  1. Cada ruta del marco que existía sigue abriendo la misma pestaña y la
 *     misma página vieja. Solo Pasivos cambia de flujo (Plan → Deudas).
 *  2. Cada ruta del panel completo sigue llevando al mismo sitio del marco.
 *  3. Varios gastos, Pendientes, Apartar, Ideas y el resto siguen a la vista.
 *  4. La barra de abajo es Hoy · Presupuesto · [+] · Deudas · Metas · Más.
 *  5. Ningún flujo pasa de 6 pestañas (en el teléfono no caben más).
 *  6. Cada enlace de Conexiones apunta a una ruta del marco que existe.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { FLOWS, IN_MAS, allSimplePaths, renamedPath, simpleRoute } from "../src/simple/routes.js";
import { simpleConexiones, toSimplePath } from "../src/simple/links.js";

function ok(msg) {
  console.log("ok ", msg);
}

// --- Foto de main antes del cambio (bb936fe) ---------------------------------
// [pestaña, página vieja que envuelve, página del marco]
const ANTES_MARCO = {
  "/hoy": ["resumen", null, "hoy/resumen"],
  "/hoy/anotar": ["anotar", null, "hoy/anotar"],
  "/hoy/cierre": ["cierre", null, "hoy/cierre"],
  "/rutina": ["rutina", null, "hoy/rutina"],
  "/plan": ["varios", null, "plan/varios"],
  "/plan/pendientes": ["pendientes", null, "plan/pendientes"],
  "/plan/presupuesto": ["presupuesto", null, "plan/presupuesto"],
  "/plan/mes": ["mes", "/mes", "plan/mes"],
  "/plan/movimientos": ["movimientos", "/detalle", "plan/movimientos"],
  "/plan/pasivos": ["pasivos", "/deudas", "plan/pasivos"],
  "/plan/cheque": ["cheque", "/cheque", "plan/cheque"],
  "/metas": ["proximos", null, "metas/proximos"],
  "/metas/apartar": ["apartar", null, "metas/apartar"],
  "/metas/ideas": ["ideas", null, "metas/ideas"],
  "/metas/anual": ["anual", "/anual", "metas/anual"],
  "/patrimonio": ["cuentas", "/cuentas", "patrimonio/cuentas"],
  "/patrimonio/balance": ["balance", "/balance", "patrimonio/balance"],
  "/patrimonio/flujo": ["flujo", null, "patrimonio/flujo"],
  "/patrimonio/capital": ["capital", "/equity", "patrimonio/capital"],
  "/patrimonio/fondeo": ["fondeo", "/prop-firms", "patrimonio/fondeo"],
  "/herramientas": ["panorama", "/panorama", "herramientas/panorama"],
  "/herramientas/simulador": ["simulador", "/simulador", "herramientas/simulador"],
  "/herramientas/etapas": ["etapas", "/etapas", "herramientas/etapas"],
  "/herramientas/categorias": ["categorias", "/categorias", "herramientas/categorias"],
  "/herramientas/reglas": ["reglas", null, "herramientas/reglas"],
  "/herramientas/ajustes": ["ajustes", "/ajustes", "herramientas/ajustes"],
  "/herramientas/guia": ["guia", "/ayuda", "herramientas/guia"],
  "/patrimonio/mapa-financiero": ["cuentas", "/mapa-financiero", "patrimonio/cuentas"],
  "/plan/presupuesto/completo": ["presupuesto", "/presupuesto", "plan/presupuesto"],
  "/metas/proximos": ["proximos", "/proximos", "metas/proximos"],
  "/mas": [null, null, "mas"],
  "/plan/mes/12": ["mes", "/mes/12", "plan/mes"],
  "/plan/mes/12/semana/2": ["mes", "/mes/12/semana/2", "plan/mes"],
  "/plan/mes/12/dia/2026-12-05": ["mes", "/mes/12/dia/2026-12-05", "plan/mes"],
};

const ANTES_CLASICO = {
  "/panorama": "/herramientas",
  "/etapas": "/herramientas/etapas",
  "/balance": "/patrimonio/balance",
  "/detalle": "/plan/movimientos",
  "/mes": "/plan/mes",
  "/cuentas": "/patrimonio",
  "/equity": "/patrimonio/capital",
  "/prop-firms": "/patrimonio/fondeo",
  "/deudas": "/plan/pasivos",
  "/cheque": "/plan/cheque",
  "/presupuesto": "/plan/presupuesto/completo",
  "/categorias": "/herramientas/categorias",
  "/proximos": "/metas/proximos",
  "/mapa-financiero": "/patrimonio/mapa-financiero",
  "/simulador": "/herramientas/simulador",
  "/anual": "/metas/anual",
  "/ajustes": "/herramientas/ajustes",
  "/ayuda": "/herramientas/guia",
  "/mes/12": "/plan/mes/12",
  "/mes/12/semana/2": "/plan/mes/12/semana/2",
};

// Lo único que se mueve a propósito: Pasivos pasa al flujo Deudas.
const MOVIDAS = { "/plan/pasivos": "deudas/pasivos", "/herramientas": "patrimonio/panorama", "/herramientas/simulador": "deudas/simulador", "/herramientas/etapas": "metas/etapas" };
const MOVIDAS_CLASICO = { "/panorama": "/patrimonio/panorama", "/etapas": "/metas/etapas", "/simulador": "/plan/simulador" };

// --- 1. Nada que existía se perdió -------------------------------------------

for (const [path, [tab, legacy, page]] of Object.entries(ANTES_MARCO)) {
  const hit = simpleRoute(path);
  assert.ok(hit, `${path} ya no abre nada`);
  assert.equal(hit.tab?.id ?? null, tab, `${path} abría «${tab}» y ahora abre «${hit.tab?.id}»`);
  assert.equal(hit.legacy ?? null, legacy, `${path} envolvía ${legacy} y ahora ${hit.legacy}`);
  assert.equal(hit.page, MOVIDAS[path] || page, `${path} cambió de página del marco sin estar en la lista de movidas`);
}
ok(`las ${Object.keys(ANTES_MARCO).length} rutas del marco de antes abren la misma pestaña y la misma página`);

for (const [route, frame] of Object.entries(ANTES_CLASICO)) {
  assert.equal(toSimplePath(route), MOVIDAS_CLASICO[route] || frame, `el panel completo «${route}» ya no lleva a ${frame}`);
}
ok(`las ${Object.keys(ANTES_CLASICO).length} rutas del panel completo llevan al mismo sitio que antes`);

assert.equal(renamedPath("/organizar"), "/plan", "/organizar ya no lleva a Presupuesto");
assert.equal(renamedPath("/futuro"), "/metas", "/futuro ya no lleva a Metas");
ok("los nombres viejos (/organizar, /futuro) siguen llevando a su sitio");

// --- 2. Cada pestaña de antes sigue a la vista en algún flujo ----------------

const visibles = new Set(FLOWS.flatMap((flow) => flow.tabs.map((tab) => tab.id)));
const antes = new Set(Object.values(ANTES_MARCO).map(([tab]) => tab).filter(Boolean));
for (const id of antes) assert.ok(visibles.has(id), `la pestaña «${id}» ya no sale en ningún flujo`);
ok(`las ${antes.size} pestañas de antes salen en la barra de algún flujo`);

const plan = FLOWS.find((flow) => flow.id === "plan");
assert.equal(plan.label, "Presupuesto");
assert.equal(plan.tabs[0].id, "varios", "Varios gastos tiene que ser lo primero de Presupuesto");
assert.equal(plan.tabs[0].path, "/plan", "Varios gastos sigue en /plan");
assert.deepEqual(plan.tabs.map((tab) => tab.id), ["varios", "pendientes", "presupuesto", "mes", "movimientos", "cheque"]);
ok("Presupuesto: Varios gastos, Pendientes, Presupuesto, Mes, Movimientos y Cheque");

const deudas = FLOWS.find((flow) => flow.id === "deudas");
assert.ok(deudas, "falta el flujo Deudas");
assert.deepEqual(deudas.tabs.map((tab) => [tab.id, tab.path, tab.legacy]), [
  ["pasivos", "/plan/pasivos", "/deudas"],
  ["pagos-fijos", "/plan/pagos-fijos", undefined],
  ["simulador", "/plan/simulador", "/simulador"],
]);
assert.equal(simpleRoute("/plan/pagos-fijos").flow.id, "deudas", "Pagos fijos vive en Deudas");
assert.equal(simpleRoute("/plan/pagos-fijos").legacy, undefined, "Pagos fijos es nativo: no envuelve nada");
const herramientas = FLOWS.find((flow) => flow.id === "herramientas");
const simA = deudas.tabs.find((tab) => tab.id === "simulador");
assert.ok(!herramientas.tabs.some(tab => ["simulador", "etapas", "panorama"].includes(tab.id)));
assert.ok(!simA.alias, "el Simulador tiene una sola casa: Deudas");
assert.equal(simpleRoute("/herramientas/simulador").flow.id, "deudas");
assert.equal(simpleRoute("/herramientas/etapas").flow.id, "metas");
assert.equal(simpleRoute("/herramientas").flow.id, "patrimonio");
assert.equal(simpleRoute("/herramientas/categorias").flow.id, "herramientas");
ok("Deudas: Pasivos, Pagos fijos y Simulador; los enlaces anteriores redirigen");

const hoy = FLOWS.find((flow) => flow.id === "hoy");
assert.deepEqual(hoy.tabs.map((tab) => tab.id), ["resumen", "anotar", "cierre", "rutina", "patrones", "retos"]);
for (const path of ["/hoy/patrones", "/hoy/retos"]) {
  assert.equal(simpleRoute(path).flow.id, "hoy", `${path} vive en Hoy`);
  assert.equal(simpleRoute(path).legacy, undefined, `${path} es nativa: no envuelve nada`);
}
ok("Hoy: Resumen, Anotar, Cierre, Rutina, Patrones y Retos");

const metas = FLOWS.find((flow) => flow.id === "metas");
assert.deepEqual(metas.tabs.map((tab) => tab.id), ["resumen-metas", "proximos", "apartar", "ideas", "anual", "etapas"]);
assert.equal(simpleRoute("/metas/apartar").tab.id, "apartar", "Apartar se perdió");
assert.equal(simpleRoute("/metas/resumen").tab.id, "resumen-metas");
assert.equal(simpleRoute("/metas/resumen").legacy, undefined, "Resumen de metas es nativo: no envuelve nada");
ok("Metas: Resumen de metas, Próximos, Apartar, Ideas y Anual");

// --- 3. Barra de abajo y tamaño de los flujos --------------------------------

// Misma cuenta que SimpleApp.jsx (BOTTOM); simple.css pone el + en la columna 3.
const bottom = FLOWS.map((flow) => flow.id).filter((id) => !IN_MAS.includes(id));
assert.deepEqual(bottom, ["hoy", "plan", "deudas", "metas"], "barra de abajo: Hoy · Presupuesto · [+] · Deudas · Metas · Más");
assert.deepEqual(bottom.map((id) => FLOWS.find((flow) => flow.id === id).label), ["Hoy", "Presupuesto", "Deudas", "Metas"]);
assert.deepEqual(IN_MAS, ["patrimonio", "herramientas"], "Patrimonio y Herramientas siguen en «Más»");
ok("barra de abajo: Hoy · Presupuesto · [+] · Deudas · Metas · Más");

for (const flow of FLOWS) {
  assert.ok(flow.tabs.length >= 1 && flow.tabs.length <= 6, `«${flow.label}» tiene ${flow.tabs.length} pestañas (máximo 6)`);
  assert.ok(flow.hint && flow.hint.length <= 60, `«${flow.label}» necesita una pista corta`);
}
ok("ningún flujo pasa de 6 pestañas");

// --- 4. Conexiones: cada enlace apunta a algo que existe ---------------------

const frame = new Set(allSimplePaths());
const mesId = "m-test";
const estado = {
  activeMonth: { id: mesId, month: 12, year: 2026 },
  months: [{ id: mesId, month: 12, year: 2026 }],
  plans: [], ledger: [], accounts: [], debts: { rows: [] }, investments: { goals: { rows: [] } }, kpis: {},
};
let enlaces = 0;
for (const flow of FLOWS) {
  for (const tab of flow.tabs) {
    const current = simpleRoute(tab.path);
    let lista;
    try {
      lista = simpleConexiones(current, estado, tab.path);
    } catch (error) {
      assert.fail(`las Conexiones de ${tab.path} fallan con un estado casi vacío: ${error.message}`);
    }
    for (const item of lista || []) {
      const href = String(item.href || item.path || "").replace(/^#/, "").split(/[?#]/)[0];
      if (!href) continue;
      enlaces += 1;
      assert.ok(simpleRoute(href) || frame.has(href), `Conexiones de ${tab.path}: «${item.label}» apunta a ${href}, que no existe`);
    }
  }
}
assert.ok(enlaces > 0, "no se revisó ningún enlace de Conexiones");
ok(`${enlaces} enlaces de Conexiones apuntan a rutas del marco que existen`);

console.log("PASS mapa de pestañas: nada se perdió, páginas movidas con alias compatibles");

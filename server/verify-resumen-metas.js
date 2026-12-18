/**
 * Metas › Resumen de metas (mapa de pestañas, 18 dic 2026).
 *
 * La pestaña solo lee: etapa (Etapas), fondo de emergencia (Cheque/Etapas) y
 * metas de inversión (Capital). Lo que fija este archivo:
 *  - Con el estado real que calcula finance.js, los números salen bien.
 *  - Con estados vacíos, a medias o con basura, nunca lanza y nunca pinta NaN.
 *  - No escribe: el estado que recibe sale idéntico.
 *  - Cada enlace lleva a una ruta del marco que existe.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { simpleRoute } from "../src/simple/routes.js";
import { FONDO_SEMANAS, RESUMEN_LINKS, clamp01, finite, isoToday, resumenMetas } from "../src/simple/metasResumen.js";

function ok(msg) {
  console.log("ok ", msg);
}

const TODAY = "2026-12-18";

/** Ningún número del resultado puede ser NaN ni infinito. */
function sinNumerosRotos(value, where = "resumen") {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `${where} es ${value}`);
    return;
  }
  if (Array.isArray(value)) value.forEach((item, i) => sinNumerosRotos(item, `${where}[${i}]`));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) sinNumerosRotos(v, `${where}.${k}`);
}

// --- 1. Ayudantes -------------------------------------------------------------

assert.equal(finite(""), null);
assert.equal(finite(null), null);
assert.equal(finite(undefined), null);
assert.equal(finite(true), null);
assert.equal(finite("abc"), null);
assert.equal(finite(NaN), null);
assert.equal(finite(Infinity), null);
assert.equal(finite("12.5"), 12.5);
assert.equal(finite(0), 0);
assert.equal(clamp01(1.7), 1);
assert.equal(clamp01(-3), 0);
assert.equal(clamp01("x"), null);
assert.match(isoToday(new Date(2026, 11, 5)), /^2026-12-05$/);
ok("finite, clamp01 e isoToday: vacío no es cero, basura no es número");

// --- 2. Con el estado que calcula la app de verdad ----------------------------

const vacio = compute(seedToModel(initialData()), TODAY);
const r0 = resumenMetas(vacio, TODAY);
assert.equal(r0.etapa.known, true, "con datos iniciales la etapa se puede calcular");
assert.ok(r0.etapa.name, "la etapa tiene nombre");
assert.equal(r0.metas.count, 0);
assert.equal(r0.fondo.reserve, null, "sin fondo anotado, el fondo es «sin anotar», no $0");
sinNumerosRotos(r0);
ok(`estado inicial real: etapa «${r0.etapa.name}», sin metas y sin fondo anotado`);

// --- 3. Metas, fondo y deuda con números conocidos ----------------------------

const lleno = {
  ...vacio,
  kpis: { ...vacio.kpis, emergencyFund: 650 },
  investments: {
    goals: {
      rows: [
        { id: "g1", name: "Cuenta del niño", scopeValue: 1500, targetAmount: 1000, progressPct: 1.5, remaining: 0, targetDate: "2027-06-01" },
        { id: "g2", name: "Roth", scopeValue: 250, targetAmount: 1000, progressPct: 0.25, remaining: 750, targetDate: "2027-03-01" },
        { id: "g3", name: "Atrasada", scopeValue: 100, targetAmount: 400, progressPct: null, remaining: null, targetDate: "2026-11-01" },
        { id: "g4", name: "Sin fecha", scopeValue: null, targetAmount: 500, targetDate: null },
      ],
    },
  },
  debts: { rows: [{ currentBalance: 1200 }, { currentBalance: 0 }, { currentBalance: "300" }] },
};
const r1 = resumenMetas(lleno, TODAY);
assert.deepEqual(r1.metas.rows.map((g) => g.id), ["g3", "g2", "g4", "g1"], "primero las abiertas por fecha, las cumplidas al final");
const [g3, g2, g4, g1] = r1.metas.rows;
assert.equal(g1.done, true);
assert.equal(g1.progress, 1, "más del 100 % se muestra como 100 %");
assert.equal(g2.remaining, 750);
assert.equal(g3.progress, 0.25, "sin progressPct, se calcula de lo que hay contra el objetivo");
assert.equal(g3.remaining, 300);
assert.equal(g3.late, true, "la fecha ya pasó y no está cumplida");
assert.equal(g2.late, false);
assert.equal(g4.progress, null, "sin valor actual no se inventa progreso");
assert.equal(r1.metas.count, 4);
assert.equal(r1.metas.done, 1);
assert.equal(r1.metas.late, 1);
assert.equal(r1.metas.totalTarget, 2900);
assert.equal(r1.metas.totalMissing, 750 + 300);
assert.equal(r1.fondo.reserve, 650);
assert.equal(r1.deuda.count, 2, "las deudas en cero no cuentan");
assert.equal(r1.deuda.total, 1500);
sinNumerosRotos(r1);
ok("metas de inversión: orden, progreso, lo que falta y atrasos salen bien");

if (r1.fondo.target != null) {
  assert.equal(r1.fondo.target, r1.fondo.weeklySpend * FONDO_SEMANAS.completa);
  assert.ok(r1.fondo.progress >= 0 && r1.fondo.progress <= 1);
  ok(`fondo de emergencia: meta de ${FONDO_SEMANAS.completa} semanas de gasto`);
} else {
  assert.equal(r1.fondo.missing, null, "sin gasto semanal no hay meta ni «falta»");
  ok("fondo de emergencia: sin semanas de gasto no inventa una meta");
}

// --- 4. No escribe nada -------------------------------------------------------

const antes = JSON.stringify(lleno);
resumenMetas(lleno, TODAY);
assert.equal(JSON.stringify(lleno), antes, "Resumen de metas cambió el estado que leyó");
const congelado = structuredClone(lleno);
deepFreeze(congelado);
assert.doesNotThrow(() => resumenMetas(congelado, TODAY), "con el estado congelado (solo lectura) falla");
ok("solo lee: el estado sale idéntico, y funciona con el estado congelado");

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

// --- 5. Basura: nunca lanza, nunca pinta NaN ----------------------------------

const basura = [
  undefined,
  null,
  0,
  "texto",
  [],
  {},
  { kpis: null, investments: null, debts: null },
  { kpis: { emergencyFund: "mucho" }, investments: { goals: "no" }, debts: { rows: "no" } },
  { investments: { goals: { rows: [null, 3, "x", { targetAmount: NaN, scopeValue: Infinity, progressPct: "?" }, { name: 42, targetDate: "mañana" }] } } },
  { investments: { goals: [{ name: "  ", targetAmount: "1000", scopeValue: "250" }] } },
  { debts: { rows: [{ currentBalance: NaN }, null, { currentBalance: -50 }] } },
  { accounts: "rotas", months: { plan: "no" }, kpis: { emergencyFund: -100 } },
];
for (const [i, estado] of basura.entries()) {
  let r;
  assert.doesNotThrow(() => { r = resumenMetas(estado, TODAY); }, `el estado roto #${i} hace fallar la pestaña`);
  sinNumerosRotos(r, `basura #${i}`);
  assert.ok(Array.isArray(r.metas.rows));
  assert.ok(Array.isArray(r.etapa.missing));
  for (const goal of r.metas.rows) {
    assert.equal(typeof goal.name, "string");
    assert.ok(goal.name.trim(), "una meta sin nombre recibe uno");
    if (goal.progress != null) assert.ok(goal.progress >= 0 && goal.progress <= 1);
    if (goal.remaining != null) assert.ok(goal.remaining >= 0, "lo que falta nunca es negativo");
  }
}
const texto = resumenMetas({ investments: { goals: [{ name: "  ", targetAmount: "1000", scopeValue: "250" }] } }, TODAY);
assert.equal(texto.metas.rows[0].progress, 0.25, "números escritos como texto se leen");
assert.equal(texto.metas.rows[0].name, "Meta sin nombre");
const negativa = resumenMetas({ debts: { rows: [{ currentBalance: -50 }] } }, TODAY);
assert.equal(negativa.deuda.total, 0, "un saldo negativo no resta deuda");
assert.doesNotThrow(() => resumenMetas({}, "no-es-fecha"));
ok(`${basura.length} estados rotos: ninguno hace fallar la pestaña ni pinta NaN`);

// --- 6. Enlaces ---------------------------------------------------------------

for (const [name, path] of Object.entries(RESUMEN_LINKS)) {
  const hit = simpleRoute(path);
  assert.ok(hit?.tab, `el enlace «${name}» (${path}) no abre ninguna pestaña`);
}
assert.ok(Object.isFrozen(RESUMEN_LINKS), "los enlaces no se pueden cambiar en caliente");
assert.equal(simpleRoute(RESUMEN_LINKS.capital).legacy, "/equity", "Capital tiene que ser donde se editan las metas");
assert.equal(simpleRoute(RESUMEN_LINKS.etapas).legacy, "/etapas");
ok("cada enlace del resumen abre una pestaña que existe, y Capital es donde se editan las metas");

console.log("PASS resumen de metas: lee bien, nunca se rompe y no escribe nada");

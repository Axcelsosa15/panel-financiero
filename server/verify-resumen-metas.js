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
import { vistaMetas } from "../src/simple/hoyCatalogo.js";
import { FONDO_SEMANAS, RESUMEN_LINKS, apartarPorSemana, apartarPorSemanaCentavos, clamp01, diasEntre, finite, isoToday, resumenMetas } from "../src/simple/metasResumen.js";
import { PATRIMONIO_LINKS, resumenPatrimonio } from "../src/simple/patrimonioResumen.js";
import { readFileSync } from "node:fs";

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
assert.equal(r0.etapa.missing.length, 4, "Emergencia muestra los cuatro criterios, no recorta a tres");
assert.equal(r0.etapa.missing.length, r0.etapa.total - r0.etapa.done);
assert.ok(r0.etapa.missing.every(c => c.status === "unknown" && c.detail), "el dato faltante no se confunde con pendiente comprobado");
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
assert.equal(r1.metas.missingUnknown, 1, "la meta sin saldo no desaparece de la advertencia de subtotales");
assert.equal(r1.metas.confirmedMissing, r1.metas.totalMissing);
const parcial = resumenMetas({
  investments:{ rows:[{investmentAccountId:1,currentValue:null},{investmentAccountId:2,currentValue:40}],
    goals:[{id:1,name:"Parcial",investmentAccountId:1,targetAmount:100,scopeValue:0,remaining:100,targetDate:"2027-01-01"},
      {id:2,name:"Conocido",investmentAccountId:2,targetAmount:100,scopeValue:40,remaining:60,targetDate:"2027-01-01"},
      {id:3,name:"Total",targetAmount:100,scopeValue:40,remaining:60,targetDate:"2027-01-01"}]}
},TODAY).metas;
assert.equal(parcial.missingUnknown,2,"valores pendientes afectan a la cuenta específica y al portafolio, no a otras cuentas");
assert.equal(parcial.confirmedMissing,60,"solo resta pendiente confirmado");
assert.equal(parcial.rows.find(g => g.id===1).weekly,null,"no ofrecer ahorro semanal con valuación incompleta");
assert.ok(parcial.rows.find(g => g.id===2).weekly>0);
assert.equal(parcial.rows.find(g => g.id===3).scopeIncomplete,true);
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

// --- 5b. Fase 3: cuánto apartar por semana y días que cubre el fondo -----------

assert.equal(diasEntre("2026-12-18", "2026-12-25"), 7);
assert.equal(diasEntre("2026-12-18", "2027-03-08"), 80, "cruza año y horario de verano sin perder un día");
assert.equal(diasEntre("2026-12-18", "2026-12-18"), 0);
assert.equal(diasEntre("x", "2026-12-18"), null);
assert.deepEqual(apartarPorSemana(700, "2026-12-25", TODAY), { weeksLeft: 1, weekly: 700 }, "a 7 días es una semana");
assert.deepEqual(apartarPorSemana(800, "2026-12-26", TODAY), { weeksLeft: 2, weekly: 400 }, "un día más ya es otra semana");
assert.deepEqual(apartarPorSemana(300, TODAY, TODAY), { weeksLeft: 1, weekly: 300 }, "el día de la fecha todavía cuenta");
assert.deepEqual(apartarPorSemana(300, "2026-12-17", TODAY), { weeksLeft: null, weekly: null }, "fecha pasada: no se inventa un monto");
assert.deepEqual(apartarPorSemana(0, "2027-01-30", TODAY), { weeksLeft: null, weekly: null }, "nada que falte, nada que apartar");
assert.deepEqual(apartarPorSemana(300, null, TODAY), { weeksLeft: null, weekly: null });
assert.deepEqual(apartarPorSemana("abc", "2027-01-30", TODAY), { weeksLeft: null, weekly: null });

assert.equal(diasEntre("2026-02-30","2026-03-04"),null,"no inventar fecha civil");
const exacto = apartarPorSemanaCentavos(100, "2027-01-15", "2026-12-25");
assert.deepEqual(exacto,{weeksLeft:3,targetCents:10000,baseCents:3333,extraWeeks:1,recommendedCents:3334,surplusCents:2});
assert.equal(exacto.baseCents*exacto.weeksLeft+exacto.extraWeeks,exacto.targetCents);
assert.deepEqual(apartarPorSemanaCentavos(.01,"2027-01-15","2026-12-25"),
  {weeksLeft:3,targetCents:1,baseCents:0,extraWeeks:1,recommendedCents:1,surplusCents:2});
assert.equal(apartarPorSemanaCentavos(1.005,"2027-01-15","2026-12-25"),null,"monto imposible no redondear a ciegas");
assert.equal(apartarPorSemanaCentavos(1.11e-16,"2027-01-15","2026-12-25"),null,"residuo binario no crea meta");
assert.equal(apartarPorSemanaCentavos(100,"2027-02-30","2026-12-25"),null);
for(let cents=1;cents<=400;cents++)for(let w=1;w<=13;w++){
  const date=new Date(Date.UTC(2026,11,18+7*w)).toISOString().slice(0,10);
  const p=apartarPorSemanaCentavos(cents/100,date,TODAY);
  assert.equal(p.baseCents*p.weeksLeft+p.extraWeeks,cents);
  assert.ok(p.recommendedCents*w>=cents);
  assert.ok(p.recommendedCents*w-cents<w);
}
const conFechas = resumenMetas({
  investments: { goals: [
    { id: 1, name: "Moto", targetAmount: 2000, scopeValue: 600, targetDate: "2027-01-29" },
    { id: 2, name: "Viaje RD", targetAmount: 1500, scopeValue: 1500, targetDate: "2027-01-01" },
    { id: 3, name: "Curso", targetAmount: 900, scopeValue: 100 },
    { id: 4, name: "Tarde", targetAmount: 500, scopeValue: 100, targetDate: "2026-11-01" },
  ] },
}, TODAY);
const porId = Object.fromEntries(conFechas.metas.rows.map((g) => [g.id, g]));
assert.equal(porId[1].weeksLeft, 6, "del 18 dic al 29 ene son 42 días: 6 semanas");
assert.ok(Math.abs(porId[1].weekly - 1400 / 6) < 1e-9, "faltan 1,400 en 6 semanas");
assert.equal(porId[1].weeklyRecommended,233.34);
assert.equal(porId[1].weeklyPlan.baseCents*6+porId[1].weeklyPlan.extraWeeks,140000);
assert.equal(conFechas.metas.weeklyRecommendedTotal,233.34);
assert.equal(porId[2].weekly, null, "una meta cumplida no pide apartar nada");
assert.equal(porId[3].weekly, null, "sin fecha no hay monto por semana");
assert.equal(porId[4].weekly, null, "con la fecha pasada tampoco");
assert.equal(porId[4].late, true);
assert.ok(Math.abs(conFechas.metas.weeklyTotal - 1400 / 6) < 1e-9, "el total por semana solo suma las metas con fecha por delante");
assert.equal(conFechas.metas.sinFecha, 1, "cuenta las metas abiertas sin fecha para pedirla");
sinNumerosRotos(conFechas);

// Each target is evaluated against its selected holding(s), not a dedicated
// funded envelope. Two targets can refer to the exact same $40, so their
// $60 deficits aren't automatically $120 of new deposits.
{
  const fixture=seedToModel(initialData(new Date(2026,11,18)));
  fixture.investmentAccounts=[{id:1,name:"Cuenta QA",sortOrder:1},{id:2,name:"Otra QA",sortOrder:2}];
  fixture.investments=[{id:1,investmentAccountId:1,currentValue:40,name:"Activo QA",sortOrder:1},{id:2,investmentAccountId:2,currentValue:0,name:"Otra posición",sortOrder:2}];
  fixture.investmentGoals=[
    {id:1,name:"Meta cuenta QA",investmentAccountId:1,targetAmount:100,targetDate:"2027-01-01",sortOrder:1},
    {id:2,name:"Meta portafolio QA",investmentAccountId:null,targetAmount:100,targetDate:"2027-01-01",sortOrder:2}
  ];
  const s=compute(fixture,TODAY), r=resumenMetas(s,TODAY).metas;
  assert.equal(r.sharedOpenScope,true);
  assert.equal(r.sharedScope,true);
  assert.deepEqual(r.rows.map(g=>[g.remaining,g.weeklyRecommended]),[[60,30],[60,30]]);
  assert.match(vistaMetas(s).lines.join(" "),/comparten inversiones/i);
  assert.doesNotMatch(vistaMetas(s).lines.join(" "),/Faltan \$120|Aparta \$60/);
  fixture.investmentGoals[1].investmentAccountId=1;
  assert.equal(resumenMetas(compute(fixture,TODAY),TODAY).metas.sharedOpenScope,true,"two goals on one account overlap too");
  fixture.investmentGoals[1].investmentAccountId=2;
  const independent=compute(fixture,TODAY);
  assert.equal(resumenMetas(independent,TODAY).metas.sharedOpenScope,false);
  assert.deepEqual(vistaMetas(independent).lines,["Faltan $160","Aparta $80 por semana"]);
  // A completed goal requires no further contribution and no overlapping
  // pending obligation; only the still-open goal is used for funding.
  fixture.investmentGoals[1].investmentAccountId=null;
  fixture.investmentGoals[1].targetAmount=20;
  const achieved=compute(fixture,TODAY);
  assert.equal(resumenMetas(achieved,TODAY).metas.sharedScope,true);
  assert.equal(resumenMetas(achieved,TODAY).metas.sharedOpenScope,false);
  assert.deepEqual(vistaMetas(achieved).lines,["Faltan $60","Aparta $30 por semana"]);
  const centGoal={today:TODAY,investments:{goals:[{id:1,investmentAccountId:1,targetAmount:100,scopeValue:0,targetDate:"2027-01-08"}]}};
  assert.deepEqual(vistaMetas(centGoal).lines,["Faltan $100","Aparta $33.34 por semana"]);
}
ok("metas con alcance compartido no se suman como reservas independientes");

const realFase3 = resumenMetas(lleno, TODAY);
if (realFase3.fondo.weeks != null) {
  assert.equal(realFase3.fondo.days, Math.floor(realFase3.fondo.weeks * 7), "los días salen de las mismas semanas que Etapas");
}
for (const goal of realFase3.metas.rows) {
  if (goal.weekly != null) {
    assert.ok(goal.weekly > 0 && goal.weeksLeft >= 1);
    assert.ok(Math.abs(goal.weekly * goal.weeksLeft - goal.remaining) < 1e-6, `${goal.name}: semanas por monto da lo que falta`);
  }
}
ok("fase 3: monto por semana hasta la fecha, metas cumplidas o vencidas sin monto, días que cubre el fondo");

// --- 5c. Fase 3: Patrimonio en tarjetas -----------------------------------------

const tarjetas = resumenPatrimonio(lleno);
assert.deepEqual(tarjetas.map((c) => c.id), ["neto", "efectivo", "capital", "deudas", "fondeo"]);
const porTarjeta = Object.fromEntries(tarjetas.map((c) => [c.id, c]));
assert.equal(porTarjeta.neto.value, lleno.balance.netWorth, "el neto es el mismo número que Balance");
assert.equal(porTarjeta.efectivo.value, lleno.balance.liquid);
assert.equal(porTarjeta.efectivo.label, "Saldo sin tarjetas");
const incompletoModel = seedToModel(initialData());
incompletoModel.accounts = [{id:1,name:"Cuenta sin saldo inicial",kind:"banco",openingBalance:null,sortOrder:1}];
const incompletoEstado = compute(incompletoModel, TODAY);
const incompletoCuenta = resumenPatrimonio(incompletoEstado).find(c=>c.id==="efectivo");
assert.equal(incompletoCuenta.warn, true);
assert.match(incompletoCuenta.note,/Provisional/);

assert.equal(porTarjeta.capital.value, lleno.balance.investments + lleno.balance.savings);
assert.equal(porTarjeta.deudas.value, Math.max(0, lleno.balance.debts));
assert.equal(porTarjeta.fondeo.value, lleno.balance.propNet);
assert.ok(
  Math.abs(porTarjeta.efectivo.value + porTarjeta.capital.value - porTarjeta.deudas.value - porTarjeta.neto.value) < 1e-6,
  "efectivo + inversiones y ahorro - deudas = neto; el fondeo queda fuera, como en Balance",
);
sinNumerosRotos(tarjetas);
for (const roto of [undefined, null, {}, { balance: null }, { balance: "x" }, { balance: { liquid: "abc", netWorth: NaN, debts: -20, propNet: Infinity } }]) {
  let cards;
  assert.doesNotThrow(() => { cards = resumenPatrimonio(roto); });
  assert.equal(cards.length, 5);
  sinNumerosRotos(cards);
}
assert.equal(resumenPatrimonio({ balance: { debts: -20 } })[3].value, 0, "un saldo de deuda negativo no se pinta como deuda negativa");
assert.equal(resumenPatrimonio({ balance: { netWorth: -50 } })[0].warn, true, "neto negativo se marca");
for (const [name, path] of Object.entries(PATRIMONIO_LINKS)) {
  assert.ok(simpleRoute(path)?.tab, `la tarjeta «${name}» (${path}) no abre ninguna pestaña`);
}
assert.ok(Object.isFrozen(PATRIMONIO_LINKS));
for (const card of tarjetas) {
  if (card.link) assert.ok(Object.values(PATRIMONIO_LINKS).includes(card.link));
}
assert.equal(simpleRoute("/patrimonio").legacy, "/cuentas", "las tarjetas van encima de Cuentas");

// Las vistas pintan lo nuevo y Cuentas sigue entera debajo (nada se quita).
const app = readFileSync(new URL("../src/simple/SimpleApp.jsx", import.meta.url), "utf8");
assert.match(app, /current\?\.tab\?\.id === "cuentas" && current\.legacy === "\/cuentas"/);
assert.match(app, /<PatrimonioEncabezado state=\{state\} \/>[\s\S]{0,400}\{legacy\}/, "la página de Cuentas se sigue pintando completa debajo");
const vista = readFileSync(new URL("../src/simple/ResumenMetas.jsx", import.meta.url), "utf8");
assert.match(vista, /goal\.weekly/);
assert.match(vista, /fondo\.days/);
assert.match(vista, /metas\.weeklyRecommendedTotal/);
assert.doesNotMatch(vista, /metas\.weeklyTotal|goal\.weekly(?:[^A-Za-z]|$)/, "no ofrecer el promedio teórico como aporte si falta el plan al centavo");
ok("fase 3: patrimonio en cinco tarjetas con los números de Balance, enlaces que existen y Cuentas intacta debajo");

// --- 6. Enlaces ---------------------------------------------------------------

for (const [name, path] of Object.entries(RESUMEN_LINKS)) {
  const hit = simpleRoute(path);
  assert.ok(hit?.tab, `el enlace «${name}» (${path}) no abre ninguna pestaña`);
}
assert.ok(Object.isFrozen(RESUMEN_LINKS), "los enlaces no se pueden cambiar en caliente");
assert.equal(simpleRoute(RESUMEN_LINKS.capital).legacy, "/equity", "Capital tiene que ser donde se editan las metas");
assert.equal(simpleRoute(RESUMEN_LINKS.etapas).legacy, "/etapas");
ok("cada enlace del resumen abre una pestaña que existe, y Capital es donde se editan las metas");

const metasCss = readFileSync(new URL("../src/simple/metas.css", import.meta.url), "utf8");
assert.match(metasCss, /\.s-resumen-metas \.s-link,[\s\S]*?min-height:\s*44px/, "los enlaces del resumen de metas deben poder tocarse (44px)");
assert.match(metasCss, /\.s-apartar \.s-chip \{[^}]*min-height:\s*44px/, "los atajos de Apartar deben poder tocarse (44px)");
assert.match(metasCss, /\.s-ideas \.s-small,[\s\S]*?min-height:\s*44px/, "Editar en Ideas debe poder tocarse (44px)");
assert.match(metasCss, /\.s-ideas \.s-icon \{[^}]*width:\s*44px/, "quitar una idea debe poder tocarse (44px)");
assert.doesNotMatch(metasCss, /\.s-proximos/, "esta hoja no debe tocar la pestaña Próximos");
ok("toques de Resumen, Apartar e Ideas a 44px, sin pisar Próximos");

// --- L2-18: el día es el del panel (state.today), no el reloj del aparato ----------
{
  const { createElement } = await import("react");
  const { renderToString } = await import("react-dom/server");
  const { createServer } = await import("vite");
  const vite = await createServer({ logLevel: "silent", optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const Vista = (await vite.ssrLoadModule("/src/simple/ResumenMetas.jsx")).default;
    // Para el panel es 2020: el reloj real de quien corre la prueba ya pasó la fecha.
    const state = {
      today: "2020-01-01",
      investments: { rows: [], goals: { rows: [{ id: 7, name: "Meta QA", targetAmount: 100, scopeValue: 40, remaining: 60, targetDate: "2020-01-15" }] } },
    };
    const html = renderToString(createElement(Vista, { state, save: null })).replace(/<!-- -->/g, "");
    const { metas } = resumenMetas(state, state.today);
    assert.equal(metas.rows[0].weekly, 30, "la misma cuenta que hacen Hoy y Señales");
    assert.match(html, /Aparta \$30 por semana durante 2 semanas/, "el Resumen usa el día del panel");
    assert.doesNotMatch(html, /Ya pasó la fecha/, "el Resumen no mira el reloj del aparato");
    assert.match(html, /href="#\/patrimonio\/capital#goal-7"/, "la meta enlaza a Capital en esa meta");
    ok("el Resumen usa el día del panel y cada meta enlaza a la suya en Capital");
  } finally {
    await vite.close();
  }
}

// --- El «aparta por semana» que se enseña es el plan exacto en centavos --------
{
  const { createElement } = await import("react");
  const { renderToString } = await import("react-dom/server");
  const { createServer } = await import("vite");
  const vite = await createServer({ logLevel: "silent", optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const Vista = (await vite.ssrLoadModule("/src/simple/ResumenMetas.jsx")).default;
    // Faltan $1,400 en 6 semanas: el promedio teórico es $233.33 (×6 = $1,399.98,
    // queda corto) y el plan en centavos recomienda $233.34. Se enseña el exacto.
    const state = {
      today: "2020-01-01",
      investments: { rows: [], goals: { rows: [{ id: 9, name: "Meta centavos", targetAmount: 1500, scopeValue: 100, remaining: 1400, targetDate: "2020-02-11" }] } },
    };
    const { metas } = resumenMetas(state, state.today);
    assert.equal(metas.rows[0].weeklyRecommended, 233.34);
    const html = renderToString(createElement(Vista, { state, save: null })).replace(/<!-- -->/g, "");
    assert.match(html, /Aparta \$233\.34 por semana/, "el Resumen enseña el plan exacto en centavos");
    assert.doesNotMatch(html, /\$233\.33/, "el promedio que queda corto no se enseña");
    ok("el Resumen enseña el apartar semanal exacto en centavos, no el promedio corto");
  } finally {
    await vite.close();
  }
}

console.log("PASS resumen de metas: lee bien, nunca se rompe y no escribe nada");

// Resumen and Etapas share the same incomplete-week evidence, even if the
// current stage is still Emergencia. No coverage or target is inferred.
const evidenceWithBadAmount = {today:"2026-12-16", kpis:{emergencyFund:100.01}, ledger:[{transactions:[
  ...["2026-11-13","2026-11-20","2026-11-27","2026-12-04"].map(date=>({date,section:"ingreso",amount:200.03})),
  ...["2026-11-19","2026-11-26","2026-12-03","2026-12-10"].map(date=>({date,section:"variable",amount:100.01})),
  {date:"2026-11-30",section:"variable",amount:-100.01}
]}]};
const observedBad=resumenMetas(evidenceWithBadAmount,"2026-12-16");
assert.equal(observedBad.fondo.reserve,100.01);
assert.equal(observedBad.fondo.unverified,1);
assert.equal(observedBad.fondo.weeklySpend,null);
assert.equal(observedBad.fondo.target,null);
assert.equal(observedBad.fondo.days,null);
assert.equal(observedBad.fondo.firstStep,null);
const fixedAmount=structuredClone(evidenceWithBadAmount);
fixedAmount.ledger[0].transactions.at(-1).amount=0.01;
const observedFixed=resumenMetas(fixedAmount,"2026-12-16");
assert.equal(observedFixed.fondo.unverified,0);
assert.equal(observedFixed.fondo.weeklySpend,100.0125);
// AUD-024: la meta va en centavos enteros, redondeada hacia arriba (13 × $100.0125 = $1,300.1625 → $1,300.17).
assert.equal(observedFixed.fondo.target,Math.ceil(FONDO_SEMANAS.completa*10001.25)/100);
console.log("PASS resumen metas: provisional weekly amounts cannot claim reserve coverage");

// The raw setting is the source: a legacy string may have been coerced by
// compute() into a number, but neither layout can treat it as confirmed.
for (const raw of ["100.01", true, -1, 1.005]) {
  const bad = resumenMetas({settings:{emergencyFund:raw},kpis:{emergencyFund:Number(raw)}},TODAY).fondo;
  assert.equal(bad.reserve,null);
  assert.equal(bad.reserveInvalid,true);
  assert.equal(bad.weeks,null);
  assert.equal(bad.progress,null);
}
assert.equal(resumenMetas({settings:{emergencyFund:0},kpis:{emergencyFund:0}},TODAY).fondo.reserve,0);
console.log("PASS resumen metas: raw invalid emergency fund is distinct from confirmed zero");

// The finance engine rounds legacy values for its aggregate. Metas must not
// certify completion (or a week's contribution) from an invalid fractional cent.
{
  const fixture=seedToModel(initialData(new Date(2026,11,18,12)));
  fixture.investmentAccounts=[{id:1,name:"Incierta QA",sortOrder:1},{id:2,name:"Confirmada QA",sortOrder:2}];
  fixture.investments=[
    {id:1,investmentAccountId:1,currentValue:99.995,name:"Legado QA",sortOrder:1},
    {id:2,investmentAccountId:2,currentValue:99.99,name:"Exacta QA",sortOrder:2}
  ];
  fixture.investmentGoals=[
    {id:1,name:"Meta incierta QA",investmentAccountId:1,targetAmount:100,targetDate:"2027-01-01",sortOrder:1},
    {id:2,name:"Meta confirmada QA",investmentAccountId:2,targetAmount:100,targetDate:"2027-01-01",sortOrder:2},
  ];
  const before=structuredClone(fixture), st=compute(fixture,TODAY);
  assert.equal(st.investments.goals.rows[0].scopeValue,100,"motor antiguo redondea el valor legado");
  const r=resumenMetas(st,TODAY).metas, byId=Object.fromEntries(r.rows.map(row=>[row.id,row]));
  assert.equal(byId[1].done,false,"$99.995 no demuestra que se cumpla una meta de $100");
  assert.equal(byId[1].scopeIncomplete,true);
  assert.equal(byId[1].progress,null);
  assert.equal(byId[1].weeklyRecommended,null);
  assert.equal(byId[2].remaining,.01);
  assert.equal(byId[2].weeklyRecommended,.01);
  assert.equal(r.done,0);assert.equal(r.missingUnknown,1);
  const widget=vistaMetas(st);
  assert.equal(widget.value,"0 de 2");assert.equal(widget.level,"warn");
  assert.ok(!widget.grafica.items.some(item=>item.label==="Meta incierta QA"),"Hoy tampoco debe pintar 100% provisional");
  assert.deepEqual(fixture,before,"el diagnóstico solo lee");

  // A malformed target from an old backup is not a confirmed goal either.
  fixture.investmentGoals[1].targetAmount=99.995;
  const target=resumenMetas(compute(fixture,TODAY),TODAY).metas.rows.find(row=>row.id===2);
  assert.equal(target.targetInvalid,true);
  assert.equal(target.done,false);
  assert.equal(target.progress,null);
  assert.equal(target.weeklyRecommended,null);
}
ok("Metas: precisión de valuación y objetivo antes de certificar cumplimiento");

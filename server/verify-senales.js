/**
 * Conexiones de solo lectura entre pestañas (mapa de pestañas, 18 dic 2026).
 *
 * Lo que fija este archivo para src/simple/senales.js:
 *  - Con el estado real que calcula finance.js, cada pestaña recibe sus señales.
 *  - Deuda atrasada, vence esta semana, costo de evaluaciones, pagos de fondeo
 *    y liquidez de 14 días dan los números que deben con datos conocidos.
 *  - El costo de evaluaciones avisa cuando la cuota ya está en el libro y no
 *    cambia ningún total: la cuota se cuenta una sola vez.
 *  - Ninguna señal escribe: el estado sale idéntico.
 *  - Con estados vacíos o con basura, nada lanza, nada pinta NaN y cada enlace
 *    lleva a una pestaña que existe.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { simpleRoute } from "../src/simple/routes.js";
import { buildLiquidityTimeline } from "../src/liquidityTimeline.js";
import {
  NIVELES,
  SENAL_LINKS,
  costoEvaluaciones,
  cuotasEnLibro,
  deudaAtrasada,
  etapaActual,
  rachaFlujo,
  liquidez14,
  normaliza,
  pagosFondeo,
  rutaValida,
  seguro,
  senalesCheque,
  senalesHoy,
  senalesMetas,
  senalesPresupuesto,
  venceSemana,
} from "../src/simple/senales.js";

const TODAY = "2026-12-18";

function ok(msg) {
  console.log("ok ", msg);
}

/** Ningún número puede ser NaN ni infinito, y ningún texto puede decir NaN. */
function sinNumerosRotos(value, where = "señal") {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `${where} es ${value}`);
    return;
  }
  if (typeof value === "string") {
    assert.ok(!/NaN|Infinity|undefined|\[object/.test(value), `${where} dice «${value}»`);
    return;
  }
  if (Array.isArray(value)) value.forEach((item, i) => sinNumerosRotos(item, `${where}[${i}]`));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) sinNumerosRotos(v, `${where}.${k}`);
}

/** La forma que pintan las pestañas: textos, nivel conocido y enlaces que existen. */
function formaValida(list, where) {
  assert.ok(Array.isArray(list), `${where} no es lista`);
  const ids = new Set();
  for (const s of list) {
    assert.equal(typeof s.id, "string");
    assert.ok(!ids.has(s.id), `${where}: «${s.id}» repetida`);
    ids.add(s.id);
    assert.ok(s.label && typeof s.label === "string", `${where}.${s.id} sin nombre`);
    assert.ok(s.status && typeof s.status === "string", `${where}.${s.id} sin texto`);
    assert.equal(typeof s.value, "string");
    assert.ok(NIVELES.includes(s.level), `${where}.${s.id} nivel ${s.level}`);
    if (s.href != null) assert.ok(simpleRoute(s.href.slice(1).split(/[?#]/)[0]), `${where}.${s.id} → ${s.href} no existe`);
    for (const link of s.links) assert.ok(simpleRoute(link.href.slice(1).split(/[?#]/)[0]), `${where}.${s.id} → ${link.href}`);
    sinNumerosRotos(s, `${where}.${s.id}`);
  }
}

const TODAS = { senalesHoy, senalesMetas, senalesCheque, senalesPresupuesto };

// --- 1. Ayudantes ---------------------------------------------------------------

for (const [name, path] of Object.entries(SENAL_LINKS)) assert.ok(simpleRoute(path), `SENAL_LINKS.${name} → ${path}`);
assert.equal(rutaValida("#/plan/pasivos"), "#/plan/pasivos");
assert.equal(rutaValida("#/plan/pasivos?x=1"), "#/plan/pasivos?x=1");
assert.equal(rutaValida("#/no-existe"), null);
assert.equal(rutaValida("https://ejemplo.com"), null);
assert.equal(rutaValida(42), null);
assert.equal(seguro(() => { throw new Error("rota"); }, {}), null, "una señal que lanza se esconde");
assert.equal(seguro(() => "texto", {}), null);
assert.equal(normaliza(null), null);
assert.equal(normaliza({ id: "x", label: "", status: "algo" }), null, "sin nombre no se pinta");
const raro = normaliza({ id: "x", label: "X", status: "Y", level: "rojo", value: 5, href: "#/deudas", links: [{ label: "Mal", href: "#/nada" }, null] });
assert.equal(raro.level, "neutral", "un nivel desconocido no es éxito");
assert.equal(raro.value, "—", "un valor que no es texto no se pinta");
assert.equal(raro.href, "#/plan/pasivos", "los enlaces del panel completo pasan al marco");
assert.deepEqual(raro.links, [], "un enlace a una pestaña que no existe se quita");
ok("ayudantes: rutas, seguro() y normaliza() quitan lo que no sirve");

// --- 2. Estado real de la app ----------------------------------------------------

const model = seedToModel(initialData());
const month = model.months.find((m) => m.kind === "plan" && m.year === 2026 && m.month === 12) || model.months[0];
const real = compute(model, TODAY);
for (const [name, fn] of Object.entries(TODAS)) formaValida(fn(real), name);
assert.deepEqual(senalesHoy(real).map((s) => s.id), ["plan", "payday", "atraso", "semana", "etapa"]);
assert.deepEqual(senalesMetas(real).map((s) => s.id), ["avalanche", "buffer", "racha", "fondeo"]);
assert.equal(senalesHoy(real).find((s) => s.id === "plan").label, "Ritmo del presupuesto", "en el marco se llama como en el mapa");
assert.equal(senalesHoy(real).find((s) => s.id === "plan").href, "#/plan/presupuesto", "y lleva a la pestaña nueva");
assert.equal(rachaFlujo(real).level,"neutral","sin historial no es éxito");
assert.equal(pagosFondeo(real).level,"neutral","sin pagos registrados no es éxito");
assert.equal(deudaAtrasada(real).level,"caution","sin inventario no se certifica estar al día");
assert.equal(etapaActual(real).level,"neutral","etapa orientativa no es éxito");
assert.equal(deudaAtrasada({...real,debts:{rows:[{currentBalance:0,overdue:false}]}}).level,"ok","saldo cero explícito es distinto al desconocido");
const payoutUnknown = pagosFondeo({...real,propFirms:{rows:[{status:"pagada",payoutAmount:null}]}});
assert.equal(payoutUnknown.level,"caution");
assert.equal(payoutUnknown.value,"—");
ok("estado inicial real: Hoy, Resumen de metas, Cheque y Presupuesto reciben señales sin confundir ausencia de datos con éxito");

// Racha de flujo in both linked surfaces must use the actual annual engine:
// do not count open months, compress gaps, or include plans with bad dates.
const rachaModel=seedToModel(initialData(new Date(2026,11,1)));
const rachaMonths=rachaModel.months.filter(m=>m.kind==="plan");
const rachaTxn=(i,amount,date, id=i+1)=>({id,monthId:rachaMonths[i].id,week:1,section:"ingreso",name:"Sueldo QA",amount,date,sortOrder:id});
const rachaDay="2027-03-05";
const observedRacha=rows=>compute({...rachaModel,txns:rows},rachaDay);
const december=rachaTxn(0,1000,"2026-12-05"),january=rachaTxn(1,1000,"2027-01-05"),february=rachaTxn(2,1000,"2027-02-05"),march=rachaTxn(3,1000,"2027-03-04"),future=rachaTxn(4,9000,"2027-04-05");
const cleanRacha=observedRacha([december,january,february,march,future]);
assert.equal(cleanRacha.annual.observedStreak,3);
assert.deepEqual([rachaFlujo(cleanRacha).value,rachaFlujo(cleanRacha).level],["3 meses","ok"],"mes abierto y plan futuro no cuentan");
const gapRacha=observedRacha([december,january,march,future]);
assert.equal(gapRacha.annual.observedStreak,0);
assert.deepEqual([rachaFlujo(gapRacha).value,rachaFlujo(gapRacha).level],["—","neutral"],"un mes faltante corta la racha");
const uncertainRacha=observedRacha([december,january,february,march,future,rachaTxn(1,10000,"2027-04-12",99)]);
assert.equal(uncertainRacha.annual.average.provisional,true);
assert.deepEqual([rachaFlujo(uncertainRacha).value,rachaFlujo(uncertainRacha).level],["—","caution"],"no se certifica historial provisional");
const currentRacha=observedRacha([march,future]);
assert.equal(currentRacha.annual.observedStreak,0);
assert.deepEqual([rachaFlujo(currentRacha).value,rachaFlujo(currentRacha).level],["—","neutral"]);
assert.equal(rachaFlujo({annual:{rows:[{hasData:true,flow:9000}]}}).level,"neutral","un estado legado sin evidencia no es éxito");
const beforeRacha=JSON.stringify(uncertainRacha);
assert.equal(senalesMetas(uncertainRacha).find(s=>s.id==="racha").level,"caution");
assert.equal(JSON.stringify(uncertainRacha),beforeRacha);
ok("racha de flujo: usa meses cerrados observados, huecos, fechas inciertas y estados legados sin certificarlos");


// --- 3. Deuda atrasada y vence esta semana, con números conocidos -----------------

const conDeudas = {
  ...real,
  debts: {
    ...real.debts,
    rows: [
      { name: "Tarjeta A", overdue: true, monthsOverdue: 2, overdueAmount: 70, daysOverdue: 40 },
      { name: "Préstamo", overdue: true, monthsOverdue: 0, overdueAmount: null, daysOverdue: 5 },
      { name: "Al día", overdue: false, overdueAmount: 999 },
    ],
  },
  upcoming: {
    ...real.upcoming,
    rows: [
      { name: "Luz", days: 0, remaining: 45.5, status: "Pendiente" },
      { name: "Atrasado", days: -3, remaining: 30, status: "Pendiente" },
      { name: "Teléfono", days: 6, remaining: 60, status: "Pendiente" },
      { name: "Ya pagado", days: 2, remaining: 0, status: "Pagado ✓" },
      { name: "Sin monto", days: 4, remaining: null, status: "Pendiente" },
      { name: "Lejos", days: 8, remaining: 500, status: "Pendiente" },
    ],
  },
};
// El fixture sustituye tanto la lista como el horizonte canónico calculado.
conDeudas.upcoming.horizonRows = conDeudas.upcoming.rows;
const atraso = deudaAtrasada(conDeudas);
assert.equal(atraso.count, 2, "solo las deudas marcadas como atrasadas");
assert.equal(atraso.total, 70, "una deuda sin monto atrasado no suma 0 ni NaN");
assert.equal(atraso.level, "warn");
assert.deepEqual(atraso.items.map((i) => i.value), ["$70 · 2 meses", "5 días"]);
const semana = venceSemana(conDeudas);
assert.equal(semana.count, 3, "de hoy a 7 días, sin pagar: Luz, Sin monto y Teléfono");
assert.equal(semana.total, 105.5, "lo atrasado va en Deuda atrasada, no aquí; lo pagado y lo de 8 días no cuenta");
assert.deepEqual(semana.items.map((i) => i.label), ["Luz", "Sin monto", "Teléfono"]);
assert.equal(semana.level, "caution", "algo vence hoy o mañana");
assert.match(semana.status, /1 sin monto/);
formaValida(senalesHoy(conDeudas), "senalesHoy(conDeudas)");
assert.equal(senalesHoy(conDeudas).find((s) => s.id === "atraso").level, "warn");
ok("deuda atrasada $70 en 2 deudas; esta semana $105.50 en 3 pagos");

// --- 4. Costo de evaluaciones y pagos de fondeo, sin doble conteo -----------------

model.propEvals = [
  { id: 1, firmName: "Lucid", cost: 120, purchaseDate: "2026-12-10", status: "activa", sortOrder: 1 },
  { id: 2, firmName: "Alpha Futures", cost: 80, purchaseDate: "2026-12-15", status: "quemada", sortOrder: 2 },
  { id: 3, firmName: "Lucid", cost: 150, purchaseDate: "2026-11-02", status: "pagada", payoutAmount: 500, payoutDate: "2026-12-01", sortOrder: 3 },
];
const antesDeLaCuota = compute(model, TODAY);
const mesAntes = antesDeLaCuota.ledger.find((row) => row.month.id === month.id).variable;
model.txns.push({
  id: 9201, monthId: month.id, week: 2, section: "variable", name: "Lucid eval", date: "2026-12-11", time: null,
  amount: 120, notes: null, paid: null, method: null, sortOrder: 1, accountId: null, transferGroupId: null, transferLeg: null,
});
// Mismo monto pero sin nada que diga fondeo: no se confunde con la cuota.
model.txns.push({
  id: 9202, monthId: month.id, week: 3, section: "variable", name: "Super", date: "2026-12-15", time: null,
  amount: 80, notes: null, paid: null, method: null, sortOrder: 2, accountId: null, transferGroupId: null, transferLeg: null,
});
const conFondeo = compute(model, TODAY);
const mesDespues = conFondeo.ledger.find((row) => row.month.id === month.id).variable;
assert.equal(mesDespues - mesAntes, 200, "el libro cuenta la cuota y el super una vez cada uno");

assert.equal(cuotasEnLibro(conFondeo, conFondeo.propFirms.rows[0]).length, 1, "la cuota de Lucid está en el libro");
assert.equal(cuotasEnLibro(conFondeo, conFondeo.propFirms.rows[1]).length, 0, "un gasto de $80 que no dice fondeo no es la cuota");
const costo = costoEvaluaciones(conFondeo);
assert.equal(costo.count, 2, "solo las compradas en diciembre");
assert.equal(costo.total, 200);
assert.equal(costo.enLibro, 1);
assert.match(costo.status, /1 ya en el libro, no las sumes otra vez/);

const congelado = JSON.stringify(conFondeo);
for (const fn of Object.values(TODAS)) fn(conFondeo);
assert.equal(JSON.stringify(conFondeo), congelado, "ninguna señal escribe en el estado");
assert.equal(compute(model, TODAY).ledger.find((row) => row.month.id === month.id).variable, mesDespues, "y ningún total cambia por leerlas");
assert.equal(compute(model, TODAY).budgetSpent, conFondeo.budgetSpent);

const fondeo = pagosFondeo(conFondeo);
assert.equal(fondeo.total, 500, "solo cuentan las evaluaciones «pagada»");
assert.equal(fondeo.total, conFondeo.propFirms.payouts, "mismo número que Fondeo");
const incompleteModel = structuredClone(model);
incompleteModel.propEvals.push({id:99999,firmName:"Sin importe",status:"pagada",purchaseDate:"2026-12-15",cost:null,payoutAmount:null});
const incompleteState=compute(incompleteModel,TODAY);
assert.equal(incompleteState.propFirms.provisional,true);
assert.equal(incompleteState.propFirms.missingPayouts,1);
assert.equal(incompleteState.propFirms.missingCosts,1);
assert.equal(incompleteState.propFirms.payouts,fondeo.total);
assert.equal(pagosFondeo(incompleteState).level,"caution");
assert.match(pagosFondeo(incompleteState).status,/por confirmar/);
assert.equal(costoEvaluaciones(incompleteState).level,"caution");
assert.match(costoEvaluaciones(incompleteState).status,/costos por confirmar/);
const datedModel=structuredClone(model);
datedModel.propEvals.push({id:99998,firmName:"Future QA",status:"pagada",purchaseDate:"2026-12-31",cost:100.01,payoutDate:"2026-12-31",payoutAmount:5000.02});
const datedState=compute(datedModel,TODAY);
assert.equal(datedState.propFirms.spent,conFondeo.propFirms.spent);
assert.equal(datedState.propFirms.payouts,conFondeo.propFirms.payouts);
assert.equal(datedState.balance.propNet,conFondeo.balance.propNet);
assert.equal(datedState.propFirms.costDates,1);
assert.equal(datedState.propFirms.payoutDates,1);
assert.equal(pagosFondeo(datedState).total,fondeo.total);assert.match(pagosFondeo(datedState).status,/fechas por confirmar/);
assert.equal(costoEvaluaciones(datedState).total,costo.total);assert.match(costoEvaluaciones(datedState).status,/fechas por confirmar/);

assert.deepEqual(normaliza(fondeo).links.map((l) => l.label), ["Balance", "Capital", "Anual"]);
formaValida(senalesPresupuesto(conFondeo), "senalesPresupuesto(conFondeo)");
assert.deepEqual(senalesPresupuesto(conFondeo).map((s) => s.id), ["evaluaciones"], "Presupuesto lo enseña cuando compraste evaluaciones");
assert.deepEqual(senalesPresupuesto(real), [], "y no ocupa lugar cuando no compraste ninguna");
formaValida(senalesMetas(conFondeo), "senalesMetas(conFondeo)");
ok("evaluaciones $200 este mes, 1 ya en el libro y contada una sola vez; pagos de fondeo $500");

// --- 5. Liquidez de 14 días ---------------------------------------------------------

const cuentas = {
  ...real,
  today: TODAY,
  accounts: { rows: [{ id: 1, name: "Checking", kind: "banco", balance: 100 }] },
  ledger: [{ month: { id: 1 }, transactions: [] }],
  transfers: [],
  // Un gasto planeado de $160 el 20 con $100 en la cuenta: ese día quedas en -$60.
  plans: { pending: [{ id: 1, name: "Renta", dueDate: "2026-12-20", section: "fijo", accountId: 1, amount: 160 }] },
  upcoming: { rows: [] },
};
const linea = buildLiquidityTimeline(cuentas, 14);
const liq = liquidez14(cuentas);
assert.equal(liq.minimum, linea.minimum, "mismo número que el Mapa financiero");
assert.equal(liq.minimum, -60);
assert.equal(liq.level, "warn");
assert.match(liq.status, /negativo el 20 dic/);
assert.equal(liquidez14({ ...cuentas, accounts: { rows: [] } }), null, "sin cuentas no dice «$0»");
formaValida(senalesCheque(cuentas), "senalesCheque(cuentas)");
assert.deepEqual(senalesCheque(cuentas).map((s) => s.id), ["payday", "liquidez"]);
ok(`liquidez de 14 días: lo más bajo ${linea.minimum}, el mismo número que el Mapa financiero`);
const cleanLiquidity = {
  today: TODAY, accounts: { rows: [{ id: 1, name: "Checking", kind: "banco", balance: 100, openingBalance:100 }], withoutAccount: 0 },
  ledger: [], transfers: [], plans: { pending: [] },
  upcoming: { count7: 0, sum7: 0, rows: [], windowDays:30 },
  debts:{rows:[]},budget:{fijo:{lines:[]}}
};
assert.equal(liquidez14(cleanLiquidity).level,"ok");
assert.equal(liquidez14(cleanLiquidity).minimum,100);
assert.equal(venceSemana({...cleanLiquidity,upcoming:{count7:1,sum7:0,rows:[{days:3,remaining:null}]}}).level,"caution");
assert.equal(venceSemana({...cleanLiquidity,upcoming:{count7:1,sum7:0,rows:[{days:3,remaining:null}]}}).value,"—");
const unknownLiquidity=liquidez14({...cleanLiquidity,accounts:{rows:[...cleanLiquidity.accounts.rows,{id:2,name:"Investment",kind:"inversion",balance:0,openingBalance:null}]}});
assert.equal(unknownLiquidity.level,"caution");
assert.equal(unknownLiquidity.minimum,null);
assert.equal(unknownLiquidity.value,"—");
assert.match(unknownLiquidity.status,/Saldo inicial sin confirmar/);
assert.equal(liquidez14({...cleanLiquidity,accounts:{rows:[{...cleanLiquidity.accounts.rows[0],balanceToday:null}]}}).minimum,null);
const partialRisk=liquidez14({...cleanLiquidity,accounts:{rows:[{id:1,name:"Checking",kind:"banco",balance:-0.01,openingBalance:-0.01},{id:2,name:"Unknown",kind:"banco",balance:0,openingBalance:null}]}});
assert.equal(partialRisk.minimum,null);
assert.equal(partialRisk.level,"warn","riesgo confirmado no se oculta por un saldo total desconocido");
assert.match(partialRisk.status,/Cuenta en riesgo: Checking/);
const upcomingExcluded = {...cleanLiquidity,upcoming:{count7:1,sum7:10,rows:[{date:"2026-12-20",days:2,remaining:10,status:"Pendiente"}]}};
assert.equal(liquidez14(upcomingExcluded).level,"caution","vencimientos excluidos por Mapa no deben tranquilizar");
assert.equal(liquidez14(upcomingExcluded).minimum,100,"cálculo no cambia");
const narrowWindow={...cleanLiquidity,upcoming:{count7:1,sum7:10,windowDays:3,rows:[],horizonRows:[{date:"2026-12-20",days:5,remaining:10,status:"Pendiente"}]}};
assert.equal(venceSemana(narrowWindow).count,1);
assert.equal(liquidez14(narrowWindow).level,"caution","exclusiones no dependen del filtro de Próximos");
const missingAccount = {...cleanLiquidity,plans:{pending:[{id:2,name:"Gasto",dueDate:"2026-12-20",section:"fijo",accountId:null,amount:15}]}};
assert.equal(liquidez14(missingAccount).level,"caution");
assert.match(liquidez14(missingAccount).status,/Proyección parcial/);
assert.equal(liquidez14(cleanLiquidity,{floor:101}).level,"caution");
assert.match(liquidez14(cleanLiquidity,{floor:101}).status,/mínimo protegido/);
const draftQuality=senalesCheque(cleanLiquidity,{incomplete:true});
assert.equal(draftQuality.find(signal=>signal.id==="liquidez").level,"caution");
assert.deepEqual(draftQuality.find(signal=>signal.id==="payday"),senalesHoy(cleanLiquidity).find(signal=>signal.id==="payday"),"fixed 7-day registered payments ignore private draft inputs");
assert.equal(senalesCheque(missingAccount).find(signal=>signal.id==="payday").level,"caution","dated pending plan prevents false certainty in shared indicator");
assert.equal(liquidez14(cuentas,{incomplete:true}).level,"warn","el aviso real prevalece");
ok("liquidez: proyección parcial, saldo protegido, escenarios en vivo y descuadre mantienen semántica sin cambiar cálculo");


// --- 6. Estados vacíos o con basura ---------------------------------------------------

const basura = [
  undefined,
  null,
  {},
  { today: TODAY },
  { today: "ayer", debts: "x", upcoming: 5, propFirms: { rows: [null, 3, "a"] } },
  { today: TODAY, debts: { rows: [{ overdue: true, overdueAmount: "abc", monthsOverdue: NaN }] } },
  { today: TODAY, upcoming: { rows: [{ days: "dos", remaining: Infinity }, { days: 1, remaining: "x", name: 7 }] } },
  { today: TODAY, propFirms: { rows: [{ cost: "mucho", purchaseDate: "2026-12-01", status: "pagada", payoutAmount: NaN }] }, ledger: "nada" },
  { today: TODAY, propFirms: { rows: [{ cost: 10, purchaseDate: "2026-12-01" }] }, ledger: [{ transactions: [null, { amount: 10, date: "2026-12-01", name: "eval" }] }] },
  { today: TODAY, accounts: { rows: [{ id: 1, kind: "banco", balance: "x" }] } },
  { ...real, kpis: null, annual: null, budget: null },
  { ...real, debts: null, upcoming: null, propFirms: null, accounts: null, ledger: null },
];
for (const [i, state] of basura.entries()) {
  for (const [name, fn] of Object.entries(TODAS)) {
    let out;
    assert.doesNotThrow(() => { out = fn(state); }, `${name} con basura #${i}`);
    formaValida(out, `${name}(basura #${i})`);
  }
}
ok(`${basura.length} estados vacíos o con basura: nada lanza, nada dice NaN y cada enlace existe`);

// --- 7. Regla 6: el aviso de doble conteo está en todas las entradas -----------------

const fuente = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
for (const path of ["simple/GastoRapido.jsx", "simple/Organizar.jsx", "QuickAddFab.jsx"]) {
  assert.match(fuente(path), /confirmLedgerName\(/, `${path} (Anotar, +, Varios gastos) debe avisar del doble conteo antes de guardar`);
}
ok("Anotar, el botón + y Varios gastos avisan del doble conteo antes de guardar");

// --- 8. Las pestañas pintan las señales y ninguna llama a la API -------------------

for (const [path, fn] of [["simple/ResumenMetas.jsx", "senalesMetas"], ["simple/Organizar.jsx", "senalesPresupuesto"]]) {
  assert.match(fuente(path), new RegExp(`<Senales[^>]*signals=\\{${fn}\\(state\\)\\}`), `${path} pinta ${fn}`);
}
assert.match(fuente("simple/Cheque.jsx"), /<Senales[^>]*signals=\{senalesCheque\(state, \{ incomplete: incomplete \|\| Boolean\(plan.error\), floor: input.floor \}\)\}/,"Cheque transmite calidad y mínimo actuales");
// Hoy pinta senalesHoy sin el eco del héroe (senalesSinEco, ver hoyResumen.js).
assert.match(fuente("simple/Hoy.jsx"), /senalesSinEco\(senalesHoy\(state\), heroVisible\)/, "Hoy pinta senalesHoy sin eco");
assert.match(fuente("simple/Hoy.jsx"), /<Senales[^>]*signals=\{senales\}/, "Hoy pinta sus señales");
assert.doesNotMatch(fuente("simple/senales.js"), /\bapi\.|fetch\(|localStorage|\bsave\(/, "senales.js solo lee");
assert.doesNotMatch(fuente("simple/Senales.jsx"), /\bapi\.|fetch\(|localStorage|\bsave\(/, "Senales.jsx solo lee");
ok("Hoy, Resumen de metas, Cheque y Presupuesto pintan sus señales; ninguna escribe");

// --- 9. El Simulador parte de tus números y nunca escribe de vuelta ----------------

const simulador = readFileSync(new URL("../src/pages/Simulador.jsx", import.meta.url), "utf8");
const llamadas = [...simulador.matchAll(/\bapi\.(\w+)\(/g)].map((m) => m[1]);
assert.ok(llamadas.length > 0, "el Simulador guarda su escenario");
assert.deepEqual([...new Set(llamadas)], ["patchSettings"], "el Simulador solo guarda su estrategia y pago extra, nunca Pasivos ni el presupuesto");
ok("el Simulador (en Deudas y en Herramientas) solo guarda su propio escenario");

console.log("\nverify-senales: todo bien");

/**
 * Escenarios del Simulador (src/simuladorEscenarios.js). Hogares inventados.
 *
 *  - Sin cambios es tu plan: la deuda del Simulador y la proyección de Cheque.
 *  - Cada cambio mueve el efectivo justo lo que dice, el día que dice.
 *  - Las salidas que propone aguantan de verdad, y son las más cercanas.
 *  - El día que falta se explica al centavo.
 *  - Sin datos no se inventa un día; basura guardada no rompe; probar no escribe.
 */
import assert from "node:assert/strict";
import { compute, simulate } from "./finance.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import {
  ESCENARIOS_KEY, MAX_CAMBIOS, MAX_ESCENARIOS, TIPOS, cambioNuevo, evaluar, guardarEscenarios, leerEscenarios, limitesFecha, limpiarEscenario, masDias, montoDe, problemaDe, salidasDelExtra, salidasPosibles, trazaFalta,
} from "../src/simuladorEscenarios.js";

const MIE = new Date(2026, 11, 2); // cobra el viernes 4
const c = (n) => Math.round(n * 100);
function hogar(extra = {}) {
  return {
    household: { id: 1, name: "Demo" },
    settings: { monthChoice: "AUTO", extraPayment: 50, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [{ id: 1, kind: "banco", openingBalance: 1200, name: "Banco", sortOrder: 1 }],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 700, dueDay: 20, sortOrder: 1 }],
    debts: [
      { id: 1, name: "Tarjeta", currentBalance: 2400, apr: 0.24, minPayment: 60, dueDay: 15, sortOrder: 1 },
      { id: 2, name: "Préstamo", currentBalance: 900, apr: 0.09, minPayment: 40, dueDay: 8, sortOrder: 2 },
    ],
    debtPayments: [], manualPayments: [], txns: [], categories: [],
    investments: [], investmentAccounts: [], investmentGoals: [], savings: [], propFirms: [], plans: [],
    ...extra,
  };
}
const CHEQUE = { net: "600", essentials: "100", weekly: "250", floor: "50" };
function leer(model = hogar(), escrito = CHEQUE, hoy = MIE) {
  const state = { ...compute(model, hoy), settings: model.settings };
  return { state, cheque: { ...paycheckDefaults(state), ...escrito } };
}
const compra = (monto, fecha) => ({ tipo: "compra", monto: String(monto), fecha });
const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); } catch (error) { checks.push(`FAIL ${name}: ${error.stack}`); process.exitCode = 1; }
}

check("sin cambios es tu plan: la deuda del Simulador y Cheque con tu pago extra", () => {
  const { state, cheque } = leer();
  const r = evaluar(state, cheque);
  assert.equal(r.deuda.meses, state.simulator.months);
  assert.equal(r.deuda.interes, state.simulator.interest);
  // Cheque ya aparta el extra del plan el día 1 de cada mes (PF-AUDIT-026),
  // así que tu plan en Escenarios es la proyección de Cheque tal cual.
  const directo = planPaycheck(state, cheque).horizons.at(-1);
  assert.ok(planPaycheck(state, cheque).timeline.some((row) => row.items.some((item) => item.name === "Pago extra a deudas" && item.amount === 50)));
  assert.deepEqual([r.falta, r.bajo], [directo.gap, directo.low]);
  const sinExtra = leer(hogar({ settings: { ...hogar().settings, extraPayment: null } }));
  assert.equal(evaluar(sinExtra.state, sinExtra.cheque).bajo, planPaycheck(sinExtra.state, sinExtra.cheque).horizons.at(-1).low);
});

check("Escenarios: misma deuda efectiva después de un pago anotado en el mes",()=>{
  const model=hogar({debts:[{id:1,name:"Visa QA",currentBalance:1000,apr:.2,minPayment:50,dueDay:20,sortOrder:1}],
    settings:{...hogar().settings,strategy:"Avalancha",extraPayment:0},
    txns:[{id:1,monthId:1,week:1,section:"deuda",name:"Visa QA",amount:900,date:"2026-12-01",sortOrder:1}]});
  const {state,cheque}=leer(model);
  assert.equal(state.debts.rows[0].owedAfterPayments,100);
  assert.equal(state.simulator.months,3);
  const r=evaluar(state,cheque);
  assert.equal(r.deuda.meses,state.simulator.months);assert.equal(r.deuda.interes,state.simulator.interest);
  assert.equal(model.debts[0].currentBalance,1000);
});

check("pagar más: el mismo motor, y el extra sale el día 1 mientras quede deuda", () => {
  const { state, cheque } = leer();
  for (const [estrategia, monto] of [["Avalancha", 200], ["Bola de nieve", 0]]) {
    const run = simulate({ debts: state.debts.rows, strategy: estrategia, extra: monto, start: new Date(2027, 0, 1) });
    const r = evaluar(state, cheque, [{ tipo: "deuda", monto: String(monto), estrategia }]);
    assert.deepEqual([r.deuda.meses, r.deuda.interes], [run.months, run.interest]);
  }
  assert.deepEqual(salidasDelExtra(state, 100, 3).map((row) => row.date), ["2027-01-01", "2027-02-01", "2027-03-01"]);
  assert.equal(salidasDelExtra(state, 100, null).length, 12);
  assert.equal(salidasDelExtra(state, 0, 5).length, 0);
});

check("APR sin confirmar no se confunde con 0% confirmado en las columnas", () => {
  const debts = [
    {id:1,name:"Sin APR QA",currentBalance:100,minPayment:10,apr:null,dueDay:18,sortOrder:1},
    {id:2,name:"APR cero QA",currentBalance:100,minPayment:10,apr:0,dueDay:18,sortOrder:2},
    {id:3,name:"APR positivo QA",currentBalance:1,minPayment:2,apr:.06,dueDay:18,sortOrder:3},
    {id:4,name:"Saldada sin APR QA",currentBalance:0,minPayment:10,apr:null,dueDay:18,sortOrder:4}
  ];
  for (const known of [false,true]) {
    const {state,cheque}=leer(hogar({debts:debts.map(d=>known&&d.id===1?{...d,apr:0}:d)}));
    for (const cambios of [[],[{tipo:"deuda",monto:"100",estrategia:"Avalancha"}]]) {
      const r=evaluar(state,cheque,cambios);
      assert.equal(r.deuda.calidad.provisional,!known);
      assert.deepEqual(r.deuda.calidad.noApr,known?[]:["Sin APR QA"]);
      assert.deepEqual(r.deuda.calidad.closed,["Saldada sin APR QA"]);
      assert.equal(state.debts.rows[0].monthlyInterest,known?0:null);
      assert.equal(state.debts.rows[1].monthlyInterest,0);
      assert.equal(state.debts.rows[2].monthlyInterest,.01);
      assert.equal(state.debts.rows[3].monthlyInterest,0);
    }
  }
});

check("cada cambio mueve el saldo justo lo suyo, desde su día", () => {
  const { state, cheque } = leer();
  const cierre = (r, fecha) => r.curva.filter((p) => p.date <= fecha).at(-1).close;
  const base = evaluar(state, cheque);
  const caso = (cambio, dias) => {
    const r = evaluar(state, cheque, [cambio]);
    for (const [fecha, efecto] of dias) assert.equal(cierre(r, fecha) - cierre(base, fecha), c(efecto), `${cambio.tipo} ${fecha}`);
  };
  caso(compra("$1,250.50", "2027-01-15"), [["2027-01-14", 0], ["2027-01-15", -1250.5], ["2027-11-01", -1250.5]]);
  caso({ tipo: "entra", monto: "300", fecha: "2027-01-13" }, [["2027-01-12", 0], ["2027-01-13", 300]]);
  caso({ tipo: "gasto", monto: "40", sentido: "sube", fecha: "2027-01-31" }, [["2027-01-30", 0], ["2027-01-31", -40], ["2027-02-27", -40], ["2027-02-28", -80], ["2027-03-31", -120]]);
  caso({ tipo: "gasto", monto: "40", sentido: "baja", fecha: "2027-01-10" }, [["2027-01-10", 40], ["2027-02-10", 80]]);
  // Dos semanas desde el lunes 4 ene: se pierden los viernes 8 y 15; el 22 vuelve.
  caso({ tipo: "sinCobro", semanas: 2, fecha: "2027-01-04" }, [["2027-01-07", 0], ["2027-01-08", -600], ["2027-01-15", -1200], ["2027-02-19", -1200]]);
  // Hoy también se puede.
  caso(compra(10, state.today), [[state.today, -10]]);
});

check("lo que vence el día que entra dinero se paga antes: la entrada no tapa el hueco", () => {
  const { state, cheque } = leer();
  const r = evaluar(state, cheque, [compra(5000, "2027-01-13"), { tipo: "entra", monto: "9000", fecha: "2027-01-13" }]);
  assert.equal(r.falta, "2027-01-13");
});

check("las salidas aguantan, y un paso más no", () => {
  const { state, cheque } = leer();
  const aguanta = (cambios) => !evaluar(state, cheque, cambios).falta;
  assert.ok(aguanta([]), "tu plan aguanta");
  const cara = [compra(1500, "2026-12-20"), { tipo: "deuda", monto: "60", estrategia: "Avalancha" }];
  assert.ok(!aguanta(cara));
  const lista = salidasPosibles(state, cheque, cara);
  const fecha = lista.find((s) => s.clase === "fecha"), monto = lista.find((s) => s.clase === "monto" && s.index === 0);
  const con = (cambio) => [cambio, cara[1]];
  assert.ok(aguanta(con(fecha.cambio)) && !aguanta(con({ ...fecha.cambio, fecha: masDias(fecha.cambio.fecha, -1) })), `primera fecha: ${fecha.cambio.fecha}`);
  assert.ok(aguanta(con(monto.cambio)) && !aguanta(con({ ...monto.cambio, monto: String((c(monto.cambio.monto) + 1) / 100) })), `máximo: ${monto.cambio.monto}`);
  const parado = [{ tipo: "sinCobro", semanas: 12, fecha: "2027-01-04" }];
  const semanas = salidasPosibles(state, cheque, parado)[0];
  assert.ok(aguanta([semanas.cambio]) && !aguanta([{ ...semanas.cambio, semanas: semanas.cambio.semanas + 1 }]), `semanas: ${semanas.cambio.semanas}`);
  assert.deepEqual(salidasPosibles(state, cheque, [compra(10, "2027-01-20")]), [], "si aguanta no propone nada");
  const corto = leer(hogar(), { ...CHEQUE, net: "300" });
  assert.ok(evaluar(corto.state, corto.cheque).falta);
  assert.deepEqual(salidasPosibles(corto.state, corto.cheque, [compra(10, "2027-01-20")]), [], "si tu plan ya falla, mover la compra no lo arregla");
});

check("sin datos de Cheque no se inventa un día; sin deudas queda el efectivo", () => {
  const { state, cheque } = leer();
  const r = evaluar(state, { ...cheque, net: "", weekly: "" }, [compra(100, "2027-01-10")]);
  assert.equal(r.falta, undefined);
  assert.deepEqual(r.faltan, ["tu cheque neto", "tus gastos por semana"]);
  assert.ok(r.deuda.meses > 0);
  assert.deepEqual(salidasPosibles(state, { ...cheque, net: "" }, [compra(9999, "2027-01-10")]), []);
  const libre = leer(hogar({ debts: [] }));
  const sinDeuda = evaluar(libre.state, libre.cheque, [compra(100, "2027-01-10")]);
  assert.equal(sinDeuda.deuda, null);
  assert.equal(typeof sinDeuda.bajo, "number");
});

check("el simulador no oculta los avisos del mismo Cheque cuando el total alcanza", () => {
  const { state, cheque } = leer(hogar({
    debts: [], budgetLines: [],
    accounts: [{ id: 1, kind: "banco", name: "Débito QA", openingBalance: 25, sortOrder: 1 }, { id: 2, kind: "banco", name: "Reserva QA", openingBalance: 225, sortOrder: 2 }],
    txns: [{ id: 1, monthId: 1, week: 1, date: "2026-12-03", section: "variable", name: "Pago próximo", amount: 80, accountId: 1, sortOrder: 1 }],
  }), { net: "0", weekly: "0", essentials: "0", floor: "0" });
  const directo = planPaycheck(state, cheque);
  assert.equal(directo.available, 170);
  assert.ok(directo.warnings.some(w => w.includes("Débito QA") && w.includes("$55.00")));
  for (const cambios of [[], [compra(10, "2026-12-03")]]) {
    const r = evaluar(state, cheque, cambios);
    assert.equal(r.falta, null, "la proyección total no implica que cada cuenta tenga fondos");
    assert.deepEqual(r.warnings, directo.warnings, "la misma advertencia al usuario");
  }
});

check("montos y fechas raras se dicen; no se calculan a medias", () => {
  const { state, cheque } = leer();
  for (const malo of [compra("1.005", "2027-01-10"), compra("0x20", "2027-01-10"), compra("1e2", "2027-01-10"), compra("5$2", "2027-01-10"), compra("abc", "2027-01-10"), compra("-5", "2027-01-10"), compra("2000000", "2027-01-10"), compra(5, "2026-12-01"), compra(5, "2027-12-02"), compra(5, "")]) {
    assert.ok(problemaDe(state, malo), JSON.stringify(malo));
    assert.deepEqual(evaluar(state, cheque, [malo]), { problema: true });
    assert.deepEqual(salidasPosibles(state, cheque, [malo]), []);
  }
  assert.equal(problemaDe(state, compra("", limitesFecha(state).max)), null, "vacío cuenta como $0");
  assert.deepEqual([montoDe("$1,250.50"), montoDe("75,5"), montoDe("")], [125050, 7550, 0]);
  const centavo = leer(hogar({ accounts: [{ id: 1, name: "Banco", kind: "banco", openingBalance: 1200.43, sortOrder: 1 }] }));
  const cambio = compra(1500, "2026-12-20");
  const sugerencia = salidasPosibles(centavo.state, centavo.cheque, [cambio]).find(s => s.clase === "monto");
  assert.ok(sugerencia, "hay un máximo asequible");
  assert.equal(evaluar(centavo.state, centavo.cheque, [sugerencia.cambio]).falta, null);
  assert.ok(evaluar(centavo.state, centavo.cheque, [{ ...sugerencia.cambio, monto: String((c(sugerencia.cambio.monto) + 1) / 100) }]).falta, "un centavo más no aguanta");
  for (const tipo of TIPOS) assert.equal(problemaDe(state, cambioNuevo(state, tipo)), null, tipo);
});

check("guardar y leer nunca rompe, y no pierde los de la versión anterior", () => {
  const { state } = leer();
  const memoria = new Map();
  const storage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, String(v)) };
  const vacio = [{ cambios: [] }];
  assert.deepEqual(leerEscenarios(state, storage), vacio);
  for (const basura of ["{roto", '{"no":"lista"}', "[]"]) { memoria.set(ESCENARIOS_KEY, basura); assert.deepEqual(leerEscenarios(state, storage), vacio); }
  memoria.set(ESCENARIOS_KEY, "[null,7]");
  assert.deepEqual(leerEscenarios(state, storage), [{ cambios: [] }, { cambios: [] }]);
  const sucio = { cambios: [null, { tipo: "otro" }, { tipo: "sinCobro", semanas: "x", fecha: "2027-13-40" }, { tipo: "deuda", monto: 5, estrategia: "?" }, { tipo: "deuda", monto: 9 }, ...Array(9).fill(compra(1, "2027-01-10"))] };
  const limpio = limpiarEscenario(sucio).cambios;
  assert.equal(limpio.length, MAX_CAMBIOS);
  assert.deepEqual(limpio.slice(0, 2), [{ tipo: "sinCobro", semanas: 1, fecha: "" }, { tipo: "deuda", monto: "5", estrategia: "Avalancha" }]);
  assert.equal(limpio.filter((row) => row.tipo === "deuda").length, 1);
  assert.equal(guardarEscenarios([1, 2, 3].map((n) => ({ cambios: [compra(n, "2027-01-10")] })), storage), true);
  assert.deepEqual(leerEscenarios(state, storage).map((row) => row.cambios[0].monto), ["1", "2"]);
  assert.equal(leerEscenarios(state, storage).length, MAX_ESCENARIOS);
  memoria.clear();
  memoria.set("panel-financiero-simulador-escenarios-v1", JSON.stringify([{ nombre: "Tu plan de hoy", estrategia: "Avalancha", extra: 50 }, { nombre: "Más", estrategia: "Bola de nieve", extra: 150 }]));
  assert.deepEqual(leerEscenarios(state, storage), [{ cambios: [{ tipo: "deuda", monto: "150", estrategia: "Bola de nieve" }] }]);
  const lleno = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("sin espacio"); } };
  assert.deepEqual(leerEscenarios(state, lleno), vacio);
  assert.equal(guardarEscenarios(vacio, lleno), false);
});

check("Cheque ignora entradas, salidas y semanas mal formadas, y sin ellas no cambia", () => {
  const { state, cheque } = leer();
  const base = planPaycheck(state, cheque);
  const raro = [null, { date: "2026-11-01", amount: "500" }, { date: "2027-01-01", amount: "abc" }, { date: 5, amount: "10" }, "x"];
  assert.deepEqual(planPaycheck(state, { ...cheque, extraOutflows: raro, extraInflows: raro, sinCobro: [null, 3, { desde: 1 }] }), base);
  assert.deepEqual(planPaycheck(state, { ...cheque, extraOutflows: "no", extraInflows: 4, sinCobro: "x" }), base);
});

check("300 hogares al azar: el día que falta se explica al centavo y probar no toca nada", () => {
  let seed = 25122026;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const cent = (max) => Math.round(rnd() * max * 100) / 100;
  let faltas = 0, propuestas = 0;
  for (let i = 0; i < 300; i += 1) {
    const { state, cheque } = leer(hogar({
      accounts: [{ id: 1, kind: "banco", openingBalance: cent(3000), name: "Banco", sortOrder: 1 }],
      budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 1 + cent(900), dueDay: 1 + Math.floor(rnd() * 31), sortOrder: 1 }],
      txns: rnd() < 0.4 ? [{ id: 9, monthId: 1, week: 4, date: "2026-12-28", section: "variable", name: "Futuro", amount: 1 + cent(80), accountId: 1, sortOrder: 9 }] : [],
    }), { net: String(cent(900)), essentials: String(cent(150)), weekly: String(cent(400)), floor: String(cent(100)) }, new Date(2026, 11, 1 + Math.floor(rnd() * 28)));
    const cambios = TIPOS.filter(() => rnd() < 0.45).map((tipo) => ({
      ...cambioNuevo(state, tipo), ...(tipo === "sinCobro" ? { semanas: 1 + Math.floor(rnd() * 8) } : { monto: String(cent(900)) }), ...(tipo === "deuda" ? {} : { fecha: masDias(state.today, Math.floor(rnd() * 365)) }), ...(tipo === "gasto" && rnd() < 0.5 ? { sentido: "baja" } : {}),
    }));
    const antes = JSON.stringify([state, cheque, cambios]);
    const r = evaluar(state, cheque, cambios);
    assert.equal(c(r.bajo), Math.min(...r.curva.map((p) => p.low)), `hogar ${i}: el punto más bajo es el de Cheque`);
    assert.equal(r.linea.length, 53);
    assert.ok(Math.abs(Math.min(...r.linea.map((p) => p.monto)) - r.bajo) < 0.005, `hogar ${i}: la línea no esconde el punto más bajo`);
    if (r.falta) {
      faltas += 1;
      const t = trazaFalta(state, cheque, r);
      assert.deepEqual([t.cuadra, t.partesCompletas, t.ilegible], [true, true, false], `hogar ${i}: ${JSON.stringify(t.filas)}`);
      assert.ok(c(t.total) < c(cheque.floor), `hogar ${i}: ese saldo sí está bajo lo protegido`);
    } else assert.equal(trazaFalta(state, cheque, r), null);
    for (const salida of salidasPosibles(state, cheque, cambios)) {
      propuestas += 1;
      assert.equal(evaluar(state, cheque, cambios.map((row, n) => (n === salida.index ? salida.cambio : row))).falta, null, `hogar ${i}: la salida aguanta`);
    }
    assert.equal(JSON.stringify([state, cheque, cambios]), antes);
  }
  assert.ok(faltas > 60 && propuestas > 20, `muestra útil: ${faltas}, ${propuestas}`);
});



// --- Desviación estándar de gasto semanal (datos observados, no pronóstico).
const { weeklySpendDeviation, volatilityScenarios } = await import("../src/simulatorVolatility.js");
const sigmaDate = "2026-12-25";
function sigmaFixture() {
  const months = [{month:{year:2026,month:11,kind:"history"},transactions:[]},{month:{year:2026,month:12,kind:"plan"},transactions:[]}];
  let id = 0;
  const add = (date, amount, section="variable", extra={}) => {
    const row = { id: ++id, date, amount, section, ...extra };
    months[date.slice(5,7)==="11"?0:1].transactions.push(row);
  };
  // 4 semanas consecutivas cerradas, la última sin gasto variable registrado.
  add("2026-11-23",10.01); add("2026-11-29",9.99);
  add("2026-11-30",10.01); add("2026-12-06",29.99);
  add("2026-12-07",60); add("2026-12-15",200,"ingreso");
  add("2026-12-09",900,"fijo"); add("2026-12-07",200,"deuda"); add("2026-12-07",30,"ahorro");
  add("2026-12-09",500,"variable",{transferGroupId:"own"});
  add("2026-12-21",10000); add("2026-12-27",10000);
  return {today:sigmaDate,ledger:months};
}
check("volatilidad: semanas civiles cerradas, importes al centavo, no doble cuenta", () => {
  const state=sigmaFixture(), json=JSON.stringify(state);
  const r=weeklySpendDeviation(state);
  assert.equal(r.status,"ready");
  assert.equal(r.n,4);
  assert.deepEqual(r.weeks.filter(w=>w.status==="observed").map(w=>w.cents),[2000,4000,6000,0]);
  assert.equal(r.meanCents,3000);
  // muestral: sqrt((100+100+900+900)/3) = 25.81988897 dólares
  assert.equal(r.sigmaCents,2582);
  assert.equal(r.unobservedWeeks,8);
  assert.equal(r.from,"2026-09-28");
  assert.equal(r.to,"2026-12-20");
  assert.equal(JSON.stringify(state),json);
});
check("volatilidad: datos insuficientes, subcentavos, semanas sin evidencia y duplicados", () => {
  const state=sigmaFixture();
  const empty=weeklySpendDeviation({today:sigmaDate,ledger:[]});
  assert.equal(empty.status,"insufficient");
  assert.equal(empty.sigmaCents,null);
  assert.equal(empty.n,0);
  // Se descarta la semana con monto no representable sin esconderlo como 0.
  state.ledger[1].transactions.push({id:900,date:"2026-12-07",amount:1.005,section:"variable"});
  let r=weeklySpendDeviation(state);
  assert.equal(r.n,3);
  assert.equal(r.sigmaCents,null);
  assert.equal(r.invalidWeeks,1);
  assert.equal(r.invalidRows,1);
  const duplicate=sigmaFixture();
  duplicate.ledger[1].transactions.push({...duplicate.ledger[0].transactions[0],date:"2026-12-07"});
  r=weeklySpendDeviation(duplicate);
  assert.equal(r.invalidWeeks,2);
  assert.equal(r.duplicateRows,1);
  assert.equal(r.sigmaCents,null);
  const constant={today:sigmaDate,ledger:[{month:{year:2026,month:12,kind:"plan"},transactions:[]} ]};
  for (const [i,date] of ["2026-11-30","2026-12-07","2026-12-14","2026-12-20"].entries()) constant.ledger[0].transactions.push({id:i+1,date,amount:0.01,section:"variable"});
  // Una semana cruza noviembre ausente y dos transacciones se refieren a la misma semana.
  assert.equal(weeklySpendDeviation(constant).sigmaCents,null);
});
check("volatilidad: cero explícito no invalida la semana y cantidades fuera del límite no alteran sigma", () => {
  const state=sigmaFixture();
  // A recorded zero in an otherwise observed week does not corrupt the
  // sample; it is different from a missing, negative or fractional amount.
  state.ledger[1].transactions.push({id:901,date:"2026-12-07",amount:0,section:"variable"});
  const zero=weeklySpendDeviation(state);
  assert.equal(zero.n,4);
  assert.equal(zero.invalidRows,0);
  assert.equal(zero.sigmaCents,2582);
  for (const amount of [100_000_000.01, 1_000_000_000, "12.34", -0.01, 1.005]) {
    const broken=sigmaFixture();
    broken.ledger[1].transactions.push({id:902,date:"2026-12-07",amount,section:"variable"});
    const result=weeklySpendDeviation(broken);
    assert.equal(result.n,3, "monto inválido no da evidencia: "+amount);
    assert.equal(result.invalidWeeks,1);
    assert.equal(result.invalidRows,1);
    assert.equal(result.sigmaCents,null);
  }
  for (const id of [0,-1,"900",true,{},1.5,Infinity]) {
    const broken=sigmaFixture();
    broken.ledger[1].transactions.push({id,date:"2026-12-07",amount:123.45,section:"variable"});
    const result=weeklySpendDeviation(broken);
    assert.equal(result.n,3,"identidad inválida no da evidencia: "+String(id));
    assert.equal(result.invalidWeeks,1);
    assert.equal(result.sigmaCents,null);
  }
  const duplicateAlias=sigmaFixture();
  const first=duplicateAlias.ledger[0].transactions[0];
  duplicateAlias.ledger[1].transactions.push({...first,id:String(first.id),date:"2026-12-07"});
  const alias=weeklySpendDeviation(duplicateAlias);
  assert.equal(alias.duplicateRows,1);
  assert.equal(alias.invalidWeeks,2,"numeric/string ID aliases invalidate both affected weeks");
});

check("volatilidad: escenarios sobre el gasto semanal de Cheque; mismo motor y cero escrituras", () => {
  const {state,cheque}=leer(hogar(),CHEQUE,new Date(2026,11,25));
  const sample=weeklySpendDeviation(sigmaFixture());
  const before=JSON.stringify({state,cheque,sample});
  const risk=volatilityScenarios(state,cheque,sample);
  assert.equal(risk.status,"ready");
  assert.deepEqual(risk.scenarios.map(x=>x.weeklyCents),[22418,25000,27582,30164]);
  for(const x of risk.scenarios){
    const direct=evaluar(state,{...cheque,weekly:(x.weeklyCents/100).toFixed(2)});
    assert.deepEqual([x.low,x.shortfallDate,x.shortfall],[direct.bajo,direct.falta,direct.cuanto]);
  }
  assert.ok(risk.scenarios[0].low>=risk.scenarios[1].low);
  assert.ok(risk.scenarios[3].low<=risk.scenarios[2].low);
  assert.equal(JSON.stringify({state,cheque,sample}),before);
  assert.equal(volatilityScenarios(state,{...cheque,weekly:""},sample).status,"missing-plan");
  assert.equal(volatilityScenarios(state,{...cheque,weekly:"1.005"},sample).status,"missing-plan");
  assert.equal(volatilityScenarios(state,cheque,weeklySpendDeviation({today:sigmaDate,ledger:[]})).status,"insufficient");
});

check("volatilidad: 100 muestras contrastadas con cálculo independiente y sigma=0", () => {
  const base = sigmaFixture();
  const observed = ["2026-11-23","2026-11-30","2026-12-07","2026-12-14"];
  for (let i=0; i<100; i++){
    const cents = i===0 ? [1,1,1,1] : [1+(i*97)%1009, 1+(i*193)%701, 1+(i*17)%251, 1+(i*53)%509];
    const state={...base,ledger:base.ledger.map(x=>({...x,transactions:[]}))};
    observed.forEach((date,j)=>state.ledger[date.slice(5,7)==="11"?0:1].transactions.push({id:j+1,date,amount:cents[j]/100,section:"variable"}));
    const mean=cents.reduce((a,b)=>a+b,0)/4;
    const sigma=Math.sqrt(cents.reduce((sum,x)=>sum+(x-mean)**2,0)/3);
    const actual=weeklySpendDeviation(state);
    assert.equal(actual.meanCents,Math.round(mean),i);
    assert.equal(actual.sigmaCents,Math.round(sigma),i);
    assert.equal(actual.sigma2Cents,Math.round(2*sigma),i);
    assert.equal(actual.provisional,true,"solo semanas con evidencia");
  }
  const {state,cheque}=leer(hogar(),CHEQUE,new Date(2026,11,25));
  const sample=weeklySpendDeviation(sigmaFixture());
  const zeroFloor=volatilityScenarios(state,{...cheque,weekly:"1.00"},sample);
  assert.equal(zeroFloor.scenarios[0].weeklyCents,0);
  assert.equal(zeroFloor.scenarios[0].deltaCents,-100);
  assert.equal(volatilityScenarios(state,{...cheque,weekly:"1000000000"},sample).status,"out-of-range");
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-simulador-escenarios: FALLÓ");
else console.log("PASS escenarios del simulador: deuda y efectivo juntos");

/**
 * «¿De dónde sale?» de Cuentas y del presupuesto del mes (src/trazaCuentas.js).
 * Hogares inventados.
 *
 *  - Los renglones suman la cifra de la pantalla al centavo, y sus partes al renglón.
 *  - Cada enlace abre un registro que existe; lo escrito a mano se dice como tuyo.
 *  - Si algo no cuadra, sale la diferencia: nunca un visto falso.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { simpleSummary } from "../src/simple/simpleModel.js";
import { accountTotals } from "../src/cuentasStats.js";
import { patrimonialSummary } from "../src/master/patrimonialSummary.js";
import * as traceModel from "../src/trazaCuentas.js";
import { trazaCuenta, trazaLiquido, trazaPresupuesto, trazaPatrimonio, calidadSaldos } from "../src/trazaCuentas.js";

const c = (n) => Math.round(n * 100);
const base = (extra = {}) => ({
  household: { id: 1, name: "Demo" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
  months: [
    { id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 },
    { id: 2, year: 2027, month: 1, kind: "plan", label: "Ene-2027", sortOrder: 2 },
  ],
  accounts: [
    { id: 1, kind: "banco", openingBalance: 1650, name: "Banco", sortOrder: 1 },
    { id: 2, kind: "efectivo", openingBalance: 250, name: "Efectivo", sortOrder: 2 },
    { id: 3, kind: "tarjeta", openingBalance: 400, name: "Tarjeta", sortOrder: 3 },
    { id: 4, kind: "ahorro", openingBalance: 5000, name: "Ahorro", sortOrder: 4 },
  ],
  budgetLines: [], debts: [], debtPayments: [], manualPayments: [], txns: [], categories: [],
  investments: [], investmentAccounts: [], investmentGoals: [], savings: [], propFirms: [], plans: [], ...extra,
});
const linea = (id, group, name, monthlyAmount, dueDay = null, extra = {}) => ({ id, group, name, monthlyAmount, dueDay, week: null, sortOrder: id, ...extra });
const deuda = (id, name, minPayment, dueDay, extra = {}) => ({ id, name, currentBalance: 2000, minPayment, dueDay, apr: 0, sortOrder: id, ...extra });
const txn = (id, date, section, name, amount, accountId, extra = {}) => ({ id, monthId: date?.startsWith("2027") ? 2 : 1, week: 1, date, section, name, amount, accountId, sortOrder: id, ...extra });
const leer = (model, hoy = new Date(2026, 11, 14)) => compute(model, hoy);
const renglon = (traza, clave) => traza.filas.find((row) => row.clave === clave);

/** Suma por su cuenta, sin fiarse de `cuadra`. */
function cuadra(traza, cifra, donde, provisional = false) {
  assert.equal(c(traza.total), c(cifra), `${donde}: el total es la cifra de la pantalla`);
  assert.equal(traza.filas.reduce((sum, row) => sum + c(row.monto), 0), c(cifra), `${donde}: los renglones suman`);
  assert.equal(new Set(traza.filas.map((row) => row.clave)).size, traza.filas.length, `${donde}: claves únicas`);
  for (const row of traza.filas) {
    assert.ok(row.origenLabel, `${donde}: ${row.label} dice de dónde viene`);
    if (row.hijos.length) assert.equal(row.hijos.reduce((sum, hijo) => sum + c(hijo.monto), 0), c(row.monto), `${donde}: partes de ${row.label}`);
  }
  if (provisional) {
    assert.deepEqual([traza.cuadraRegistro, traza.cuadra, traza.partesCompletas], [true, false, false], donde);
    assert.ok(traza.provisional.length, `${donde}: explica qué falta`);
  } else assert.deepEqual([traza.cuadra, traza.partesCompletas, traza.ilegible], [true, true, false], donde);
}
/** Cada parte lleva a un registro que existe. */
function enlacesReales(state, traza) {
  const ids = {
    cuenta: new Set(state.accounts.rows.map((row) => String(row.id))),
    "budget-line": new Set(["fijo", "variable", "ahorro", "deuda"].flatMap((g) => state.budget[g].lines.map((row) => String(row.id)))),
    mov: new Set(state.ledger.flatMap((m) => m.transactions.map((t) => `${m.month.id}:${t.id}`))),
  };
  for (const hijo of traza.filas.flatMap((row) => row.hijos)) {
    const [, ruta, tipo, id] = String(hijo.href).match(/^#(\/[^#]+)#(cuenta|budget-line|mov)-(\d+)$/) || assert.fail(`enlace raro: ${hijo.label} ${hijo.href}`);
    assert.ok(ids[tipo].has(tipo === "mov" ? `${ruta.split("/")[2]}:${id}` : id), `${hijo.label}: ${hijo.href} existe`);
  }
}
function todas(state, donde) {
  // The randomized fixtures deliberately include movements without date or
  // amount. Preserve the exact reconciliation assertions, but do not certify
  // the available balance when an independent inspection sees missing evidence.
  const transactions = state.ledger.flatMap(m=>m.transactions);
  const provisional = (id) => transactions.some(t=>t.accountId===id &&
    (t.date==null || t.date==="" || ((t.amount==null || t.amount==="") && t.date<=state.today)));
  const trazas = [
    ...state.accounts.rows.map((row) => [trazaCuenta(state, row.id), row.balanceToday, row.name, provisional(row.id)]),
    [trazaLiquido(state), accountTotals(state.accounts.rows).liquid, "sin tarjetas", state.accounts.rows.some(a=>a.kind!=="tarjeta"&&provisional(a.id))],
    [trazaPresupuesto(state), simpleSummary(state).left, "presupuesto",
      state.ledger.find(m=>m.month.id===state.activeMonth?.id)?.transactions.some(t=>
        ["fijo","variable","ahorro","deuda"].includes(t.section) && t.transferGroupId==null && t.transfer_group_id==null &&
        (t.name||t.notes||t.amount!=null) && (t.amount==null||t.amount===""||t.date==null||t.date==="")) ?? false],
  ];
  for (const [traza, cifra, nombre, parcial] of trazas) { cuadra(traza, cifra, `${donde} ${nombre}`, parcial); enlacesReales(state, traza); }
}

const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); } catch (error) { checks.push(`FAIL ${name}: ${error.stack}`); process.exitCode = 1; }
}

check("cuenta: saldo inicial, movimientos por mes, transferencias y tarjeta con su signo", () => {
  const state = leer(base({ txns: [
    txn(1, "2026-12-01", "ingreso", "Cheque", 900, 1), txn(2, "2026-12-03", "variable", "Comida", 45.67, 1),
    txn(3, "2026-12-04", "transferencia", null, 100, 1, { transferGroupId: 1, transferLeg: "out" }),
    txn(4, "2026-12-04", "transferencia", null, 100, 3, { transferGroupId: 1, transferLeg: "in" }),
    txn(5, "2026-12-05", "variable", "Zapatos", 60, 3), txn(6, "2026-12-30", "fijo", "Seguro", 80, 1),
    txn(7, null, "variable", "Sin fecha", 5, 1), txn(8, "2026-12-06", "variable", "Sin monto", null, 1), txn(9, "2027-01-02", "fijo", "Enero", 7, 2),
  ] }));
  todas(state, "cuenta");
  const banco = trazaCuenta(state, 1);
  assert.match(renglon(banco, "inicial").origenLabel, /Escrito por ti/);
  assert.equal(renglon(banco, "mes-1").hijos.length, 4, "ni el futuro ni el que no tiene monto");
  assert.equal(renglon(banco, "mes-1").origenLabel, "Anotado en Movimientos · 1 con fecha futura, aún no cuenta");
  assert.equal(renglon(trazaCuenta(state, 2), "mes-2").origenLabel, "1 con fecha futura, aún no cuenta");
  const tarjeta = trazaCuenta(state, 3);
  assert.deepEqual(renglon(tarjeta, "mes-1").hijos.map((h) => h.monto), [60, -100], "comprar sube la deuda, pagar la baja");
  assert.match(tarjeta.titulo, /lo que debes/);
  const sinInicial = leer(base({ accounts: [{ id: 1, kind: "banco", name: "Banco", openingBalance: null, sortOrder: 1 }] }));
  const desconocido = trazaCuenta(sinInicial, 1);
  assert.equal(desconocido.total, 0, "conserva el saldo registrado");
  assert.equal(desconocido.cuadraRegistro, true, "la suma registrada sí coincide");
  assert.equal(desconocido.cuadra, false, "no certifica saldo sin punto de partida");
  assert.equal(desconocido.partesCompletas, false);
  assert.match(desconocido.provisional.join(" "), /saldo inicial/i);
  const sinTarjetas = trazaLiquido(sinInicial);
  assert.equal(sinTarjetas.cuadra, false);
  assert.equal(sinTarjetas.partesCompletas, false);
  assert.equal(sinTarjetas.cuadraRegistro, true);
  assert.match(renglon(trazaCuenta(sinInicial, 1), "inicial").origenLabel, /Por confirmar/);
  assert.equal(trazaCuenta(state, 999), null);
});

check("una fracción de centavo legada no recibe certificado de exactitud", () => {
  const state = leer(base({ accounts: [
    { id: 1, kind: "banco", name: "Banco", openingBalance: 100, sortOrder: 1 },
    { id: 2, kind: "efectivo", name: "Efectivo", openingBalance: 0, sortOrder: 2 },
    { id: 3, kind: "tarjeta", name: "Tarjeta", openingBalance: 100, sortOrder: 3 },
  ], txns: [txn(1, "2026-12-01", "variable", "Café antiguo", 1.005, 1),
    txn(2, "2027-01-02", "variable", "Futuro", 1.005, 2)] }));
  const before = JSON.stringify(state);
  const bank = trazaCuenta(state, 1);
  assert.equal(bank.total, 99);
  assert.equal(bank.cuadraRegistro, true);
  assert.equal(bank.cuadra, false);
  assert.equal(bank.partesCompletas, false);
  assert.equal(bank.ilegible, true);
  assert.match(bank.provisional.join(" "), /precisión/i);
  const legacy = renglon(bank, "mes-1").hijos[0];
  assert.equal(legacy.monto, -1, "explica el efecto computado sin reescribirlo");
  assert.match(legacy.nota, /1.005/);
  const liquid = trazaLiquido(state);
  assert.equal(liquid.total, 99);
  assert.equal(liquid.cuadraRegistro, true);
  assert.equal(liquid.partesCompletas, false);
  assert.equal(liquid.ilegible, true);
  assert.match(liquid.provisional.join(" "), /precisión/i);
  cuadra(trazaCuenta(state, 2), 0, "cero explícito: futuro inválido no afecta hoy");
  cuadra(trazaCuenta(state, 3), 100, "otra cuenta");
  assert.equal(JSON.stringify(state), before, "traza no cambia registros");
});

check("fecha inválida o ausente y monto pendiente no se convierten en saldo confirmado", () => {
  const state = leer(base({accounts:[
    {id:1,kind:"banco",openingBalance:100,name:"Banco QA",sortOrder:1},
    {id:2,kind:"efectivo",openingBalance:0,name:"Cero confirmado",sortOrder:2},
  ],txns:[
    txn(1,"2026-12-32","variable","Día imposible fuera de hoy",12.34,1),
    txn(2,"2026-02-31","variable","Día imposible registrado",4.5,1,{monthId:1}),
    txn(3,null,"variable","Fecha pendiente",2,1),
    txn(4,"2026-12-04","variable","Importe pendiente",null,1),
    txn(5,"2027-01-05","variable","Importe futuro",null,2),
  ]}));
  const before=JSON.stringify(state);
  const bank=trazaCuenta(state,1);
  assert.equal(bank.total,93.5,"se conserva el efecto de hoy, no se altera el motor");
  cuadra(bank,93.5,"fecha no válida",true);
  assert.match(bank.provisional.join(" "),/1 movimiento\(s\) sin fecha/);
  assert.match(bank.provisional.join(" "),/2 movimiento\(s\) con fecha inválida/);
  assert.match(bank.provisional.join(" "),/1 movimiento\(s\) sin importe/);
  const row=renglon(bank,"mes-1");
  assert.match(row.origenLabel,/1 con fecha inválida fuera del saldo/);
  assert.doesNotMatch(row.origenLabel,/fecha futura/,"una fecha imposible no es una fecha futura");
  const invalid=row.hijos.find(h=>h.label==="Día imposible registrado");
  assert.equal(invalid.fecha,null);
  assert.match(invalid.nota,/Fecha inválida/);
  assert.match(row.hijos.find(h=>h.label==="Fecha pendiente").nota,/Sin fecha/);
  assert.deepEqual(calidadSaldos(state).get(1),bank.provisional);
  assert.deepEqual(calidadSaldos(state).get(2),[]);
  cuadra(trazaCuenta(state,2),0,"cero explícito aún conocido");
  const liquid=trazaLiquido(state);
  cuadra(liquid,93.5,"saldo sin tarjeta",true);
  assert.ok(patrimonialSummary(state).warnings.some(w=>w[1]==="cuentas con fechas inválidas"));
  assert.ok(patrimonialSummary(state).warnings.some(w=>w[1]==="cuentas con movimientos sin importe"));
  assert.equal(JSON.stringify(state),before,"sólo se leen datos");
});

check("una transferencia sin contrapartida no confirma el patrimonio de hoy", () => {
  const rows=[txn(1,"2026-12-10","transferencia","Abono sin par",75.03,1,{transferGroupId:7,transferLeg:"in"})];
  const accounts=[
    {id:1,kind:"banco",openingBalance:17.50,name:"Banco QA",sortOrder:1},
    {id:2,kind:"efectivo",openingBalance:200,name:"Cuenta sin transferencias",sortOrder:2},
  ];
  const state=leer(base({accounts,txns:rows}));
  const before=JSON.stringify(state);
  const quality=calidadSaldos(state);
  const bank=trazaCuenta(state,1),unaffected=trazaCuenta(state,2);
  cuadra(bank,92.53,"saldo registrado, no confirmado",true);
  assert.match(bank.provisional.join(" "),/transferencia sin conciliar/);
  assert.deepEqual(quality.get(1),bank.provisional);
  assert.deepEqual(quality.get(2),[]);
  cuadra(unaffected,200,"otra cuenta");
  cuadra(trazaLiquido(state),292.53,"saldo agregado provisional",true);
  cuadra(trazaPatrimonio(state),292.53,"patrimonio provisional",true);
  assert.ok(patrimonialSummary(state).warnings.some(w=>w[1]==="cuentas con transferencias sin conciliar"));
  assert.equal(JSON.stringify(state),before);
  const valid=leer(base({accounts,txns:[...rows,txn(2,"2026-12-10","transferencia","Salida",75.03,2,{transferGroupId:7,transferLeg:"out"})]}));
  cuadra(trazaCuenta(valid,1),92.53,"par válido");
  cuadra(trazaCuenta(valid,2),124.97,"par válido");
  cuadra(trazaLiquido(valid),217.50,"no altera el total");
  const stringGroup=leer(base({accounts,txns:[
    {...rows[0],transferGroupId:"7"},txn(2,"2026-12-10","transferencia","Salida",75.03,2,{transferGroupId:"7",transferLeg:"out"})
  ]}));
  cuadra(trazaCuenta(stringGroup,1),92.53,"grupo legado no verificable",true);
  cuadra(trazaCuenta(stringGroup,2),124.97,"grupo legado no verificable",true);
  const future=leer(base({accounts,txns:[{...rows[0],date:"2026-12-25"}]}));
  cuadra(trazaCuenta(future,1),17.5,"transferencia futura no entra hoy");
});
check("cuenta de tarjeta sin inicial no contamina el total sin tarjetas", () => {
  const state = leer(base({ accounts: [
    { id: 1, kind: "banco", name: "Banco", openingBalance: 0, sortOrder: 1 },
    { id: 2, kind: "tarjeta", name: "Tarjeta", openingBalance: null, sortOrder: 2 },
  ] }));
  assert.equal(trazaCuenta(state, 2).partesCompletas, false);
  cuadra(trazaLiquido(state), 0, "cero conocido sin tarjetas");
});

check("saldo sin tarjetas: cada cuenta, por tipo, y ninguna tarjeta", () => {
  const t = trazaLiquido(leer(base()));
  assert.deepEqual(t.filas.map((row) => [row.label, row.hijos.map((h) => h.label)]), [["Banco", ["Banco"]], ["Efectivo", ["Efectivo"]], ["Ahorro", ["Ahorro"]]]);
});

check("presupuesto: límites y gastos por categoría, cada uno con su enlace", () => {
  const state = leer(base({
    budgetLines: [linea(1, "fijo", "Renta", 900, 18), linea(2, "variable", "Comida", 150, null, { week: 2 }), linea(3, "variable", "Sin límite", null), linea(4, "ingreso", "Cheque", 3600)],
    txns: [txn(1, "2026-12-02", "variable", "Comida", 40.1, 1), txn(2, "2026-12-09", "variable", "Comida", 20.2, 3), txn(3, "2026-12-10", "ahorro", "Fondo", 50, 1), txn(4, "2026-12-01", "ingreso", "Cheque", 900, 1)],
  }));
  todas(state, "presupuesto");
  const [limites, ...gastado] = trazaPresupuesto(state).filas;
  assert.deepEqual(limites.hijos.map((h) => [h.label, h.href]), [["Renta", "#/presupuesto#budget-line-1"], ["Comida", "#/presupuesto/2#budget-line-2"]]);
  assert.deepEqual(gastado.map((row) => [row.label, row.monto, row.hijos.length]), [["Gastado · Comida", -60.3, 2], ["Gastado · Fondo", -50, 1]]);
  assert.deepEqual(gastado[0].hijos.map((h) => [h.fecha, h.nota]), [["2026-12-09", "Tarjeta"], ["2026-12-02", "Banco"]], "cuándo y de qué cuenta");
  assert.equal(trazaPresupuesto(leer(base({ months: [] }))), null, "sin mes no hay cifra que explicar");
});

check("traza mensual: importes legados coinciden con el motor y no certifican", () => {
  const state=leer(base({budgetLines:[
    linea(1,"variable","Comida",100.01),linea(2,"variable","Plan texto","80.01"),linea(3,"ahorro","Plan subcentavo",.005),
  ],txns:[
    txn(1,"2026-12-02","variable","Comida",5.03,1),
    txn(2,"2026-12-02","variable","Comida",.005,1),
    txn(3,"2026-12-02","variable","Comida","60.03",1),
    txn(4,"2026-12-02","variable","Comida",99,1,{transfer_group_id:7}),
  ]}));
  const before=JSON.stringify(state),trace=trazaPresupuesto(state);
  assert.equal(state.budgetTotal,100.02);assert.equal(state.budgetSpent,5.04);
  cuadra(trace,94.98,"mensual legacy",true);
  assert.match(trace.provisional.join(" "),/límites.*precisión/i);
  assert.match(trace.provisional.join(" "),/movimientos.*precisión/i);
  const limits=renglon(trace,"limites").hijos;
  assert.equal(limits.find(h=>h.label==="Plan texto").monto,0);
  assert.match(limits.find(h=>h.label==="Plan texto").nota,/no suma/);
  const gastos=trace.filas.find(x=>x.label==="Gastado · Comida").hijos;
  assert.equal(gastos.length,3);assert.ok(gastos.find(h=>h.href.endsWith("#mov-3")).monto===0);
  assert.match(gastos.find(h=>h.href.endsWith("#mov-3")).nota,/no suma/);
  enlacesReales(state,trace);assert.equal(JSON.stringify(state),before);
});

check("traza: gasto nombrado sin monto no se oculta ni certifica margen", () => {
  const state=leer(base({budgetLines:[linea(1,"variable","Comida",100.01,null,{week:1})],txns:[
    txn(1,"2026-12-02","variable","Comida",5.03,1,{week:1}),
    txn(2,"2026-12-02","variable","Comida",null,1,{week:1}),
    txn(3,"2026-12-02","variable","",null,1,{week:1}),
  ]}));
  for(const traza of [trazaPresupuesto(state),traceModel.trazaPresupuestoSemana(state,1)]){
    cuadra(traza,94.98,"movimiento sin monto",true);
    assert.match(traza.provisional.join(" "),/sin (importe|monto)/i);
    const hijo=traza.filas.flatMap(x=>x.hijos||[]).find(x=>x.href?.endsWith("#mov-2"));
    assert.ok(hijo,"fuente reparable en despiece");
    assert.match(hijo.nota,/sin confirmar.*no suma/i);
    assert.ok(!traza.filas.flatMap(x=>x.hijos||[]).some(x=>x.href?.endsWith("#mov-3")),"fila vacía no es registro");
  }
});
check("traza: límite negativo legado conserva su importe pero no certifica el margen", () => {
  const state=leer(base({budgetLines:[linea(1,"variable","Comida",100.01,null,{week:1}),linea(2,"variable","Límite inválido",-5.03,null,{week:1})],txns:[]}));
  const before=JSON.stringify(state);
  for(const traza of [trazaPresupuesto(state),traceModel.trazaPresupuestoSemana(state,1)]){
    cuadra(traza,94.98,"límite negativo legado",true);
    assert.match(traza.provisional.join(" "),/negativo/i);
    const hijo=renglon(traza,"limites").hijos.find(x=>x.label==="Límite inválido");
    assert.equal(hijo.monto,-5.03);
    assert.match(hijo.nota,/negativo/i);
    assert.ok(hijo.href.endsWith("#budget-line-2"));
  }
  assert.equal(JSON.stringify(state),before);
});
check("margen semanal explica solo límites y gastos asignados a esa semana", () => {
  assert.equal(typeof traceModel.trazaPresupuestoSemana,"function");
  const state=leer(base({budgetLines:[
    linea(1,"variable","Comida",40,null,{week:1}),linea(2,"variable","Comida",60,null,{week:1}),
    linea(3,"fijo","Renta",200),linea(4,"variable","Comida",100,null,{week:2}),
    linea(5,"ahorro","Meta",10,null,{week:1}),
  ],txns:[
    txn(1,"2026-12-02","variable","Comida",20.01,1),
    txn(2,"2026-12-03","variable",null,5.02,1),
    txn(3,"2026-12-03","fijo","Renta",3.03,1),
    txn(4,"2026-12-04","ahorro","Meta",0.01,1),
    txn(5,"2026-12-10","variable","Comida",10.05,1,{week:2}),
    txn(6,"2026-12-03","variable","Comida",90.01,1,{transfer_group_id:88}),
  ]}));
  const snapshot=JSON.stringify(state);
  const trace=traceModel.trazaPresupuestoSemana(state,1);
  const w=state.budgetWeeks.find(row=>row.week===1);
  assert.equal(w.amount,110);assert.equal(w.spent,20.02);
  cuadra(trace,89.98,"semana 1");
  enlacesReales(state,trace);
  assert.deepEqual(trace.filas[0].hijos.map(h=>h.href),["#/presupuesto/1#budget-line-1","#/presupuesto/1#budget-line-2","#/presupuesto/1#budget-line-5"]);
  assert.deepEqual(trace.filas[1].hijos.map(h=>h.href).sort(),["#/mes/1#mov-1","#/mes/1#mov-4"]);
  assert.equal(JSON.stringify(state),snapshot,"solo lectura");
  const legacy=leer(base({budgetLines:[linea(1,"variable","Comida",100,null,{week:1})],txns:[txn(1,"2026-12-03","variable","Comida",1.005,1)]}));
  const provisional=traceModel.trazaPresupuestoSemana(legacy,1);
  cuadra(provisional,99,"subcentavo legado",true);
  assert.match(provisional.provisional.join(" "),/precisión/);
});

check("120 presupuestos semanales de líneas cruzadas/repetidas cuadran al centavo", () => {
  for(let i=1;i<=30;i++){
    const lines=Array.from({length:12},(_,j)=>linea(j+1,["fijo","variable","ahorro","deuda"][(i+j)%4],["A","B","C"][(i+j*3)%3],(100+j*31+i)/100,null,{week:j%5===0?null:j%4+1}));
    const txns=Array.from({length:25},(_,j)=>{
      const week=j%4+1, day=(week-1)*7+1;
      return txn(j+1,`2026-12-${String(day).padStart(2,"0")}`,["fijo","variable","ahorro","deuda"][(i+j*3)%4],["A","B","C"][(i+j)%3],(1+j*73+i)/100,1,{week});
    });
    const state=leer(base({budgetLines:lines,txns}));
    for(const week of [1,2,3,4]){
      const w=state.budgetWeeks.find(row=>row.week===week),trace=traceModel.trazaPresupuestoSemana(state,week);
      cuadra(trace,(c(w.amount)-c(w.spent))/100,`hogar ${i} semana ${week}`);
      enlacesReales(state,trace);
    }
  }
});

check("4000 micropagos conservan el centavo y los enlaces sin duplicarse", () => {
  const state=leer(base({budgetLines:[linea(1,"variable","Comida",100,null,{week:1})],
    txns:Array.from({length:4000},(_,i)=>txn(i+1,"2026-12-03","variable","Comida",0.01,1))}));
  const start=performance.now(),t=traceModel.trazaPresupuestoSemana(state,1);
  cuadra(t,60,"4000 micropagos");
  assert.equal(t.filas[1].hijos.length,4000);
  assert.equal(new Set(t.filas[1].hijos.map(h=>h.href)).size,4000);
  console.log("traza semanal 4000 partes, ms:",Math.round(performance.now()-start));
});
check("si algo no cuadra, sale la diferencia y no el visto", () => {
  const state = leer(base({ budgetLines: [linea(5, "fijo", "Renta", 900, 18)] }));
  state.accounts.rows[0].balanceToday += 0.01;
  state.budgetTotal += 5;
  const cuenta = trazaCuenta(state, 1);
  assert.equal(cuenta.cuadra, false);
  assert.equal(renglon(cuenta, "diferencia").monto, 0.01);
  const presupuesto = trazaPresupuesto(state);
  assert.equal(presupuesto.partesCompletas, false);
  assert.equal(renglon(presupuesto, "limites").hijos.at(-1).monto, 5);
});

check("300 hogares al azar cuadran al centavo", () => {
  let seed = 25122026;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const cent = (max) => Math.round(rnd() * max * 100) / 100;
  for (let i = 0; i < 300; i += 1) {
    const hoy = new Date(2026, 11, 1 + Math.floor(rnd() * 31));
    const lines = [...Array.from({ length: Math.floor(rnd() * 5) }, (_, n) => linea(n + 1, "fijo", `F${n % 3}`, cent(700) + 1, 1 + Math.floor(rnd() * 31))),
      linea(20, "variable", "Comida", cent(600)), linea(21, "ahorro", "Fondo", cent(100), null, { week: 3 })];
    const debts = Array.from({ length: Math.floor(rnd() * 3) }, (_, n) => deuda(n + 1, `D${n}`, cent(200) + 1, 1 + Math.floor(rnd() * 28)));
    const nombres = [...lines.map((l) => [l.group, l.name]), ...debts.map((l) => ["deuda", l.name]), ["variable", "Café"], ["ingreso", "Cheque"]];
    const txns = [];
    for (let n = 1; n <= Math.floor(rnd() * 14); n += 1) {
      const dia = 1 + Math.floor(rnd() * 45);
      const date = rnd() < 0.05 ? null : dia > 31 ? `2027-01-${String(dia - 31).padStart(2, "0")}` : `2026-12-${String(dia).padStart(2, "0")}`;
      if (rnd() < 0.2) {
        const monto = cent(300) + 0.01, a = 1 + Math.floor(rnd() * 4), b = (a % 4) + 1;
        txns.push(txn(n * 10, date, "transferencia", null, monto, a, { transferGroupId: n, transferLeg: "out" }), txn(n * 10 + 1, date, "transferencia", null, monto, b, { transferGroupId: n, transferLeg: "in" }));
      } else {
        const [section, name] = nombres[Math.floor(rnd() * nombres.length)];
        txns.push(txn(n * 10, date, section, name, rnd() < 0.05 ? null : cent(400) + 0.01, 1 + Math.floor(rnd() * 5)));
      }
    }
    todas(leer(base({ budgetLines: lines, debts, txns }), hoy), `hogar ${i}`);
  }
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-traza-cuentas: FALLÓ");
else console.log("PASS saldos y presupuesto se explican al centavo");

// A cent-exact registered sum is not a certificate of duplicated record
// identities or an unknown section. Never deep-link to an ambiguous edit.
{
 const state=leer(base({txns:[
  txn(101,"2026-12-01","variable","A QA",7.25,1),
  txn(101,"2026-12-02","variable","B QA",2.05,1),
  txn(102,"2026-12-03","sin-clasificar","C QA",80,1)
 ]}));
 const before=JSON.stringify(state),trace=trazaCuenta(state,1);
 assert.equal(trace.total,1640.70);
 assert.equal(trace.cuadraRegistro,true);
 assert.equal(trace.cuadra,false,"ambiguous ledger identities do not certify the sum");
 assert.ok(trace.provisional.some(reason=>/identidad/i.test(reason)));
 assert.ok(trace.provisional.some(reason=>/clasific/i.test(reason)));
 const duplicated=trace.filas.flatMap(row=>row.hijos).filter(row=>["A QA","B QA"].includes(row.label));
 assert.ok(duplicated.every(row=>!row.href),"duplicate IDs must not link to an arbitrary transaction");
 assert.equal(trazaCuenta(state,2).cuadra,true,"unrelated healthy account remains independently verifiable");
 assert.equal(trazaLiquido(state).cuadra,false);
 assert.equal(JSON.stringify(state),before);
}
{
 const state=leer(base());
 state.accounts.rows.push({...state.accounts.rows[0],id:"1",name:"Cuenta ambigua QA"});
 const original=trazaCuenta(state,1);
 assert.equal(original.cuadra,false);
 assert.ok(original.provisional.some(reason=>/identidad/i.test(reason)));
 assert.equal(trazaCuenta(state,2).cuadra,true);
}

// Numeric-looking legacy aliases contaminate a canonical account, but never
// change its recorded arithmetic or authorize editing a different movement.
{
 const state=leer(base());
 state.accounts.rows.push({...state.accounts.rows[0],id:"01",name:"Alias QA"});
 const before=JSON.stringify(state),trace=trazaCuenta(state,1);
 assert.equal(trace.cuadra,false,"canonical #1 cannot certify when alias 01 exists");
 assert.ok(trace.provisional.some(reason=>/identidad/i.test(reason)));
 assert.equal(trazaCuenta(state,2).cuadra,true);
 assert.equal(JSON.stringify(state),before);
}
{
 const state=leer(base({txns:[txn(601,"2026-12-03","variable","Débito alias QA",.01,"01")]}));
 const before=JSON.stringify(state),trace=trazaCuenta(state,1);
 assert.equal(trace.cuadra,false,"a typed reference that looks like #1 must not disappear from confidence");
 assert.ok(trace.provisional.some(reason=>/referencia de cuenta/i.test(reason)));
 assert.equal(trace.total,1650,"keep strict recorded arithmetic; no inferred cent adjustment");
 assert.equal(trazaCuenta(state,2).cuadra,true);
 assert.equal(JSON.stringify(state),before);
 const future=leer(base({txns:[txn(602,"2027-01-03","variable","Débito futuro alias QA",.01,"01")]}));
 assert.equal(trazaCuenta(future,1).cuadra,true,"future valid date does not contaminate today's balance");
}
{
 const state=leer(base({txns:[txn(603,"2026-12-03","variable","Importe legado QA",-.01,1),txn(604,"2026-12-03","variable","Excede límite QA",100000001,1)]}));
 const trace=trazaCuenta(state,1);
 assert.equal(trace.cuadra,false,"negative/over-limit transaction amounts are not confirmed");
 assert.match(trace.provisional.join(" "),/2 movimiento\(s\) con precisión no válida/);
 assert.equal(trazaCuenta(state,2).cuadra,true);
}

{
 const op="000000000000000000000000000000a1";
 const state=leer(base({budgetLines:[linea(1,"variable","Comida",100.01,null,{week:1}),linea(2,"variable","Gas",10.01,null,{week:2})],txns:[
  txn(101,"2026-12-02","variable","Comida",.01,1,{creationId:op}),
  txn(102,"2026-12-32","variable","Comida",.01,1),
  txn(103,"2026-12-09","variable","Gas",.01,1,{week:2,creationId:"000000000000000000000000000000a2"}),
  txn(104,"2027-01-02","variable","Comida",.01,1,{creationId:op})
 ]}));
 const before=JSON.stringify(state);
 for(const [t,value] of [[trazaPresupuesto(state),109.99],[traceModel.trazaPresupuestoSemana(state,1),99.99]]){
  cuadra(t,value,"presupuesto de identidad y fecha",true);
  assert.match(t.provisional.join(" "),/identidad/);assert.match(t.provisional.join(" "),/fecha/);
  assert.ok(t.filas.flatMap(r=>r.hijos).some(h=>h.nota?.includes("Identidad por confirmar")&&h.href==null),"ambiguous edit target blocked");
  assert.equal(t.filas.flatMap(r=>r.hijos).filter(h=>h.href?.endsWith("#mov-102")).length,1,"valid id with bad date still links to repair");
 }
 cuadra(traceModel.trazaPresupuestoSemana(state,2),10,"unaffected week");
 assert.equal(JSON.stringify(state),before);
 console.log("PASS budget identity and date remain provisional with exact cents and no ambiguous edit");
}

{
 const state=leer(base({budgetLines:[linea(1,"fijo","Renta QA",100.01,18,{week:1}),linea("01","variable","Comida QA",20.02,null,{week:2}),linea(2,"variable","Gas QA",30.03,null,{week:3})],txns:[]}));
 const before=JSON.stringify(state);
 for(const [t,value] of [[trazaPresupuesto(state),150.06],[traceModel.trazaPresupuestoSemana(state,1),100.01],[traceModel.trazaPresupuestoSemana(state,2),20.02]]){
  cuadra(t,value,"budget identity aliases",true);assert.match(t.provisional.join(" "),/identidad/);
  assert.ok(t.filas.flatMap(r=>r.hijos).some(h=>h.nota?.includes("Identidad por confirmar")&&h.href==null));
 }
 cuadra(traceModel.trazaPresupuestoSemana(state,3),30.03,"valid unrelated plan line");
 assert.equal(JSON.stringify(state),before);
 console.log("PASS ambiguous budget line retains cents and no direct edit link");
}

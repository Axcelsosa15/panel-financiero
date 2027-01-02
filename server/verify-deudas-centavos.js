/** Deudas en centavos exactos (B9 / TD20) y sin «-$0» en pantalla. */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { encabezadoDeudas } from "../src/simple/deudasEncabezado.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { money, moneyWhole, pct } from "../src/format.js";
import { money as moneyDiario } from "../src/simple/simpleModel.js";

const today = new Date(2026, 11, 20);
const base = seedToModel(initialData(today));
const month = base.months[0];
const suma = (lista) => lista.reduce((total, n) => total + n, 0);

let casos = 0;
for (let i = 1; i <= 300; i += 1) {
  const n = 3 + (i % 5);
  const serie = (a, b, piso, tope) => Array.from({ length: n }, (_, j) => piso + ((i * a + j * b) % tope));
  // Todo en centavos enteros: el resultado esperado se calcula sin decimales.
  const saldo = serie(293, 1013, 20000, 90000), original = serie(157, 2111, 120000, 90000);
  const minimo = serie(71, 307, 2000, 9000), oferta = serie(89, 401, 1000, 9000);
  const pagado = serie(53, 211, 1, 1900), suelto = serie(37, 97, 1, 5000);
  const m = structuredClone(base);
  m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
  m.debts = saldo.map((_, j) => ({ id: j + 1, name: `Deuda ${j}`, currentBalance: saldo[j] / 100, originalBalance: original[j] / 100, minPayment: minimo[j] / 100, settlementOffer: oferta[j] / 100, inCollection: j % 2 ? "Sí" : "", apr: 0.2, dueDay: 10, sortOrder: j }));
  m.txns = pagado.map((c, j) => ({ id: j + 1, monthId: month.id, week: 1, section: "deuda", name: `Deuda ${j}`, amount: c / 100, date: "2026-12-04", accountId: 1, sortOrder: j }));
  // Dos pagos sueltos por deuda, para que también se sume dentro de cada fila.
  m.manualPayments = [...suelto, ...suelto].map((c, j) => ({ id: j + 1, debtName: `Deuda ${j % n}`, amount: c / 100, date: "2026-11-04" }));
  const { debts } = compute(m, today);
  const cobranza = (lista) => suma(lista.filter((_, j) => j % 2));
  assert.equal(debts.totalMin, suma(minimo) / 100, "mínimos");
  assert.equal(debts.totalOriginal, suma(original) / 100, "saldo original");
  assert.equal(debts.paymentThisMonth, suma(pagado) / 100, "pagado este mes");
  assert.equal(debts.totalPaid, (suma(pagado) + 2 * suma(suelto)) / 100, "pagado total");
  // «En cobranza» con lo que se debe tras los pagos ya anotados, la misma
  // cifra que el total de Pasivos y el patrimonio (PF-AUDIT-116).
  assert.equal(debts.collections.balance, cobranza(saldo.map((c, j) => c - pagado[j])) / 100, "en cobranza");
  assert.equal(debts.collections.balance, Math.round(debts.rows.filter((_, j) => j % 2).reduce((t, row) => t + Math.round(row.owedAfterPayments * 100), 0)) / 100, "en cobranza = suma de lo que se debe de esas filas");
  assert.equal(debts.collections.offers, cobranza(oferta) / 100, "ofertas");
  const atrasadas = debts.rows.filter((row) => row.overdue);
  assert.ok(atrasadas.length > 0, "el caso trae atrasos");
  assert.equal(debts.overdueTotal, suma(atrasadas.map((row) => Math.round(row.overdueAmount * 100))) / 100, "atrasado");
  for (const [j, row] of debts.rows.entries()) {
    assert.equal(row.totalPaid, (pagado[j] + 2 * suelto[j]) / 100);
    assert.equal(row.balanceAfter, (saldo[j] - pagado[j]) / 100);
  }
  casos += 1;
}

// Sin saldo no hay «después del pago»: no se inventa un cero.
const vacia = structuredClone(base);
vacia.debts = [{ id: 1, name: "Sin saldo", currentBalance: null, minPayment: null, sortOrder: 1 }];
assert.equal(compute(vacia, today).debts.rows[0].balanceAfter, null);
assert.equal(compute(vacia, today).debts.totalMin, 0);

// Pasivos solo suma mínimos de obligaciones con saldo positivo y nombre.
// La fila «todas» de la tabla conserva el mínimo general; los ratios y alertas
// (Movimientos, Detalle) ya no cuentan el mínimo de una deuda saldada
// (sprint I, AUD-002): una deuda pagada no es carga del mes.
const mixed = structuredClone(base);
mixed.txns = [{ id: 1, monthId: month.id, week: 1, section: "ingreso", name: "QA ingreso", amount: 1000, date: "2026-12-04", sortOrder: 1 }];
mixed.debts = [
  { id: 1, name: "Activa", currentBalance: 100.01, minPayment: 20.01, apr: 0, sortOrder: 1 },
  { id: 2, name: "Saldada", currentBalance: 0, minPayment: 50, apr: 0, sortOrder: 2 },
  { id: 3, name: "Sin saldo conocido", currentBalance: null, minPayment: 10.10, apr: 0, sortOrder: 3 },
  { id: 4, name: "Sin mínimo", currentBalance: 0.02, minPayment: null, apr: 0, sortOrder: 4 },
  { id: 5, name: null, currentBalance: 5, minPayment: 3, apr: 0, sortOrder: 5 },
];
const state = compute(mixed, today), header = encabezadoDeudas(state);
assert.equal(header.total, 100.03);
assert.equal(header.minimo, 20.01);
assert.equal(state.debts.activeTotalBalance, header.total, "saldo activo coincide con encabezado");
assert.equal(state.debts.activeTotalMin, header.minimo, "mínimo activo coincide con encabezado");
assert.equal(state.debts.totalMin, 83.11, "mínimo general conserva su contrato");
assert.equal(state.dashboard.totalMin, 33.11, "sin el mínimo de «Saldada»");
assert.equal(state.kpis.minVsAverageIncome, 33.11 / 1000, "ratio sin deudas saldadas; saldo desconocido sigue contando");
assert.ok(header.provisional);
assert.ok(header.saldosDesconocidos.includes("Sin saldo conocido"));
assert.ok(header.faltan.includes("Sin mínimo"));

const inactive = structuredClone(mixed);
inactive.debts = mixed.debts.filter(d => d.id === 2 || d.id === 3);
const noActive = compute(inactive, today), noActiveHeader = encabezadoDeudas(noActive);
assert.equal(noActive.debts.activeTotalBalance, 0);
assert.equal(noActive.debts.activeTotalMin, 0);
assert.equal(noActive.debts.totalMin, 60.10);
assert.equal(noActiveHeader.minimo, 0);
assert.ok(noActiveHeader.provisional, "saldo desconocido no se declara resuelto");

// 150 mezclas deterministas de saldos positivos, cero, desconocidos y filas
// sin nombre: el resultado esperado se calcula en enteros, no en floats.
for (let i = 1; i <= 150; i++) {
  const model = structuredClone(base);
  model.debts = Array.from({length: 8}, (_, j) => {
    const type = (i + j) % 4;
    return { id: j+1, name: type === 3 ? null : "QA "+j,
      currentBalance: type === 1 ? 0 : type === 2 ? null : (1 + (i*293+j*97)%12345)/100,
      minPayment: j%3 === 0 ? null : (1 + (i*79+j*31)%5000)/100,
      apr: 0, sortOrder: j+1 };
  });
  const active = model.debts.filter(d => d.name && d.currentBalance > 0);
  const expectedBalance = suma(active.map(d => Math.round(d.currentBalance*100)))/100;
  const expectedMin = suma(active.map(d => Math.round((d.minPayment??0)*100)))/100;
  const allMin = suma(model.debts.map(d => Math.round((d.minPayment??0)*100)))/100;
  const computed = compute(model, today);
  const h = encabezadoDeudas(computed);
  assert.equal(computed.debts.activeTotalBalance, expectedBalance);
  assert.equal(computed.debts.activeTotalMin, expectedMin);
  assert.equal(computed.debts.totalMin, allMin);
  assert.equal(h.total, expectedBalance);
  assert.equal(h.minimo, expectedMin);
}
console.log("PASS Pasivos: 150 mezclas exactas, mínimo del encabezado y base coherentes");

// El formateador de uso intensivo conserva la representación exacta de USD
// al reutilizar sus formatos comunes: signos, centavos, redondeo y vacíos.
assert.equal(money(Infinity), "—");
assert.equal(money(-Infinity), "—");
for (const digits of [undefined,0,1,2,3]) for(let i=-1000;i<=1000;i++){
  const value=i/137,places=digits??(Math.abs(value-Math.round(value))>0.001?2:0);
  const factor=10**places,rounded=(value<0?-1:1)*Math.floor(Math.abs(value)*factor+0.5+1e-8)/factor||0;
  const expected=rounded.toLocaleString("en-US",{style:"currency",currency:"USD",minimumFractionDigits:places,maximumFractionDigits:places});
  assert.equal(money(value,{digits}),expected);
  assert.equal(money(value,{digits,dashZero:true}),rounded===0?"—":expected);
}
console.log("PASS 20,010 representaciones del formateador USD sin cambios de centavos ni signo");

assert.equal(money(-4e-17), "$0");
assert.equal(money(-0.001), "$0");
assert.equal(moneyWhole(-0.4), "$0");
assert.equal(pct(-0.0001), "0.0%");
assert.equal(money(-0.5), "-$0.50");
assert.equal(moneyWhole(-0.6), "-$1");
assert.equal(moneyDiario(-4e-17), "$0", "modo diario");
assert.equal(moneyDiario(-0.01), "−$0.01");
assert.equal(moneyDiario(-21), "−$21");
console.log(`PASS deudas en centavos: ${casos} casos exactos; un cero nunca sale como «-$0»`);

// La UI no convierte un subtotal de atraso sin identificar en un $0 definitivo.
{
  const {actualMonth, actualTotal, actualPercent, recordedGap, overdueDisplay, interestMonthDisplay, ambiguousPaymentText, canAdjustManualOverdue} = await import("../src/debtPaymentDisplay.js");
  const row = {name:"QA", paymentThisMonth:20.01, totalPaid:50.01, percentPaid:.5,
    actualPaymentThisMonth:0.01, actualPaid:30.01, actualPercentPaid:.3};
  assert.equal(actualMonth(row),.01);
  assert.equal(actualTotal(row),30.01);
  assert.equal(actualPercent(row),.3);
  assert.equal(recordedGap(row,"month"),20);
  assert.equal(recordedGap(row),20);
  assert.equal(actualTotal({...row,actualPaid:null}),null,"null no cae a registrado");
  assert.equal(actualMonth({paymentThisMonth:12.34}),12.34,"estado anterior");
  assert.equal(overdueDisplay({overdueTotal:0,overdueUnknownCount:2}).value,"Por confirmar");
  assert.equal(overdueDisplay({overdueTotal:1.01,overdueUnknownCount:1}).value,"$1.01 conocidos");
  assert.equal(overdueDisplay({overdueTotal:300,overdueUnknownCount:0,rows:[{overdue:true,overdueAmount:300,overdueProvisional:true}]}).value,"Por confirmar");
  assert.equal(overdueDisplay({overdueTotal:425.01,overdueUnknownCount:0,rows:[{overdue:true,overdueAmount:300,overdueProvisional:true},{overdue:true,overdueAmount:125.01}]}).value,"$125.01 conocidos");
  assert.equal(overdueDisplay({overdueTotal:0,overdueUnknownCount:0,rows:[{overdue:false,overdueProvisional:true}]}).value,"Por confirmar");
  assert.equal(overdueDisplay({overdueTotal:0,overdueUnknownCount:0,previousCycleUnconfirmedCount:1,rows:[{overdue:false,overdueProvisional:true,previousCycleUnconfirmed:true}]}).unknown,1);
  assert.equal(overdueDisplay({overdueTotal:123.45,overdueUnknownCount:0,rows:[{overdue:true,overdueAmount:123.45,overdueEvidenceIssues:["manual"],overdueProvisional:false}]}).value,"$123.45");

  assert.equal(interestMonthDisplay({interestMonth:0,interestMonthMissing:2}),"Por confirmar");
  assert.equal(interestMonthDisplay({interestMonth:.01,interestMonthMissing:1}),"$0.01 conocidos · por confirmar");
  assert.equal(interestMonthDisplay({interestMonth:0,interestMonthMissing:0}),"$0");
  assert.match(ambiguousPaymentText({unallocatedPaid:50.01,unallocatedRecordedPaid:70.02}),/\$50\.01 efectivos y \$20\.01 registrados sin confirmar/);
  const state = {today:"2026-12-25",debts:{rows:[row]}};
  assert.equal(canAdjustManualOverdue(row,state,state.today),true);
  assert.equal(canAdjustManualOverdue(row,state,"2026-12-26"),false,"no se ajusta atraso por un pago futuro");
  assert.equal(canAdjustManualOverdue(row,{...state,debts:{rows:[row,{...row,id:2}]}},state.today),false,"no se reduce atraso del acreedor equivocado");
  assert.equal(canAdjustManualOverdue(row,state,"2026-02-30"),false);
  console.log("PASS interfaz: pagos efectivos, previstos, ambiguos y atraso no confirmado");
}

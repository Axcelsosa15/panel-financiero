// AUD-032 (bloque 2), decisión de Axcel del 31 de diciembre: pagan una deuda
// los movimientos de «Deuda» y de «Fijo» con su nombre (la cuota del carro
// anotada como gasto fijo); un gasto «variable» con el mismo nombre (la
// gasolina «Carro») ya no baja la deuda, y Pasivos avisa de él.
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const today = new Date(2026, 11, 20);
const m = structuredClone(seedToModel(initialData(today)));
const month = m.months[0];
m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
m.debts = [{ id: 1, name: "Carro", currentBalance: 5000, minPayment: 350, apr: 0.07, dueDay: 15, sortOrder: 1 }];
const txn = (id, section, amount, date) => ({ id, monthId: month.id, week: 1, section, name: "Carro", amount, date, accountId: 1, sortOrder: id });
m.txns = [txn(1, "fijo", 350, "2026-12-05"), txn(2, "variable", 40, "2026-12-06"), txn(3, "deuda", 100, "2026-12-07")];
const { debts } = compute(m, today);
const carro = debts.rows[0];

assert.equal(carro.totalPaid, 450, "cuota fija $350 + abono $100; la gasolina de $40 no cuenta");
assert.equal(carro.balanceAfter, 4550);
assert.deepEqual(debts.outsideSectionRisks, [{ name: "Carro", count: 1, amount: 40 }], "Pasivos avisa de la gasolina");

const soloFijo = structuredClone(m);
soloFijo.txns = [txn(1, "fijo", 350, "2026-12-05")];
const fijo = compute(soloFijo, today).debts;
assert.equal(fijo.rows[0].totalPaid, 350, "la cuota anotada como «fijo» sigue bajando la deuda");
assert.deepEqual(fijo.outsideSectionRisks, []);

console.log("PASS bloque 2 pago de deuda: «Deuda» y «Fijo» cuentan, «variable» no y se avisa");

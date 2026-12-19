/**
 * Importar JSON no deja entrar datos que traban la nube o rompen totales.
 * - Ids repetidos: Supabase los rechaza y la sincronización quedaba trabada.
 * - Montos en texto, semana 9, sección inventada, 31 de febrero, mes o cuenta
 *   que no existen: antes entraban tal cual.
 * - El total del mes suma números aunque llegue un monto en texto.
 */
import assert from "node:assert/strict";
import { normalizeImportModel } from "./importModel.js";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const today = new Date(2026, 11, 18);
const model = seedToModel(initialData(today));
const month = model.months.find((m) => m.year === 2026 && m.month === 12);
model.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 100, sortOrder: 1 }];
const txn = (over) => ({ id: 1, monthId: month.id, week: 3, section: "variable", name: "Comida", amount: 30, date: "2026-12-15", accountId: 1, ...over });
const withTxns = (...txns) => ({ ...structuredClone(model), txns });

const rejects = (label, data, pattern) => {
  assert.throws(() => normalizeImportModel(data), pattern, label);
  console.log(`ok  rechaza ${label}`);
};

rejects("ids repetidos", withTxns(txn({ id: 1 }), txn({ id: 1, name: "Gas" })), /mismo id/);
rejects("monto que no es número", withTxns(txn({ amount: "12abc" })), /monto no válido/);
rejects("semana 9", withTxns(txn({ week: 9 })), /semana/);
rejects("sección inventada", withTxns(txn({ section: "xx" })), /sección no válida/);
rejects("31 de febrero", withTxns(txn({ date: "2026-02-31" })), /fecha no válida/);
rejects("mes que no existe", withTxns(txn({ monthId: 77777 })), /mes no está/);
rejects("cuenta que no existe", withTxns(txn({ accountId: 424242 })), /cuenta no está/);
rejects("saldo de cuenta en texto", { ...withTxns(), accounts: [{ id: 1, name: "B", openingBalance: "abc" }] }, /monto no válido/);

{
  const out = normalizeImportModel(withTxns(txn({ id: 1, amount: "12" }), txn({ id: 2, amount: "1,234.50" }), txn({ id: 3, amount: null, date: null })));
  assert.deepEqual(out.txns.map((t) => t.amount), [12, 1234.5, null]);
  console.log("ok  montos con número en texto se guardan como número");
}

{
  const exported = JSON.parse(JSON.stringify(withTxns(txn({ id: 1 }), txn({ id: 2, section: "ingreso", amount: 500 }))));
  const back = normalizeImportModel(exported);
  assert.equal(back.txns.length, 2);
  console.log("ok  un JSON sano entra igual que antes");
}

{
  // Aunque un monto en texto llegue por otro lado (otro aparato), el total del mes suma números.
  const raw = withTxns(txn({ id: 1, amount: 30 }), txn({ id: 2, amount: "12" }));
  const state = compute(raw, today);
  const row = state.ledger.find((r) => r.month?.id === month.id);
  assert.equal(row.variable, 30, "el texto no se pega al total");
  assert.equal(typeof row.spent, "number");
  console.log("ok  el total del mes no pega textos");
}

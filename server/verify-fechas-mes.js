/**
 * Fechas dentro de su mes y bajas en grupo con transferencias (navegador).
 *
 * 1) Un movimiento no puede tomar una fecha de otro mes: antes «0002-12-10» o
 *    «2027-03-05» se guardaban y el movimiento seguía contando en diciembre.
 * 2) Quitar varios con las dos patas de una transferencia seleccionadas ya no
 *    da «No encontré ese movimiento»: deletableIds deja una pata por grupo.
 * El mismo cálculo en Node lo fija server/verify-api-guards.js.
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
const { deletableIds } = await import("../src/ledgerFilter.js");
const { assertDateInMonth } = await import("./validation.js");

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}
const pad = (n) => String(n).padStart(2, "0");
const allTxns = (state) => state.ledger.flatMap((week) => week.transactions || []);

await check("assertDateInMonth deja pasar el mes y sin fecha", () => {
  const fail = (message) => { throw new Error(message); };
  assertDateInMonth("2026-12-01", { year: 2026, month: 12 }, fail);
  assertDateInMonth("2026-12-31", { year: 2026, month: 12 }, fail);
  assertDateInMonth(null, { year: 2026, month: 12 }, fail);
  assert.throws(() => assertDateInMonth("2026-11-30", { year: 2026, month: 12 }, fail), /diciembre 2026/);
  assert.throws(() => assertDateInMonth("0002-12-10", { year: 2026, month: 12 }, fail), /diciembre 2026/);
});

let state = await clientApi.state();
const month = state.activeMonth;
const inMonth = `${month.year}-${pad(month.month)}-10`;

await check("editar la fecha a otro mes se rechaza y no cambia nada", async () => {
  state = await clientApi.createTxn({ monthId: month.id, week: 2, section: "variable", name: "Fecha guard", amount: 12, date: inMonth });
  const txn = allTxns(state).find((t) => t.name === "Fecha guard");
  for (const bad of [`0002-${pad(month.month)}-10`, `${month.year + 1}-03-05`, `${month.year}-${pad(month.month === 1 ? 2 : month.month - 1)}-15`]) {
    await assert.rejects(async () => clientApi.patchTxn(txn.id, { date: bad }), bad.startsWith("0002-") ? /Fecha no válida/ : /tiene que ser de/, bad);
  }
  const after = allTxns(await clientApi.state()).find((t) => t.id === txn.id);
  assert.equal(after.date, inMonth);
  const moved = await clientApi.patchTxn(txn.id, { date: `${month.year}-${pad(month.month)}-20` });
  assert.equal(allTxns(moved).find((t) => t.id === txn.id).week, 3, "dentro del mes sí se mueve de semana");
});

await check("crear un movimiento con fecha de otro mes se rechaza", async () => {
  await assert.rejects(
    async () => clientApi.createTxn({ monthId: month.id, week: 1, section: "variable", name: "Fuera", amount: 1, date: `${month.year + 1}-01-02` }),
    /tiene que ser de/,
  );
});

await check("transferencia: fecha fuera del mes se rechaza en las dos patas", async () => {
  state = await clientApi.createAccount({ name: "Banco A", kind: "banco" });
  state = await clientApi.createAccount({ name: "Banco B", kind: "banco" });
  const [a, b] = state.accounts.rows;
  await assert.rejects(
    async () => clientApi.createTransfer({ fromAccountId: a.id, toAccountId: b.id, amount: 20, monthId: month.id, date: `${month.year + 1}-01-02` }),
    /tiene que ser de/,
  );
  state = await clientApi.createTransfer({ fromAccountId: a.id, toAccountId: b.id, amount: 20, monthId: month.id, date: inMonth });
  const leg = allTxns(state).find((t) => t.transferGroupId != null);
  await assert.rejects(async () => clientApi.patchTxn(leg.id, { date: `0002-${pad(month.month)}-10` }), /Fecha no válida/);
});

await check("quitar varios con las dos patas de una transferencia no da error", async () => {
  state = await clientApi.state();
  const txns = allTxns(state);
  const legs = txns.filter((t) => t.transferGroupId != null).map((t) => t.id);
  const other = txns.find((t) => t.name === "Fecha guard").id;
  const selected = [...legs, other];
  const ids = deletableIds(selected, txns);
  assert.equal(ids.length, 2, "una pata por transferencia más el movimiento suelto");
  clientApi.beginUndoGroup("varios");
  for (const id of ids) await clientApi.deleteTxn(id);
  clientApi.beginUndoGroup(null);
  const left = allTxns(await clientApi.state());
  assert.equal(left.filter((t) => selected.includes(t.id)).length, 0, "todo lo seleccionado se quitó");
  assert.equal((await clientApi.state()).undo.count, 2, "un solo deshacer para el gesto");
});

await check("deletableIds sin transferencias devuelve lo mismo", () => {
  assert.deepEqual(deletableIds([3, 1, 2], [{ id: 1 }, { id: 2 }, { id: 3 }]), [3, 1, 2]);
});

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-fechas-mes: ok");

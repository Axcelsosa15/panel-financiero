/**
 * Recurrentes y plantillas: cambio de mes, día 31 en meses cortos,
 * cadencia quincenal, borrador sin confirmar y round-trip JSON.
 * Golden de la semilla: total pagado $745, libre de deudas Jul-2029.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute } from "./finance.js";
import { openDb, loadModel, replaceModel } from "./db.js";
import { normalizeImportModel } from "./importModel.js";
import {
  addRecurring,
  confirmDraft,
  occurrencesInMonth,
  proposeDrafts,
  skipDraft,
  removeRecurring,
} from "./recurring.js";
import { mergeModels } from "../src/sync/merge.js";
import { migrateModel, seedToModel, renameUses } from "../src/clientModel.js";
import { initialData } from "./initial.js";

const today = new Date(2026, 11, 16);
const dbFile = path.join(os.tmpdir(), `panel-recurring-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
const db = openDb(dbFile);
const seed = loadModel(db);
const golden = compute(seed, today);
assert.equal(golden.debts.totalPaid, 745, "semilla: total pagado");
assert.equal(golden.simulator.freeLabel, "Jul-2029", "semilla: libre de deudas");
console.log("ok  la semilla sigue en $745 y Jul-2029");

assert.deepEqual(normalizeImportModel(seed).recurring, [], "un respaldo viejo entra sin recurrentes");
assert.deepEqual(normalizeImportModel(seed).recurringDrafts, [], "un respaldo viejo entra sin borradores");
const migrated = migrateModel(seedToModel(initialData()));
assert.deepEqual(migrated.recurring, []);
assert.deepEqual(migrated.recurringDrafts, []);
console.log("ok  respaldos y hogares viejos aceptan las listas nuevas vacías");

const monthly = {
  id: 1, kind: "recurring", cadence: "monthly", name: "Renta", amount: 900,
  section: "fijo", category: "Renta", startDate: "2026-01-31", dayOfMonth: 31, active: true,
};
assert.deepEqual(occurrencesInMonth(monthly, 2026, 1), ["2026-01-31"]);
assert.deepEqual(occurrencesInMonth(monthly, 2026, 2), ["2026-02-28"], "día 31 en febrero cae el 28");
assert.deepEqual(occurrencesInMonth(monthly, 2028, 2), ["2028-02-29"], "día 31 en febrero bisiesto cae el 29");
assert.deepEqual(occurrencesInMonth(monthly, 2026, 4), ["2026-04-30"], "día 31 en abril cae el 30");
console.log("ok  el día 31 se ajusta en meses cortos");

const biweekly = {
  id: 2, kind: "recurring", cadence: "biweekly", name: "Sueldo", amount: 1200,
  section: "ingreso", category: "Sueldo", startDate: "2026-01-02", active: true,
};
assert.deepEqual(occurrencesInMonth(biweekly, 2026, 1), ["2026-01-02", "2026-01-16", "2026-01-30"]);
assert.deepEqual(occurrencesInMonth(biweekly, 2026, 2), ["2026-02-13", "2026-02-27"]);
console.log("ok  la recurrencia quincenal cruza el cambio de mes");

const weekly = {
  id: 3, kind: "recurring", cadence: "weekly", name: "Bus", amount: 20,
  section: "variable", category: "Transporte", startDate: "2026-01-28", active: true,
};
assert.deepEqual(occurrencesInMonth(weekly, 2026, 2), ["2026-02-04", "2026-02-11", "2026-02-18", "2026-02-25"]);
console.log("ok  la recurrencia semanal sigue al cambiar de mes");

function fixture() {
  const model = structuredClone(seed);
  model.recurring = [];
  model.recurringDrafts = [];
  const plan = model.months.filter((month) => month.kind === "plan").sort((a, b) => (a.year - b.year) || (a.month - b.month));
  return { model, jan: plan[0], feb: plan[1] };
}

{
  const { model, jan, feb } = fixture();
  assert.ok(jan, "hace falta un mes de plan");
  model.recurring = addRecurring([], {
    kind: "recurring", cadence: "monthly", name: "Renta", amount: 900,
    section: "fijo", category: "Renta", startDate: `${jan.year}-${String(jan.month).padStart(2, "0")}-28`,
  });
  const before = compute(model, today);
  const createdJan = proposeDrafts(model, jan.id);
  assert.ok(createdJan >= 1, "el mes abierto propone la renta");
  if (feb) {
    const createdFeb = proposeDrafts(model, feb.id);
    assert.ok(createdFeb >= 1, "el mes siguiente también propone");
    const febDraft = model.recurringDrafts.find((draft) => draft.monthId === feb.id);
    assert.equal(febDraft.date, `${feb.year}-${String(feb.month).padStart(2, "0")}-28`);
    assert.equal(febDraft.status, "pending");
  }
  const afterPropose = compute(model, today);
  assert.equal(afterPropose.debts.totalPaid, before.debts.totalPaid);
  assert.equal(afterPropose.simulator.freeLabel, before.simulator.freeLabel);
  const janLedger = afterPropose.ledger.find((row) => row.month.id === jan.id);
  const beforeLedger = before.ledger.find((row) => row.month.id === jan.id);
  assert.equal(janLedger?.fijo ?? 0, beforeLedger?.fijo ?? 0, "un borrador sin confirmar no cambia el total del mes");
  assert.equal(model.txns.length, seed.txns.length, "proponer no crea movimientos");
  const recorded = fixture();
  recorded.model.recurring = addRecurring([], {
    kind: "recurring", cadence: "monthly", name: "Renta", amount: 900,
    section: "fijo", category: "Renta", startDate: `${recorded.jan.year}-${String(recorded.jan.month).padStart(2, "0")}-28`,
  });
  recorded.model.txns = [...recorded.model.txns, {
    id: 999001, monthId: recorded.jan.id, week: 4, section: "fijo", name: "Renta",
    amount: 900, date: `${recorded.jan.year}-${String(recorded.jan.month).padStart(2, "0")}-28`,
  }];
  assert.equal(proposeDrafts(recorded.model, recorded.jan.id), 0, "si el movimiento ya está anotado, no se propone otra vez");
  console.log("ok  al abrir el mes salen borradores y ningún total cambia");

  const draft = model.recurringDrafts.find((row) => row.monthId === jan.id && row.status === "pending");
  const txn = confirmDraft(model, draft.id);
  assert.equal(txn.amount, 900);
  assert.equal(model.recurringDrafts.find((row) => row.id === draft.id).status, "confirmed");
  const afterConfirm = compute(model, today);
  const confirmedLedger = afterConfirm.ledger.find((row) => row.month.id === jan.id);
  assert.ok((confirmedLedger?.fijo ?? 0) >= (beforeLedger?.fijo ?? 0) + 900 - 0.001, "al confirmar sí entra al total");
  console.log("ok  confirmar el borrador crea el movimiento real");

  if (feb) {
    const febDraft = model.recurringDrafts.find((row) => row.monthId === feb.id && row.status === "pending");
    skipDraft(model, febDraft.id);
    const afterSkip = compute(model, today);
    assert.equal(afterSkip.ledger.find((row) => row.month.id === feb.id)?.fijo ?? 0, before.ledger.find((row) => row.month.id === feb.id)?.fijo ?? 0);
    console.log("ok  saltar un borrador tampoco mueve los totales");
  }
}

{
  const { model, jan } = fixture();
  model.recurring = addRecurring(addRecurring([], {
    kind: "template", name: "Gasolina", amount: 40, section: "variable", category: "Gasolina", startDate: "2026-01-10",
  }), {
    kind: "recurring", cadence: "biweekly", name: "Sueldo", amount: 1200,
    section: "ingreso", category: "Sueldo", startDate: `${jan.year}-${String(jan.month).padStart(2, "0")}-02`,
  });
  proposeDrafts(model, jan.id);
  const exported = structuredClone(model);
  const imported = normalizeImportModel(exported);
  assert.equal(imported.recurring.length, 2);
  assert.equal(imported.recurring[0].name, "Gasolina");
  assert.equal(imported.recurring[1].cadence, "biweekly");
  assert.ok(imported.recurringDrafts.length >= 1);
  replaceModel(db, imported);
  const roundTrip = loadModel(db);
  assert.equal(roundTrip.recurring.length, 2, "SQLite conserva las recurrencias");
  assert.equal(roundTrip.recurringDrafts.length, imported.recurringDrafts.length);
  const again = normalizeImportModel(roundTrip);
  assert.equal(again.recurring.length, 2);
  const after = compute(roundTrip, today);
  assert.equal(after.debts.totalPaid, 745);
  console.log("ok  exportar e importar JSON conserva las recurrencias");
}

{
  const base = { household: { name: "Casa" }, settings: {}, txns: [], recurring: [], recurringDrafts: [] };
  const local = structuredClone(base);
  local.recurring.push({ id: 1, kind: "template", name: "Café", amount: 4, creationId: "a".repeat(32) });
  const remote = structuredClone(base);
  remote.recurring.push({ id: 2, kind: "recurring", name: "Renta", amount: 900, cadence: "monthly", creationId: "b".repeat(32) });
  const merged = mergeModels(base, local, remote);
  assert.deepEqual(merged.recurring.map((row) => row.name).sort(), ["Café", "Renta"]);
  console.log("ok  la unión conserva recurrentes de cada aparato");
}

{
  const { model, jan } = fixture();
  const date = `${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
  model.recurring = addRecurring([], { kind:"recurring", cadence:"monthly", name:"Cargo único QA", category:"Cargo único QA", section:"variable", amount:42, startDate:date });
  const base = structuredClone(model), local = structuredClone(model), remote = structuredClone(model);
  proposeDrafts(local, jan.id); proposeDrafts(remote, jan.id);
  const first = confirmDraft(local, local.recurringDrafts[0].id);
  // Otro movimiento creado antes en el segundo aparato cambia los IDs numéricos.
  remote.txns.push({...first, id:first.id, name:"Otro movimiento QA", amount:7, creationId:"f".repeat(32)});
  const second = confirmDraft(remote, remote.recurringDrafts[0].id);
  assert.notEqual(first.id, second.id);
  assert.equal(first.creationId, second.creationId);
  const merged = mergeModels(base, local, remote);
  assert.equal(merged.txns.filter(row=>row.name==="Cargo único QA").length, 1);
  assert.equal(merged.txns.filter(row=>row.name==="Otro movimiento QA").length, 1);
  assert.equal(merged.recurringDrafts.length,1);
  assert.equal(merged.txns.find(t=>t.id===merged.recurringDrafts[0].txnId).name,"Cargo único QA");
  // El movimiento real sobrevive al borrar la regla; su JSON sigue siendo importable.
  merged.recurring = removeRecurring(merged.recurring, merged.recurring[0].id);
  merged.recurringDrafts = merged.recurringDrafts.filter(d=>d.recurringId!==model.recurring[0].id);
  assert.equal(normalizeImportModel(merged).txns.filter(t=>t.name==="Cargo único QA").length, 1);
  console.log("ok  confirmación concurrente: una sola transacción y enlace correcto; backup tras borrar regla");
}
{
  const { model, jan } = fixture();
  const date = `${jan.year}-${String(jan.month).padStart(2,"0")}-08`;
  model.recurring = addRecurring([], {kind:"recurring", cadence:"monthly", name:"Antes QA", category:"Antes QA", section:"deuda", amount:10, startDate:date});
  proposeDrafts(model,jan.id);
  renameUses(model,"Antes QA","Después QA");
  assert.equal(model.recurring[0].category,"Después QA");
  assert.equal(confirmDraft(model,model.recurringDrafts[0].id).name,"Después QA");
  console.log("ok  renombrar conserva la relación al confirmar");
}

replaceModel(db, seed);
const restored = compute(loadModel(db), today);
assert.equal(restored.debts.totalPaid, 745);
assert.equal(restored.simulator.freeLabel, "Jul-2029");
fs.rmSync(dbFile, { force: true });
console.log("PASS recurring");

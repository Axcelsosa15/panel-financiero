/**
 * Unión entre aparatos e Importar: casos que antes perdían o duplicaban datos.
 * - Cierre del mismo día en dos aparatos: quedaba duplicado.
 * - Cuentas de inversión creadas con el mismo id: sus inversiones apuntaban a la otra.
 * - Historial de cambios de cuotas cambiado en los dos lados: se perdía un lado.
 * - Importar perdía el historial de cuotas y los ajustes que no conocía.
 */
import assert from "node:assert/strict";
import { mergeModels } from "../src/sync/merge.js";
import { normalizeImportModel } from "./importModel.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const shared = { household: {}, settings: {}, journal: [], investmentAccounts: [], investments: [], investmentGoals: [], cycleHistory: [{ at: "2026-12-01T00:00:00Z", source: "deuda", id: 1 }] };
const copy = () => structuredClone(shared);

{
  const phone = copy(); phone.journal = [{ id: 1797000000001, date: "2026-12-18", mood: "planeado", note: "móvil" }];
  const laptop = copy(); laptop.journal = [{ id: 1797000000999, date: "2026-12-18", mood: "impulsivo", note: "compu" }];
  const merged = mergeModels(shared, laptop, phone);
  assert.equal(merged.journal.length, 1, "un cierre por día");
  assert.equal(merged.journal[0].note, "compu", "gana el de este aparato");
  console.log("ok  cierre del mismo día en dos aparatos queda uno");
}
{
  const mine = copy(); mine.investmentAccounts = [{ id: 7, name: "Robinhood" }]; mine.investments = [{ id: 1, name: "VOO", investmentAccountId: 7 }];
  const theirs = copy(); theirs.investmentAccounts = [{ id: 7, name: "Webull" }]; theirs.investments = [{ id: 2, name: "QQQ", investmentAccountId: 7 }];
  theirs.investmentGoals = [{ id: 3, name: "Meta", investmentAccountId: 7 }];
  const merged = mergeModels(shared, mine, theirs);
  const webull = merged.investmentAccounts.find((a) => a.name === "Webull");
  assert.notEqual(webull.id, 7);
  assert.equal(merged.investments.find((i) => i.name === "QQQ").investmentAccountId, webull.id, "QQQ sigue en Webull");
  assert.equal(merged.investments.find((i) => i.name === "VOO").investmentAccountId, 7);
  assert.equal(merged.investmentGoals[0].investmentAccountId, webull.id);
  console.log("ok  cuentas de inversión con el mismo id no se cruzan");
}
{
  const mine = copy(); mine.cycleHistory = [{ at: "2026-12-10T00:00:00Z", source: "deuda", id: 2 }, ...shared.cycleHistory];
  const theirs = copy(); theirs.cycleHistory = [{ at: "2026-12-12T00:00:00Z", source: "fijo", id: 4 }, ...shared.cycleHistory];
  const merged = mergeModels(shared, mine, theirs);
  assert.deepEqual(merged.cycleHistory.map((e) => e.at), ["2026-12-12T00:00:00Z", "2026-12-10T00:00:00Z", "2026-12-01T00:00:00Z"]);
  const onlyMine = mergeModels(shared, mine, copy());
  assert.equal(onlyMine.cycleHistory.length, 2, "si cambió un solo lado, queda ese lado");
  console.log("ok  historial de cuotas de los dos aparatos se junta");
}
{
  const model = seedToModel(initialData(new Date(2026, 11, 18)));
  model.cycleHistory = [{ source: "deuda", id: 1, month: "Dic", at: "2026-12-18T00:00:00Z", before: null, after: null }];
  model.settings.algoNuevo = { x: 1 };
  const back = normalizeImportModel(JSON.parse(JSON.stringify(model)));
  assert.deepEqual(back.cycleHistory, model.cycleHistory);
  assert.deepEqual(back.settings.algoNuevo, { x: 1 });
  assert.equal(back.settings.strategy, model.settings.strategy);
  console.log("ok  Importar conserva el historial de cuotas y los ajustes nuevos");
}

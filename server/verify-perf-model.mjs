import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

/** Modelo pesado compartido por las suites de rendimiento: mes plan con N filas. */
export function heavyModel(rows) {
  const model = seedToModel(initialData());
  const month = model.months.find((entry) => entry.kind === "plan") || model.months[0];
  let nextId = 1 + model.txns.reduce((top, txn) => Math.max(top, txn.id), 0);
  for (let i = 0; i < rows; i += 1) {
    model.txns.push({
      id: nextId++,
      monthId: month.id,
      week: (i % 4) + 1,
      section: i % 3 === 0 ? "fijo" : "variable",
      name: `Carga ${i}`,
      date: `${month.year}-${String(month.month).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
      amount: 10 + (i % 90),
      notes: null,
      paid: null,
      method: null,
      sortOrder: i,
      accountId: null,
      transferGroupId: null,
      transferLeg: null,
    });
  }
  return model;
}

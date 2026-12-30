/**
 * Sprint I (30 dic 2026) · AUD-043 (PF-AUDIT-042): «Ocultar durante 24 horas»
 * y «Leído» ya no se pierden a medianoche en Cobro, Semana y Liquidez cuando
 * el aviso dice lo mismo. La huella del aviso ya no lleva la fecha de hoy ni
 * los días que faltan, que cambian solos cada día. Un cambio real (otro
 * monto, otra fecha) sí la cambia. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { buildNoticeCatalog, createNoticeStore, noticeForSignal } from "../src/noticeCenter.js";

const modelo = () => {
  const model = seedToModel(initialData(new Date(2026, 11, 16, 12)));
  model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 500, sortOrder: 1 }];
  model.budgetLines = [{ id: 1, name: "Obligación QA", group: "fijo", monthlyAmount: 600, dueDay: 22, sortOrder: 1 }];
  model.plans = [];
  model.settings.paycheck = { net: 500, hourlyNet: 0, essentials: 0, weekly: 0, floor: 0 };
  return model;
};
const cobro = (model, dia) => buildNoticeCatalog(compute(model, new Date(2026, 11, dia, 23))).find((n) => n.id === "signal:payday");

const hoy = cobro(modelo(), 16), manana = cobro(modelo(), 17);
assert.equal(hoy.detail, manana.detail, "el aviso de Cobro dice lo mismo el 16 y el 17");
assert.equal(hoy.revision, manana.revision, "y es el mismo aviso");
const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const store = createNoticeStore({ local: memoria(), session: memoria(), scope: "medianoche-QA" });
assert.equal(store.hide(hoy, "day"), true, "se oculta a las 11 PM");
store.reconcile([manana]);
assert.equal(store.visibility(manana).hidden, true, "a medianoche sigue oculto");
// Un cambio real sí lo vuelve a mostrar.
const otro = modelo(); otro.budgetLines[0].monthlyAmount = 650;
const cambiado = cobro(otro, 17);
assert.notEqual(cambiado.revision, hoy.revision, "otro monto es otro aviso");
assert.equal(store.visibility(cambiado).hidden, false);

// Semana y Liquidez: la misma señal y el mismo estado salvo el día dan la misma huella.
const estado = (dia) => ({ ...compute(modelo(), new Date(2026, 11, 16, 12)), today: `2026-12-${dia}` });
for (const id of ["semana", "liquidez"]) {
  const senal = { id, level: "caution", label: "QA " + id, value: "$600", status: "Pago el 22 dic", items: [], links: [] };
  const a = noticeForSignal(senal, estado(16)), b = noticeForSignal(senal, estado(17));
  assert.equal(a.revision, b.revision, `${id}: el cambio de día solo no cambia el aviso`);
  assert.notEqual(noticeForSignal({ ...senal, status: "Pago el 23 dic" }, estado(17)).revision, a.revision, `${id}: otro texto sí`);
}
console.log("PASS sprint1 avisos a medianoche: Cobro, Semana y Liquidez siguen ocultos si dicen lo mismo");

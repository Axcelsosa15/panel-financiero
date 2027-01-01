/**
 * PF-AUDIT-042 (parte que quedaba): el aviso de Liquidez con el mínimo
 * proyectado en el día de hoy decía «… el 16 dic» y a medianoche «… el 17
 * dic». Era el mismo aviso, pero la huella cambiaba y se perdían «Ocultar
 * 24 h» y «Leído». Ahora dice «hoy», y solo un cambio real lo vuelve a sacar.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { noticeForSignal } from "../src/noticeCenter.js";
import { liquidez14 } from "../src/simple/senales.js";

const modelo = (saldo = 500) => {
  const model = seedToModel(initialData(new Date(2026, 11, 16, 12)));
  model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: saldo, sortOrder: 1 }];
  model.budgetLines = [];
  model.plans = [];
  model.txns = [];
  model.debts = [];
  model.settings.paycheck = { net: 0, hourlyNet: 0, essentials: 0, weekly: 0, floor: 1000 };
  return model;
};
const aviso = (model, dia) => {
  const state = compute(model, new Date(2026, 11, dia, dia === 16 ? 23 : 0, 30));
  const signal = liquidez14(state, { floor: 1000 });
  return { signal, notice: noticeForSignal(signal, state) };
};

const antes = aviso(modelo(), 16), despues = aviso(modelo(), 17);
assert.ok(antes.notice, "con saldo bajo el mínimo protegido hay aviso");
assert.match(antes.signal.status, /Mínimo proyectado: \$500(\.00)? hoy/);
assert.equal(antes.signal.status, despues.signal.status, "11 PM y 12:30 AM dicen lo mismo");
assert.equal(antes.notice.revision, despues.notice.revision, "y es el mismo aviso");

const otro = aviso(modelo(450), 17);
assert.notEqual(otro.notice.revision, antes.notice.revision, "otro saldo es otro aviso");

console.log("PASS PF-AUDIT-042: Liquidez no vuelve a medianoche con el mismo aviso");

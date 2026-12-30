/**
 * Fase 1 · PF-AUDIT-005: anotar un ahorro desde el banco baja el patrimonio
 * neto, porque el banco baja y el saldo de Ahorros es un número escrito a mano.
 * La cifra no se toca (sumarlo solo contaría doble cuando reescribas el saldo):
 * el ahorro anotado que todavía no figura en Ahorros se cuenta, sale como aviso
 * en el patrimonio y desaparece al guardar el saldo del ahorro.
 * Datos inventados; no toca datos reales.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { normalizeImportModel } from "./importModel.js";
import { patrimonialSummary } from "../src/master/patrimonialSummary.js";
import { trazaPatrimonio, calidadPatrimonioDetalle } from "../src/trazaCuentas.js";

const hoy = new Date(2026, 11, 20);
const HEX = (n) => String(n).repeat(32).slice(0, 32);

function hogar(txns, savings = [{ id: 1, creationId: HEX("a"), name: "HYSA", balance: 5000, apr: null, notes: null, sortOrder: 1 }]) {
  return {
    household: { id: 1, name: "QA" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
    months: [
      { id: 1, year: 2026, month: 11, kind: "plan", label: "Nov-2026", sortOrder: 1 },
      { id: 2, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 2 },
    ],
    accounts: [
      { id: 1, kind: "banco", name: "Banco QA", openingBalance: 2000, sortOrder: 1 },
      { id: 2, kind: "tarjeta", name: "Visa QA", openingBalance: 0, sortOrder: 2 },
    ],
    budgetLines: [], debts: [], debtPayments: [], manualPayments: [], categories: [], plans: [],
    savings,
    txns,
  };
}
const ahorro = (id, amount, date, extra = {}) => ({ id, creationId: HEX(id), monthId: date.startsWith("2026-11") ? 1 : 2, week: 2, section: "ahorro", name: "HYSA", amount, date, accountId: 1, sortOrder: id, ...extra });

// 1. El caso del informe: Banco $2,000, HYSA $5,000 y un ahorro de $500 desde el banco.
{
  const state = compute(hogar([ahorro(1, 500, "2026-12-10")]), hoy);
  assert.equal(state.balance.liquidToday, 1500, "el banco baja $500, como antes");
  assert.equal(state.balance.netWorthToday, 6500, "la cifra no se adivina: sigue siendo banco + ahorros escritos");
  assert.deepEqual(state.savings.pendingLedger, { count: 1, amount: 500, sinFirma: true }, "se cuenta el ahorro anotado que no figura en Ahorros");
  const resumen = patrimonialSummary(state);
  const aviso = resumen.warnings.find((w) => w[2] === "/equity#ahorros");
  assert.ok(aviso, "el resumen del patrimonio avisa");
  assert.equal(aviso[0], 1);
  const motivos = calidadPatrimonioDetalle(state).capital.join(" | ");
  assert.match(motivos, /\$500\.00 de ahorro anotado/, "el motivo dice el monto");
  const traza = trazaPatrimonio(state);
  assert.ok(JSON.stringify(traza).includes("$500.00 de ahorro anotado"), "la hoja del patrimonio no da el visto bueno");
  console.log("ok  ahorro de $500 desde el banco: patrimonio con aviso de $500.00");
}

// 2. Sin ahorros anotados no hay aviso; tampoco por lo que no mueve una cuenta líquida.
{
  const limpio = compute(hogar([]), hoy);
  assert.deepEqual(limpio.savings.pendingLedger, { count: 0, amount: 0, sinFirma: true });
  assert.equal(patrimonialSummary(limpio).warnings.length, 0);
  assert.equal(calidadPatrimonioDetalle(limpio).capital.length, 0);
  const otros = compute(hogar([
    ahorro(2, 80, "2026-12-11", { accountId: 2 }), // en la tarjeta es un abono, no sale del banco
    ahorro(3, 90, "2026-12-12", { accountId: null }), // sin cuenta no mueve ningún saldo
    ahorro(4, 70, "2026-12-28"), // con fecha futura no cuenta hoy
    ahorro(5, 60, "2026-11-15"), // sin firma solo se mira el mes en curso
    { ...ahorro(6, 40, "2026-12-13"), section: "variable" },
  ]), hoy);
  assert.equal(otros.savings.pendingLedger.count, 0, JSON.stringify(otros.savings.pendingLedger));
  console.log("ok  sin aviso para tarjeta, sin cuenta, futuro, meses viejos sin firma u otras secciones");
}

// 3. Guardar el saldo del ahorro firma lo anotado: el aviso se va; lo que llega después vuelve a avisar.
const memoria = new Map();
globalThis.localStorage = { getItem: (k) => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)), removeItem: (k) => memoria.delete(k) };
const { clientApi } = await import("../src/clientStore.js");
{
  await clientApi.importModel(hogar([ahorro(1, 500, "2026-12-10"), ahorro(4, 70, "2099-12-28")]), { replace: true });
  await clientApi.patchSaving(1, { balance: 5500 });
  let model = clientApi.exportModel();
  const fila = model.savings.find((row) => row.id === 1);
  assert.deepEqual(fila.balanceTxnKeys, [`${HEX(1)}:50000`], "la firma guarda lo anotado hasta hoy (con su monto), no lo futuro");
  let state = compute(model, hoy);
  assert.equal(state.balance.netWorthToday, 7000, "el saldo reescrito ya incluye los $500");
  assert.deepEqual(state.savings.pendingLedger, { count: 0, amount: 0, sinFirma: false });
  assert.equal(patrimonialSummary(state).warnings.length, 0, "sin aviso después de actualizar el saldo");

  // «Ya está en el saldo»: guardar el mismo saldo también firma.
  await clientApi.createTxn({ monthId: 2, week: 3, section: "ahorro", name: "HYSA", amount: 200, date: "2026-12-15", accountId: 1 });
  model = clientApi.exportModel();
  state = compute(model, hoy);
  assert.deepEqual(state.savings.pendingLedger, { count: 1, amount: 200, sinFirma: false }, "lo anotado después de la firma avisa");
  await clientApi.patchSaving(1, { balance: 5500 });
  state = compute(clientApi.exportModel(), hoy);
  assert.equal(state.savings.pendingLedger.count, 0, "guardar el mismo saldo confirma que ya está sumado");

  // Cambiar solo el nombre o la tasa no firma nada.
  await clientApi.createTxn({ monthId: 2, week: 3, section: "ahorro", name: "HYSA", amount: 30, date: "2026-12-16", accountId: 1 });
  await clientApi.patchSaving(1, { name: "HYSA QA", apr: 0.04 });
  state = compute(clientApi.exportModel(), hoy);
  assert.equal(state.savings.pendingLedger.amount, 30, "renombrar no es actualizar el saldo");

  // Un ahorro nuevo con saldo también firma.
  await clientApi.createSaving({ name: "Fondo QA", balance: 100 });
  state = compute(clientApi.exportModel(), hoy);
  assert.equal(state.savings.pendingLedger.count, 0, "crear un ahorro con saldo firma lo anotado");
  console.log("ok  guardar el saldo del ahorro quita el aviso; lo anotado después vuelve a avisar");
}

// 4. La firma sobrevive a exportar e importar, y lo que no es una clave se descarta.
{
  const exportado = clientApi.exportModel();
  exportado.savings[0].balanceTxnKeys = [...exportado.savings[0].balanceTxnKeys, "no-es-clave", 7, "f:2026-12-01|1|HYSA:12000"];
  const importado = normalizeImportModel(exportado);
  assert.ok(importado.savings[0].balanceTxnKeys.includes(`${HEX(1)}:50000`));
  assert.ok(importado.savings[0].balanceTxnKeys.includes("f:2026-12-01|1|HYSA:12000"));
  assert.ok(!importado.savings[0].balanceTxnKeys.includes("no-es-clave"));
  assert.ok(!importado.savings[0].balanceTxnKeys.includes(7));
  const sinFirma = normalizeImportModel({ ...exportado, savings: [{ ...exportado.savings[0], balanceTxnKeys: undefined }] });
  assert.ok(!Object.hasOwn(sinFirma.savings[0], "balanceTxnKeys"), "sin firma no se inventa una");
  console.log("ok  la firma del saldo pasa por el respaldo JSON");
}
// 5. Revisión: borrar el saldo no firma; editar el monto vuelve a avisar;
//    un duplicado excluido no se firma; sin creationId la firma no depende del id.
{
  const { ahorroSinSumar, firmaAhorros, claveAhorro } = await import("../src/ahorroAnotado.js");
  await clientApi.importModel(hogar([ahorro(1, 500, "2026-12-10")]), { replace: true });
  await clientApi.patchSaving(1, { balance: 5500 });
  await clientApi.createTxn({ monthId: 2, week: 3, section: "ahorro", name: "HYSA", amount: 200, date: "2026-12-15", accountId: 1 });
  await clientApi.patchSaving(1, { balance: null });
  let model = clientApi.exportModel();
  assert.ok(!Object.hasOwn(model.savings[0], "balanceTxnKeys"), "un saldo borrado no deja firma");
  let state = compute(model, hoy);
  assert.equal(state.savings.pendingLedger.sinFirma, true, "sin saldo escrito no hay firma que valga");

  await clientApi.patchSaving(1, { balance: 5700 });
  const pago = clientApi.exportModel().txns.find((t) => t.amount === 500);
  await clientApi.patchTxn(pago.id, { amount: 800 });
  state = compute(clientApi.exportModel(), hoy);
  assert.deepEqual(state.savings.pendingLedger, { count: 1, amount: 800, sinFirma: false }, "editar el monto de un ahorro firmado vuelve a avisar");

  // Una fila sin saldo no tapa el aviso aunque traiga firma vieja.
  const conFilaVacia = hogar([ahorro(1, 500, "2026-12-10")], [
    { id: 1, creationId: HEX("a"), name: "HYSA", balance: 5000, sortOrder: 1, balanceTxnKeys: [] },
    { id: 2, creationId: HEX("b"), name: "Viejo", balance: null, sortOrder: 2, balanceTxnKeys: [`${HEX(1)}:50000`] },
  ]);
  assert.equal(ahorroSinSumar(conFilaVacia, conFilaVacia.txns, "2026-12-20").count, 1);

  // Duplicado excluido al conciliar: no entra en la firma; si se restaura, avisa.
  const excluido = hogar([ahorro(1, 500, "2026-12-10"), ahorro(2, 500, "2026-12-10")]);
  const { applyDuplicateReview, resolveExclusions, pairKey } = await import("./reconciliationReviews.js");
  applyDuplicateReview(excluido, { action: "exclude", ids: [1, 2], key: pairKey(excluido.txns[0], excluido.txns[1]), keepId: 1, excludeId: 2, reason: "Duplicado QA" }, (m) => { throw new Error(m); });
  assert.deepEqual(resolveExclusions(excluido).effectiveTxns.map((t) => t.id), [1], "el duplicado quedó excluido");
  assert.deepEqual(firmaAhorros(excluido, "2026-12-20"), [claveAhorro(excluido.txns[0])], "la firma sigue lo que cuenta el patrimonio");

  // Sin creationId: renumerar el id no cambia la clave; cambiar el monto sí.
  const viejo = { id: 1, section: "ahorro", name: "HYSA", amount: 500, date: "2026-12-10", accountId: 1 };
  assert.equal(claveAhorro(viejo), claveAhorro({ ...viejo, id: 2 }));
  assert.notEqual(claveAhorro(viejo), claveAhorro({ ...viejo, amount: 501 }));
  console.log("ok  revisión: saldo borrado, monto editado, fila vacía, duplicado excluido e id renumerado");
}
console.log("PASS fase 1 · PF-AUDIT-005: el ahorro anotado que no figura en Ahorros avisa en el patrimonio");

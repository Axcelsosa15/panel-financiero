/**
 * El patrimonio de cada mes se guarda al cerrarse (ADR-004). Lo que más
 * importa: que el punto sea el de ANTES del primer cambio del mes nuevo, y que
 * un aparato con saldos viejos no deje un punto falso.
 */
import assert from "node:assert/strict";
import { mock } from "node:test";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const dia = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
mock.timers.enable({ apis: ["Date"], now: dia(2026, 12, 20) });
const { clientApi } = await import("../src/clientStore.js");
const { cerrarMeses, leerPatrimonioMensual } = await import("../src/patrimonioMensual.js");
const { mergeModels, sameValue } = await import("../src/sync/merge.js");
const { compute } = await import("./finance.js");

const hogar = () => clientApi.exportModel();
const guardado = () => hogar().settings.patrimonioMensual;
const neto = (clave) => guardado().meses[clave]?.neto;

// Estrenarlo no inventa meses anteriores.
await clientApi.createAccount({ name: "Banco", kind: "otro", openingBalance: "1000" });
await clientApi.createDebt({ name: "Tarjeta" });
const deuda = () => hogar().debts.find((row) => row.name === "Tarjeta").id;
await clientApi.patchDebt(deuda(), { currentBalance: "400.10" });
const banco = hogar().accounts[0].id;
const diciembre = hogar().months.find((row) => row.year === 2026 && row.month === 12)?.id;
assert.ok(diciembre);
await clientApi.createTxn({ monthId: diciembre, week: 3, section: "variable", name: "Comida", amount: "100.20", date: "2026-12-20", accountId: banco });
assert.deepEqual(guardado(), { mes: "2026-12", meses: {} });
const finDeDiciembre = hogar();

// El primer cambio de enero no entra en diciembre, aunque sea en la deuda.
mock.timers.setTime(dia(2027, 1, 2));
assert.deepEqual(guardado(), { mes: "2026-12", meses: {} }, "abrir sin guardar no cambia nada");
await clientApi.patchDebt(deuda(), { currentBalance: "50" });
assert.deepEqual(guardado(), { mes: "2027-01", meses: { "2026-12": { neto: 499.7, liquido: 899.8, inversiones: null, ahorro: null, deudas: 400.1, provisional: guardado().meses["2026-12"].provisional } } });
assert.equal(neto("2026-12"), compute(finDeDiciembre, new Date(2026, 11, 31)).balance.netWorthToday, "la misma cifra que Balance");
await clientApi.patchDebt(deuda(), { currentBalance: "10" });
assert.equal(neto("2026-12"), 499.7, "un mes cerrado no se reescribe");

// Un cambio que falla no guarda nada a medias.
mock.timers.setTime(dia(2027, 2, 1));
await assert.rejects(async () => clientApi.patchDebt(9999, { currentBalance: "1" }));
assert.equal(guardado().mes, "2027-01");

// Deshacer la primera baja del mes devuelve la fila y conserva el cierre.
clientApi.beginUndoGroup("baja");
await clientApi.deleteDebt(deuda());
clientApi.beginUndoGroup(null);
assert.equal(neto("2027-01"), 889.8, "enero cierra con la deuda que había");
await clientApi.undo();
assert.equal(hogar().debts.length, 1);
assert.equal(neto("2027-01"), 889.8);
assert.equal(guardado().mes, "2027-02");

// Exportar e importar lo conserva; un respaldo con basura no rompe nada.
const copia = clientApi.exportModel();
await clientApi.importModel(structuredClone(copia), { replace: true });
assert.deepEqual(guardado(), copia.settings.patrimonioMensual);
for (const raro of [null, 5, "x", [], {}, { mes: "2026-13" }, { mes: 202612 }]) assert.equal(leerPatrimonioMensual(raro), null);
assert.deepEqual(leerPatrimonioMensual({ mes: "2026-12", meses: { "2026-11": { neto: "9" }, "2026-10": { neto: NaN }, ayer: { neto: 1 }, "2026-09": null } }), { mes: "2026-12", meses: {} });
assert.equal(leerPatrimonioMensual({ mes: "2026-12", meses: "no" }).mes, "2026-12");

// Funciones puras desde aquí, con el hogar de fin de diciembre.
const en = (model, y, m, d) => cerrarMeses(structuredClone(model), new Date(y, m - 1, d, 12));
const cerradas = (model) => model.settings.patrimonioMensual.meses;
{
  // Tres meses sin abrir la app: se cierran todos. Lo anotado con fecha futura
  // cuenta desde su mes, no antes.
  const conFuturo = structuredClone(finDeDiciembre);
  conFuturo.txns.push({ ...conFuturo.txns[0], id: 99, amount: 50, date: "2027-02-10" });
  const salto = en(conFuturo, 2027, 4, 3);
  assert.deepEqual(Object.entries(cerradas(salto)).map(([k, p]) => [k, p.neto]), [["2026-12", 499.7], ["2027-01", 499.7], ["2027-02", 449.7], ["2027-03", 449.7]]);
  // Reloj adelantado años: como mucho 24 cierres, y al corregirlo se quitan.
  const loco = en(finDeDiciembre, 2040, 6, 1);
  assert.equal(Object.keys(cerradas(loco)).length, 24);
  assert.deepEqual(en(loco, 2026, 12, 21).settings.patrimonioMensual, { mes: "2026-12", meses: {} });
  // Un hogar sin nada registrado no guarda ceros.
  const vacio = structuredClone(finDeDiciembre);
  Object.assign(vacio, { accounts: [], debts: [], txns: [] });
  assert.deepEqual(en(vacio, 2027, 1, 2).settings.patrimonioMensual, { mes: "2027-01", meses: {} });
  // Un hogar que no se puede calcular no bloquea el guardado ni da el mes por cerrado.
  const roto = { ...structuredClone(finDeDiciembre), months: null };
  assert.equal(cerrarMeses(roto, new Date(2027, 0, 2)).settings.patrimonioMensual.mes, "2026-12");
}

// Dos aparatos.
const conDeuda = (model, saldo) => { const m = structuredClone(model); m.debts[0].currentBalance = saldo; return m; };
const unir = (base, aqui, nube) => {
  const choques = [];
  const model = mergeModels(base, aqui, nube, choques);
  return { model, choques: choques.filter((c) => JSON.stringify(c).includes("patrimonio")), meses: model.settings.patrimonioMensual?.meses, mes: model.settings.patrimonioMensual?.mes };
};
{
  // Este aparato quedó sin conexión con saldos viejos; el otro bajó la deuda a
  // 300 el 31 de diciembre. El punto de aquí (499.70) sería falso.
  const nube = conDeuda(finDeDiciembre, 300);
  const aqui = en(finDeDiciembre, 2027, 1, 2);
  aqui.txns.push({ ...aqui.txns[0], id: 50, amount: 7, date: "2027-01-02" });
  assert.equal(cerradas(aqui)["2026-12"].neto, 499.7);
  const u = unir(finDeDiciembre, aqui, nube);
  assert.equal(u.meses["2026-12"].neto, 599.8, "se calcula con lo de los dos, sin el gasto de enero");
  assert.equal(u.meses["2026-12"].provisional, true);
  assert.equal(u.mes, "2027-01");
}
{
  // Los dos cerraron distinto: queda el de la nube y nadie pregunta.
  const aqui = conDeuda(en(finDeDiciembre, 2027, 1, 2), 390);
  const nube = conDeuda(en(conDeuda(finDeDiciembre, 300), 2027, 1, 3), 290);
  const u = unir(finDeDiciembre, aqui, nube);
  assert.equal(u.meses["2026-12"].neto, 599.8);
  assert.deepEqual(u.choques, []);
  // La nube no cambió: el punto de aquí vale tal cual.
  assert.deepEqual(unir(finDeDiciembre, aqui, finDeDiciembre).meses, cerradas(aqui));
  // Solo la nube cerró.
  assert.deepEqual(unir(finDeDiciembre, conDeuda(finDeDiciembre, 1), nube).meses, cerradas(nube));
  // Unir otra vez no cambia nada, y el otro aparato llega a lo mismo.
  assert.ok(sameValue(unir(nube, u.model, u.model).model, u.model));
  assert.deepEqual(unir(nube, nube, u.model).meses, u.meses);
}
{
  // Un hogar que no usa esto sigue sin el ajuste.
  const sin = structuredClone(finDeDiciembre);
  delete sin.settings.patrimonioMensual;
  assert.equal("patrimonioMensual" in unir(sin, conDeuda(sin, 1), conDeuda(sin, 2)).model.settings, false);
  // Empezar de cero en la nube no resucita los cierres.
  const cerrado = en(finDeDiciembre, 2027, 1, 2);
  assert.equal("patrimonioMensual" in unir(cerrado, cerrado, sin).model.settings, false);
}
mock.timers.reset();
console.log("PASS patrimonio mensual: cierre antes del cambio, deshacer, meses saltados y dos aparatos");

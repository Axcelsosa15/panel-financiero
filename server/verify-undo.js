/**
 * Deshacer la última acción destructiva.
 *
 * Lo que fija este archivo:
 *  - Una baja suelta se deshace y la fila vuelve con sus datos.
 *  - Un gesto con MUCHAS bajas («quitar 12 movimientos») se deshace de una sola
 *    vez y vuelven las doce. Es la regresión que importa: agrupando mal, el
 *    deshacer devolvía una fila y perdía once en silencio.
 *  - Una baja que falla no deja deshacer pendiente.
 *  - Deshacer una transferencia devuelve sus DOS patas.
 *  - Recargar no pierde el deshacer, salvo que los datos ya sean otros.
 *  - Editar un campo no genera deshacer (alcance deliberado: solo bajas).
 */
import assert from "node:assert/strict";
import { describeUndo, createUndoHistory, UNDO_KINDS } from "./undoHistory.js";

const checks = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => checks.push(`ok  ${name}`))
    .catch((error) => {
      checks.push(`FAIL ${name}: ${error.message}`);
      process.exitCode = 1;
    });
}

// --- etiquetas --------------------------------------------------------------

await check("describeUndo concuerda singular y plural", () => {
  assert.equal(describeUndo({ txn: 1 }), "el movimiento");
  assert.equal(describeUndo({ txn: 12 }), "12 movimientos");
  assert.equal(describeUndo({ account: 1 }), "la cuenta");
  assert.equal(describeUndo({ investmentAccount: 3 }), "3 cuentas de inversión");
  assert.equal(describeUndo({ txn: 2, debt: 1 }), "3 cambios");
  assert.equal(describeUndo({}), "");
  assert.equal(describeUndo(null), "");
});

await check("todos los tipos de baja tienen etiqueta", () => {
  for (const kind of UNDO_KINDS) {
    assert.ok(describeUndo({ [kind]: 1 }), `${kind} sin singular`);
    assert.ok(describeUndo({ [kind]: 2 }).includes("2"), `${kind} sin plural`);
  }
});

// --- agrupación por acción --------------------------------------------------

await check("un gesto con muchas bajas deja UNA foto", () => {
  let version = 0;
  const history = createUndoHistory(() => ({ version }));
  version = 1;
  history.begin("accion-1");
  history.record("txn"); // la foto se toma aquí: version 1
  version = 2;
  history.record("txn");
  version = 3;
  history.record("txn");
  assert.deepEqual(history.take(), { version: 1 }, "la foto tiene que ser la del estado previo al gesto");
  assert.deepEqual(history.info().label, "3 movimientos");
  assert.equal(history.info().count, 3);
});

await check("un gesto nuevo reemplaza el deshacer anterior", () => {
  let version = 0;
  const history = createUndoHistory(() => ({ version }));
  version = 1;
  history.begin("accion-1");
  history.record("txn");
  version = 5;
  history.begin("accion-2");
  history.record("account");
  assert.deepEqual(history.take(), { version: 5 });
  assert.equal(history.info().label, "la cuenta");
});

await check("sin grupo, cada baja es su propio deshacer", () => {
  let version = 0;
  const history = createUndoHistory(() => ({ version }));
  history.begin(null);
  version = 1;
  history.record("txn");
  version = 2;
  history.record("txn");
  assert.deepEqual(history.take(), { version: 2 }, "sin agrupar, la última baja manda");
});

await check("revertir un registro no borra el deshacer anterior", () => {
  let version = 0;
  const history = createUndoHistory(() => ({ version }));
  version = 1;
  history.begin("accion-1");
  history.record("txn");
  version = 9;
  history.begin("accion-2");
  const rollback = history.record("account"); // esta baja falla
  rollback();
  assert.deepEqual(history.take(), { version: 1 }, "tiene que quedar el deshacer de la acción 1");
  assert.equal(history.info().label, "el movimiento");
});

await check("revertir dentro del mismo gesto descuenta solo esa baja", () => {
  const history = createUndoHistory(() => ({}));
  history.begin("accion-1");
  history.record("txn");
  const rollback = history.record("txn");
  rollback();
  assert.equal(history.info().label, "el movimiento", "quedaba una sola baja buena");
});

await check("clear deja el historial vacío", () => {
  const history = createUndoHistory(() => ({}));
  history.begin("a");
  history.record("txn");
  assert.ok(history.info());
  history.clear();
  assert.equal(history.info(), null);
  assert.equal(history.take(), null);
});

// --- almacén del navegador --------------------------------------------------

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const session = new Map();
let sinSitio = false;
globalThis.sessionStorage = {
  getItem: (key) => (session.has(key) ? session.get(key) : null),
  setItem: (key, value) => { if (sinSitio) throw new Error("QuotaExceededError"); session.set(key, String(value)); },
  removeItem: (key) => session.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
/** Lo que ve la app al recargar: el mismo almacén con la memoria vacía. */
let recargas = 0;
const recargar = async () => (await import(`../src/clientStore.js?recarga=${recargas += 1}`)).clientApi;

function txnNames(state) {
  return state.ledger
    .flatMap((week) => week.transactions || [])
    .map((txn) => txn.name)
    .filter((name) => (name || "").startsWith("Prueba"));
}

const monthId = (await clientApi.state()).activeMonth.id;
for (let i = 0; i < 12; i += 1) {
  await clientApi.createTxn({ monthId, week: 1, section: "variable", name: `Prueba ${i}`, amount: 10 + i });
}

await check("crear no genera deshacer", async () => {
  const state = await clientApi.state();
  assert.equal(state.undo, null, "crear filas no es una baja");
  assert.equal(txnNames(state).length, 12);
});

await check("editar un campo no genera deshacer", async () => {
  const before = await clientApi.state();
  const txn = before.ledger.flatMap((w) => w.transactions || []).find((t) => t.name === "Prueba 0");
  clientApi.beginUndoGroup("edicion");
  const after = await clientApi.patchTxn(txn.id, { amount: 999 });
  assert.equal(after.undo, null, "una edición no debe ofrecer deshacer");
});

await check("quitar 12 movimientos en un gesto se deshace de una vez", async () => {
  const before = await clientApi.state();
  const ids = before.ledger.flatMap((w) => w.transactions || [])
    .filter((t) => (t.name || "").startsWith("Prueba")).map((t) => t.id);
  assert.equal(ids.length, 12);

  clientApi.beginUndoGroup("borrado-multiple");
  let last = null;
  for (const id of ids) last = await clientApi.deleteTxn(id);

  assert.equal(last.undo.label, "12 movimientos");
  assert.equal(last.undo.count, 12);
  assert.equal(txnNames(last).length, 0, "las doce tienen que haberse ido");

  const undone = await clientApi.undo();
  assert.equal(txnNames(undone).length, 12, "deshacer tiene que devolver las DOCE, no una");
  assert.equal(undone.undo, null, "deshacer consume el deshacer");
  // Y con sus datos, no filas vacías.
  const restored = undone.ledger.flatMap((w) => w.transactions || []).find((t) => t.name === "Prueba 5");
  assert.ok(restored, "falta Prueba 5");
  assert.equal(restored.amount, 15);
});

await check("una baja que falla no deja deshacer pendiente", async () => {
  await clientApi.clearUndo();
  clientApi.beginUndoGroup("baja-invalida");
  await assert.rejects(async () => clientApi.deleteTxn(999999));
  const state = await clientApi.state();
  assert.equal(state.undo, null, "un borrado rechazado no debe ofrecer deshacer");
});

await check("deshacer una transferencia devuelve sus dos patas", async () => {
  await clientApi.createAccount({ name: "Origen", kind: "banco", openingBalance: 500 });
  await clientApi.createAccount({ name: "Destino", kind: "efectivo", openingBalance: 0 });
  const accounts = (await clientApi.state()).accounts.rows;
  const from = accounts.find((a) => a.name === "Origen");
  const to = accounts.find((a) => a.name === "Destino");
  const made = await clientApi.createTransfer({
    fromAccountId: from.id, toAccountId: to.id, amount: 25, monthId, week: 1,
  });
  const legs = (state) => state.ledger.flatMap((w) => w.transactions || [])
    .filter((t) => t.transferGroupId != null).length;
  assert.equal(legs(made), 2);

  const groupId = made.ledger.flatMap((w) => w.transactions || [])
    .find((t) => t.transferGroupId != null).transferGroupId;
  clientApi.beginUndoGroup("baja-transferencia");
  const removed = await clientApi.deleteTransfer(groupId);
  assert.equal(legs(removed), 0);
  assert.equal(removed.undo.label, "la transferencia");

  const undone = await clientApi.undo();
  assert.equal(legs(undone), 2, "deshacer tiene que devolver las dos patas");
});

await check("deshacer sin nada que deshacer se rechaza", async () => {
  await clientApi.clearUndo();
  await assert.rejects(async () => clientApi.undo(), /No hay nada que deshacer/);
});

// --- recargar ---------------------------------------------------------------

const pruebas = (state) => state.ledger.flatMap((w) => w.transactions || []).filter((t) => (t.name || "").startsWith("Recarga"));
async function quitarRecarga(n) {
  for (let i = 0; i < n; i += 1) await clientApi.createTxn({ monthId, week: 1, section: "variable", name: `Recarga ${i}`, amount: 0.1 + i });
  const filas = pruebas(await clientApi.state());
  clientApi.beginUndoGroup(`recarga-${Math.random()}`);
  for (const { id } of filas) await clientApi.deleteTxn(id);
  return filas.length;
}

await check("deshacer sobrevive a recargar y devuelve el gesto entero", async () => {
  const total = await quitarRecarga(3);
  const otra = await recargar();
  assert.equal((await otra.state()).undo.count, total);
  assert.equal(pruebas(await otra.undo()).length, total);
  assert.equal(session.size, 0, "usada, la foto se borra");
  assert.equal((await (await recargar()).state()).undo, null);
});

await check("si los datos cambiaron mientras tanto, la foto guardada no se ofrece", async () => {
  await quitarRecarga(1);
  const [clave, crudo] = [...store].find(([, value]) => value.includes('"txns"') && JSON.parse(value).txns);
  const cambiado = JSON.parse(crudo);
  cambiado.household = { ...cambiado.household, name: "Cambiado en otra pestaña" };
  store.set(clave, JSON.stringify(cambiado));
  const otra = await recargar();
  assert.equal((await otra.state()).undo, null);
  await assert.rejects(async () => otra.undo(), /No hay nada que deshacer/);
  assert.equal(JSON.parse(store.get(clave)).household.name, "Cambiado en otra pestaña");
});

await check("anotar, descartar, sincronizar o cerrar sesión borran la foto guardada", async () => {
  const acciones = [
    () => clientApi.createTxn({ monthId, week: 1, section: "variable", name: "Otra cosa", amount: 5 }),
    () => clientApi.clearUndo(),
    () => clientApi.applySyncedModel(clientApi.exportModel()),
    () => clientApi.takeOutForSignOut(),
  ];
  for (const accion of acciones) {
    session.set("control", "x");
    await quitarRecarga(1);
    assert.equal(session.size, 2, "la baja deja foto");
    clientApi.beginUndoGroup(`otra-${Math.random()}`);
    await accion();
    assert.deepEqual([...session.keys()], ["control"], String(accion));
  }
  session.clear();
});

await check("sin sitio o con una foto ilegible, Deshacer no rompe nada", async () => {
  const mes = (await clientApi.state()).activeMonth.id;
  const quitar = async () => {
    const state = await clientApi.createTxn({ monthId: mes, week: 1, section: "variable", name: "Recarga", amount: 1 });
    clientApi.beginUndoGroup(`sin-sitio-${Math.random()}`);
    return clientApi.deleteTxn(pruebas(state)[0].id);
  };
  await quitar();
  const [clave] = session.keys();
  await clientApi.undo();
  await clientApi.deleteTxn(pruebas(await clientApi.state())[0].id);
  sinSitio = true;
  await quitar();
  sinSitio = false;
  assert.equal(session.size, 0, "no queda la foto de la baja anterior");
  assert.equal(pruebas(await clientApi.undo()).length, 1, "en memoria sigue sirviendo");
  for (const basura of ["{", "null", "{}", '{"expectedRaw":"x","entry":{"group":"a","counts":{"txn":1}}}']) {
    session.set(clave, basura);
    assert.equal((await (await recargar()).state()).undo, null, basura);
  }
});

await check("AUD-046: Deshacer reutiliza exactamente el JSON confirmado, sin segunda serialización del hogar",async()=>{
  const mes=(await clientApi.state()).activeMonth.id;
  const made=await clientApi.createTxn({monthId:mes,week:1,section:"variable",name:"QA serialización",amount:10.01});
  const target=made.ledger.flatMap(row=>row.transactions).find(row=>row.name==="QA serialización");
  const orig=JSON.stringify;let afterWrites=0;
  JSON.stringify=function(value,...args){
    if(value?.household&&Array.isArray(value.txns)&&!value.txns.some(row=>row.id===target.id))afterWrites++;
    return orig.call(JSON,value,...args);
  };
  try{
    clientApi.beginUndoGroup("qa-serialization");
    await clientApi.deleteTxn(target.id);
  }finally{JSON.stringify=orig;}
  assert.equal(afterWrites,1,"el hogar post-baja sólo se serializa al confirmar su escritura");
  const entry=JSON.parse(session.values().next().value);
  assert.equal(entry.expectedRaw,localStorage.getItem("panel-financiero-model-v1"),"foto ligada al JSON leído de vuelta");
  const restored=await clientApi.undo();assert.ok(restored.ledger.flatMap(row=>row.transactions).some(row=>row.id===target.id&&row.amount===10.01));
});

for (const line of checks) console.log(line);
if (process.exitCode) console.error("\nFalló el deshacer.");
else console.log("\nPASS undo: agrupación por acción, bajas múltiples, transferencias y alcance");

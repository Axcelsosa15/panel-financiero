/**
 * El patrimonio de cada mes se guarda al cerrarse (ADR-004). Lo que más
 * importa: que el punto sea el de ANTES del primer cambio del mes nuevo, que no
 * dependa de cambiar algo, que un gasto atrasado sí cuente y que un aparato con
 * saldos viejos no deje un punto falso.
 */
import assert from "node:assert/strict";
import { mock } from "node:test";

const store = new Map();
let failAutomaticWrite = false;
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { if (failAutomaticWrite && key === "panel-financiero-model-v1") throw Object.assign(new Error("sin espacio"), { name:"QuotaExceededError" }); store.set(key, String(value)); },
  removeItem: (key) => store.delete(key),
};
const dia = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
mock.timers.enable({ apis: ["Date"], now: dia(2026, 12, 20) });
const { clientApi, isBlankHousehold } = await import("../src/clientStore.js");
const { cerrarMeses, corregirMes, historialPatrimonio, leerPatrimonioMensual } = await import("../src/patrimonioMensual.js");
const { mergeModels, sameValue } = await import("../src/sync/merge.js");
const { compute } = await import("./finance.js");

const hogar = () => clientApi.exportModel();
const guardado = () => hogar().settings.patrimonioMensual;
const estado = (model, hoy) => ({ ...compute(model, hoy || new Date()), settings: model.settings });
const netos = (model) => Object.fromEntries(historialPatrimonio(estado(model)).map((row) => [row.clave, row.neto]));
const neto = (clave) => netos(hogar())[clave];

// Un hogar vacío no se toca al abrir.
await clientApi.abrir();
assert.equal(guardado(), undefined);
// A historical-only household still contains user data; a bare automatic
// marker or invalid month entries cannot force a first-link data choice.
{
  const base = hogar();
  assert.equal(isBlankHousehold(base),true);
  const markerOnly=structuredClone(base);
  markerOnly.settings.patrimonioMensual={mes:"2026-12",meses:{}};
  assert.equal(isBlankHousehold(markerOnly),true);
  markerOnly.settings.patrimonioMensual.meses["not-a-month"]={deudas:80};
  markerOnly.settings.patrimonioMensual.meses["2026-10"]=null;
  assert.equal(isBlankHousehold(markerOnly),true,"invalid entries ignored");
  markerOnly.settings.patrimonioMensual.meses["2026-11"]={deudas:0,inversiones:100,ahorro:0,corregido:true};
  assert.equal(isBlankHousehold(markerOnly),false,"historical point is user data");
  markerOnly.settings.patrimonioMensual.meses["2026-11"]={deudas:0,inversiones:0,ahorro:0,corregido:true};
  assert.equal(isBlankHousehold(markerOnly),false,"corrected zero is also user data");
}


// Estrenarlo no inventa meses anteriores.
await clientApi.createAccount({ name: "Banco", kind: "otro", openingBalance: "1000" });
await clientApi.createDebt({ name: "Tarjeta" });
const deuda = () => hogar().debts.find((row) => row.name === "Tarjeta").id;
await clientApi.patchDebt(deuda(), { currentBalance: "400.10" });
const banco = hogar().accounts[0].id;
const mesDe = (year, month) => hogar().months.find((row) => row.year === year && row.month === month)?.id;
const gasto = (amount, date, month = 12) => clientApi.createTxn({ monthId: mesDe(2026, month), week: 3, section: "variable", name: "Comida", amount, date, accountId: banco });
await gasto("100.20", "2026-12-20");
assert.deepEqual(guardado(), { mes: "2026-12", meses: {} });

// Quien ya tenía la app antes de esto: basta con abrirla en diciembre.
{
  const model = hogar();
  delete model.settings.patrimonioMensual;
  store.set("panel-financiero-model-v1", JSON.stringify(model));
  await clientApi.abrir();
  assert.deepEqual(guardado(), { mes: "2026-12", meses: {} });
}
const finDeDiciembre = hogar();

// Abrir en enero cierra diciembre, sin cambiar nada y sin quitar el deshacer.
clientApi.beginUndoGroup("antes");
await gasto("5", "2026-12-21");
clientApi.beginUndoGroup("baja");
await clientApi.deleteTxn(hogar().txns.at(-1).id);
clientApi.beginUndoGroup(null);
mock.timers.setTime(dia(2027, 1, 2));
const sinAbrir = store.get("panel-financiero-model-v1");
await clientApi.state();
assert.equal(store.get("panel-financiero-model-v1"), sinAbrir, "leer no escribe: la sincronización también lee");
assert.ok((await clientApi.abrir()).undo, "abrir no quita el deshacer");
assert.equal(guardado().mes, "2027-01");
assert.deepEqual({ ...guardado().meses["2026-12"], provisional: null }, { deudas: 400.1, inversiones: null, ahorro: null, provisional: null });
assert.equal(neto("2026-12"), 499.7);
assert.equal(neto("2026-12"), compute(finDeDiciembre, new Date(2026, 11, 31)).balance.netWorthToday, "la misma cifra que Balance");
const escrito = store.get("panel-financiero-model-v1");
await clientApi.abrir();
assert.equal(store.get("panel-financiero-model-v1"), escrito, "se escribe una vez, no en cada apertura");
await clientApi.undo();
assert.equal(neto("2026-12") ?? 494.7, 494.7, "deshacer devuelve el gasto de diciembre");
await clientApi.abrir();
assert.equal(neto("2026-12"), 494.7, "y diciembre se cierra con él");
await clientApi.deleteTxn(hogar().txns.at(-1).id);

// Un cambio de enero no entra en diciembre; un gasto atrasado de diciembre, sí.
await clientApi.patchDebt(deuda(), { currentBalance: "50" });
assert.equal(neto("2026-12"), 499.7);
await gasto("30", "2026-12-30");
assert.equal(neto("2026-12"), 469.7);
await clientApi.deleteTxn(hogar().txns.at(-1).id);

// El primer guardado también cierra, si la app llevaba abierta desde antes.
mock.timers.setTime(dia(2027, 2, 1));
await assert.rejects(async () => clientApi.patchDebt(9999, { currentBalance: "1" }));
assert.equal(guardado().mes, "2027-01", "un cambio que falla no guarda nada a medias");
clientApi.beginUndoGroup("baja2");
await clientApi.deleteDebt(deuda());
clientApi.beginUndoGroup(null);
assert.equal(neto("2027-01"), 849.8, "enero cierra con la deuda que había");
await clientApi.undo();
assert.equal(hogar().debts.length, 1);
assert.equal(neto("2027-01"), 849.8);

// La persona corrige un saldo que estaba viejo.
await clientApi.corregirCierre("2026-12", { deudas: "350.10" });
assert.equal(neto("2026-12"), 549.7);
assert.deepEqual(guardado().meses["2026-12"], { deudas: 350.1, inversiones: null, ahorro: null, provisional: false, corregido: true });
assert.equal(neto("2027-01"), 849.8, "solo ese mes");
await assert.rejects(async () => clientApi.corregirCierre("2027-02", { deudas: "1" }), /todavía no está cerrado/);
await assert.rejects(async () => clientApi.corregirCierre("2026-12", { deudas: "abc" }));
await assert.rejects(async () => clientApi.corregirCierre("2026-12", { deudas: "-5" }));
assert.equal(neto("2026-12"), 549.7);

// Exportar e importar lo conserva; un respaldo con basura no rompe nada.
const copia = clientApi.exportModel();
await clientApi.importModel(structuredClone(copia), { replace: true });
assert.deepEqual(guardado(), copia.settings.patrimonioMensual);
for (const raro of [null, 5, "x", [], {}, { mes: "2026-13" }, { mes: 202612 }]) assert.equal(leerPatrimonioMensual(raro), null);
assert.deepEqual(leerPatrimonioMensual({ mes: "2026-12", meses: { "2026-11": 9, "2026-10": [], ayer: {}, "2026-09": null } }), { mes: "2026-12", meses: {} });
assert.deepEqual(leerPatrimonioMensual({ mes: "2026-12", meses: { "2026-11": { deudas: "9", ahorro: NaN } } }).meses["2026-11"], { deudas: null, inversiones: null, ahorro: null, provisional: false });
assert.equal(leerPatrimonioMensual({ mes: "2026-12", meses: "no" }).mes, "2026-12");
for (const raro of [null, {}, { settings: null }]) assert.equal(historialPatrimonio(raro), null);

// Funciones puras desde aquí, con el hogar de fin de diciembre.
const en = (model, y, m, d) => cerrarMeses(structuredClone(model), new Date(y, m - 1, d, 12));
const cerradas = (model) => model.settings.patrimonioMensual.meses;
{
  // Tres meses sin abrir la app: se cierran todos. Lo anotado con fecha futura
  // cuenta desde su mes, no antes.
  const conFuturo = structuredClone(finDeDiciembre);
  conFuturo.txns.push({ ...conFuturo.txns[0], id: 99, creationId:"00000000000000000000000000000063", amount: 50, date: "2027-02-10" });
  assert.deepEqual(netos(en(conFuturo, 2027, 4, 3)), { "2026-12": 499.7, "2027-01": 499.7, "2027-02": 449.7, "2027-03": 449.7 });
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

// Cash is recalculated from the live ledger even for corrected months.
// An amount entered later without a verified date or transfer pairing can
// change the number, but cannot turn that reconstructed balance into a
// verified historical closing. A legitimate future debit has no such effect.
{
  const original=structuredClone(finDeDiciembre);
  Object.assign(original.debts[0],{apr:.2,minPayment:25,dueDay:5,originalBalance:500});
  original.accounts.push({id:99, creationId:"00000000000000000000000000000063",name:"Segundo banco QA",kind:"banco",openingBalance:0,sortOrder:2});
  const closed=en(original,2027,1,2);
  assert.equal(corregirMes(closed,"2026-12",{deudas:350.10}),true);
  const point=model=>historialPatrimonio(estado(model,new Date(2027,0,2,12)))[0];
  assert.equal(point(closed).neto,549.70);
  assert.equal(point(closed).provisional,false);
  const undated=structuredClone(closed);
  undated.txns.push({...undated.txns[0],id:800, creationId:"00000000000000000000000000000320",amount:.01,date:null});
  assert.equal(point(undated).neto,549.69);
  assert.equal(point(undated).corregido,true);
  assert.equal(point(undated).provisional,true,"a manual debt correction cannot certify undated cash");
  const future=structuredClone(closed);
  future.txns.push({...future.txns[0],id:801, creationId:"00000000000000000000000000000321",amount:.01,date:"2027-01-03"});
  assert.equal(point(future).neto,549.70);
  assert.equal(point(future).provisional,false,"confirmed future expense does not contaminate the historical close");
  const duplicateIdentity=structuredClone(future);
  duplicateIdentity.txns.at(-1).creationId=duplicateIdentity.txns[0].creationId;
  assert.equal(point(duplicateIdentity).neto,549.70);
  assert.equal(point(duplicateIdentity).provisional,true,"a conflicting immutable creation identity contaminates the evidence of the historical row even if the other row is future");
  const orphan=structuredClone(closed);
  orphan.txns.push({...orphan.txns[0],id:802, creationId:"00000000000000000000000000000322",amount:.01,date:"2026-12-30",section:"transferencia",transferGroupId:81,transferLeg:"out"});
  assert.equal(point(orphan).neto,549.69);
  assert.equal(point(orphan).provisional,true,"an unmatched transfer cannot certify the historical close");
  orphan.txns.push({...orphan.txns.at(-1),id:803, creationId:"00000000000000000000000000000323",accountId:99,transferLeg:"in"});
  assert.equal(point(orphan).neto,549.70);
  assert.equal(point(orphan).provisional,false,"balanced validated transfer restores certainty");
  const missingAccount=structuredClone(closed);
  missingAccount.txns.push({...missingAccount.txns[0],id:804, creationId:"00000000000000000000000000000324",amount:1,date:"2026-12-30",accountId:null});
  assert.equal(point(missingAccount).provisional,true);
  const unknownOpening=structuredClone(closed);
  unknownOpening.accounts[1].openingBalance=null;
  assert.equal(point(unknownOpening).provisional,true);
  const malformed=structuredClone(closed);
  malformed.txns.push({...malformed.txns[0],id:805, creationId:"00000000000000000000000000000325",amount:1.005,date:"2026-12-30"});
  assert.equal(point(malformed).provisional,true);
  const snapshot=JSON.stringify(undated);
  point(undated);
  assert.equal(JSON.stringify(undated),snapshot,"reading historical confidence does not rewrite data");
}

// El efectivo reconstruido es el mismo que daba Balance ese día: 200 hogares
// con tarjetas, transferencias, ingresos, gastos sin fecha y sin cuenta.
for (let i = 1; i <= 200; i += 1) {
  const r = (n, k) => (i * 7919 + k * 104729 + i * k * 31) % n;
  const model = structuredClone(finDeDiciembre);
  model.accounts = [1, 2, 3].map((id) => ({ id, name: `C${id}`, kind: ["banco", "efectivo", "tarjeta"][id - 1], openingBalance: r(90000, id) / 100, sortOrder: id }));
  model.txns = Array.from({ length: 24 }, (_, k) => {
    const transferencia = r(5, k) === 0;
    return {
      ...finDeDiciembre.txns[0], id: k + 1, creationId:(k+1).toString(16).padStart(32,"0"), amount: r(9000, k + 5) / 100,
      section: transferencia ? "transferencia" : ["ingreso", "fijo", "variable", "ahorro", "deuda"][r(5, k + 9)],
      accountId: [1, 2, 3, null][r(4, k + 13)], transferGroupId: transferencia ? k + 1 : null, transferLeg: transferencia ? ["in", "out"][r(2, k)] : null,
      date: r(9, k + 17) === 0 ? null : `2027-0${1 + r(4, k + 21)}-${String(1 + r(28, k + 25)).padStart(2, "0")}`,
    };
  });
  const cerrado = en(model, 2027, 4, 15);
  for (const cierre of historialPatrimonio(estado(cerrado, new Date(2027, 3, 15, 12)))) {
    const entonces = compute(model, new Date(cierre.year, cierre.month, 0, 12)).balance;
    assert.equal(cierre.liquido, entonces.liquidToday, `hogar ${i}, ${cierre.clave}`);
    assert.equal(cierre.neto, entonces.netWorthToday);
  }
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
  // 300 el 31 de diciembre. Al abrirlo en enero, su punto (400.10) sería falso.
  const nube = conDeuda(finDeDiciembre, 300);
  const aqui = en(finDeDiciembre, 2027, 1, 2);
  assert.equal(cerradas(aqui)["2026-12"].deudas, 400.1);
  const soloAbrir = unir(finDeDiciembre, aqui, nube);
  assert.equal(soloAbrir.meses["2026-12"].deudas, 300);
  // Con las deudas completas nada más lo haría provisional.
  const completa = structuredClone(finDeDiciembre);
  Object.assign(completa.debts[0], { apr: 0.2, minPayment: 25, dueDay: 5, originalBalance: 500 });
  // A legitimate statement edit binds the new amount to its own dated
  // evidence. A raw change with the old anchor cannot certify a close.
  const {stampBalanceAnchor}=await import("../src/debtBalanceAnchor.js");
  const nuevoEstado=conDeuda(completa,300);
  stampBalanceAnchor(nuevoEstado.debts[0],nuevoEstado,"2026-12-31");
  const exacto = unir(completa, en(completa, 2027, 1, 2), nuevoEstado).meses["2026-12"];
  assert.deepEqual([exacto.deudas, exacto.provisional], [300, false], "sin cambios aquí y estado fechado, es exacto");
  const dudoso = unir(completa, en(completa, 2027, 1, 2), conDeuda(completa, 300)).meses["2026-12"];
  assert.deepEqual([dudoso.deudas,dudoso.provisional],[300,true],"el saldo sin evidencia correspondiente no certifica el cierre");
  assert.equal(soloAbrir.mes, "2027-01");
  aqui.txns.push({ ...aqui.txns[0], id: 50, creationId:"00000000000000000000000000000032", amount: 7, date: "2027-01-02" });
  assert.equal(unir(finDeDiciembre, aqui, nube).meses["2026-12"].provisional, true, "con cambios de los dos, no se puede asegurar");
}
{
  // Los dos cerraron distinto: queda el de la nube y nadie pregunta.
  const aqui = conDeuda(en(finDeDiciembre, 2027, 1, 2), 390);
  const nube = conDeuda(en(conDeuda(finDeDiciembre, 300), 2027, 1, 3), 290);
  const u = unir(finDeDiciembre, aqui, nube);
  assert.equal(u.meses["2026-12"].deudas, 300);
  assert.deepEqual(u.choques, []);
  // La nube no cambió: el punto de aquí vale tal cual.
  assert.deepEqual(unir(finDeDiciembre, aqui, finDeDiciembre).meses, cerradas(aqui));
  // Solo la nube cerró.
  assert.deepEqual(unir(finDeDiciembre, conDeuda(finDeDiciembre, 1), nube).meses, cerradas(nube));
  // Unir otra vez no cambia nada, y el otro aparato llega a lo mismo.
  assert.ok(sameValue(unir(nube, u.model, u.model).model, u.model));
  assert.deepEqual(unir(nube, nube, u.model).meses, u.meses);
  // Lo que corrigió la persona gana a lo calculado, venga de donde venga.
  const corregido = structuredClone(aqui);
  assert.equal(corregirMes(corregido, "2026-12", { deudas: 123 }), true);
  assert.equal(unir(finDeDiciembre, corregido, nube).meses["2026-12"].deudas, 123);
  assert.equal(unir(finDeDiciembre, nube, corregido).meses["2026-12"].deudas, 123);
  assert.equal(unir(finDeDiciembre, corregido, conDeuda(finDeDiciembre, 1)).meses["2026-12"].deudas, 123);
  assert.equal(unir(aqui, corregido, aqui).meses["2026-12"].deudas, 123);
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
// L1-8: el mes nuevo se crea al final del plan, una sola vez, sin duplicar
// el presupuesto recurrente, sin mostrarlo como guardado si no hay espacio.
{
  const base=structuredClone(finDeDiciembre);
  base.months=base.months.filter(m=>m.year===2026&&m.month===12);
  base.settings.monthChoice=base.months[0].label; // la elección manual no cambia
  base.budgetLines=[{id:1,group:"fijo",name:"Renta",monthlyAmount:300.01,dueDay:3,sortOrder:1,week:null}];
  delete base.settings.automaticPlanMonth;
  store.set("panel-financiero-model-v1",JSON.stringify(base));
  mock.timers.setTime(dia(2027,1,2));
  const before=store.get("panel-financiero-model-v1");
  await clientApi.state();
  assert.equal(store.get("panel-financiero-model-v1"),before,"leer nunca crea el mes");
  failAutomaticWrite=true;
  await assert.rejects(async()=>clientApi.ensureCurrentPlanMonth());
  assert.equal(store.get("panel-financiero-model-v1"),before,"cuota fallida no crea mes fantasma");
  failAutomaticWrite=false;
  const newState=await clientApi.ensureCurrentPlanMonth(), persisted=hogar();
  assert.equal(newState.months.plan.filter(m=>m.year===2027&&m.month===1).length,1);
  assert.equal(persisted.settings.monthChoice,base.settings.monthChoice,"selección histórica intacta");
  assert.deepEqual(persisted.budgetLines,base.budgetLines,"el presupuesto recurrente no se copia");
  assert.deepEqual(persisted.txns,base.txns,"ningún movimiento nuevo");
  assert.equal(persisted.settings.automaticPlanMonth,"2027-01");
  const raw=store.get("panel-financiero-model-v1");
  assert.equal(await clientApi.ensureCurrentPlanMonth(),null);
  assert.equal(store.get("panel-financiero-model-v1"),raw,"repetir no vuelve a escribir");
  const remote=structuredClone(persisted);
  remote.months.find(m=>m.year===2027&&m.month===1).id+=100000;
  const merged=mergeModels(base,persisted,remote);
  assert.equal(merged.months.filter(m=>m.year===2027&&m.month===1).length,1,"dos aparatos deduplican el mes");
  const current=persisted.months.find(m=>m.year===2027&&m.month===1);
  await clientApi.deleteMonth(current.id);
  assert.equal(await clientApi.ensureCurrentPlanMonth(),null,"borrado deliberado no se recrea");
  const gap=structuredClone(base);
  gap.months.push({id:998,kind:"plan",year:2027,month:2,label:"Feb-2027",sortOrder:202702});
  store.set("panel-financiero-model-v1",JSON.stringify(gap));
  assert.equal(await clientApi.ensureCurrentPlanMonth(),null,"no se rellena un hueco dentro de un plan futuro");
}
// A long history must give the same provisional result at every cutoff as a
// single independently calculated closing. An originally provisional stored
// point does not contaminate another month when later cash evidence is clean.
{
 const months=Array.from({length:24},(_,i)=>{const d=new Date(2025,i,1);return {id:i+1,year:d.getFullYear(),month:d.getMonth()+1,kind:"plan",label:"Mes "+i};});
 const cycle=m=>`${m.year}-${String(m.month).padStart(2,"0")}`;
 const points=Object.fromEntries(months.map((m,i)=>[cycle(m),{deudas:0,inversiones:0,ahorro:0,provisional:i===2,corregido:true}]));
 const accounts=[{id:1,name:"Cuenta A",kind:"banco",openingBalance:1000,balance:1000},{id:2,name:"Cuenta B",kind:"banco",openingBalance:100,balance:100}];
 const base={today:"2027-01-01",accounts:{rows:accounts},settings:{patrimonioMensual:{mes:"2027-01",meses:points}},ledger:months.map((m,i)=>({month:m,transactions:[{id:i+1,name:"Pago",amount:.01,section:"variable",accountId:1,date:cycle(m)+"-15"}]}))};
 const compare=state=>{const all=historialPatrimonio(state);for(const point of all){const only={...state,settings:{patrimonioMensual:{mes:"2027-01",meses:{[point.clave]:points[point.clave]}}}};assert.deepEqual(historialPatrimonio(only)[0],point,"historical cutoff "+point.clave);}return all;};
 let all=compare(base);assert.equal(all.filter(x=>x.provisional).length,1);
 const later=structuredClone(base);later.ledger[15].transactions[0].amount=1.005;
 all=compare(later);assert.equal(all[14].provisional,false);assert.ok(all.slice(15).every(x=>x.provisional));
 const undated=structuredClone(base);undated.ledger[20].transactions[0].date=null;
 assert.ok(compare(undated).every(x=>x.provisional));
 const transfer=structuredClone(base);transfer.ledger[10].transactions[0]={...transfer.ledger[10].transactions[0],section:"transferencia",transferGroupId:7,transferLeg:"out"};
 all=compare(transfer);assert.equal(all[9].provisional,false);assert.ok(all.slice(10).every(x=>x.provisional));
}
mock.timers.reset();
console.log("PASS patrimonio mensual: cierra al abrir, gastos atrasados, corrección, 200 hogares y dos aparatos");

/**
 * Sincronización: la unión de tres vías no pierde datos.
 *  - Gasto anotado en el móvil + gasto anotado en la compu → quedan los dos.
 *  - Borrar en un lado algo que el otro no tocó → se borra.
 *  - Borrar en un lado algo que el otro cambió → se queda.
 *  - Mismo id nuevo en los dos lados → entran los dos con ids distintos.
 *  - Ajustes cambiados en lados distintos → se unen campo por campo.
 */
import assert from "node:assert/strict";
import { mergeModels, modelCounts, sameValue } from "../src/sync/merge.js";
import { guardarChoques, leerChoques } from "../src/sync/choques.js";
import {withDeletedDebtPayments,deletedDebtPaymentLookup} from "./deletedDebtPayments.js";

const txn = (id, name, amount = 10) => ({ id, date: "2026-12-17", section: "gastos", name, amount, accountId: null });
const base = {
  household: { name: "Casa" },
  settings: { strategy: "Avalancha", extraPayment: 0, windowDays: 30 },
  txns: [txn(1, "Gas"), txn(2, "Comida")],
  plans: [],
  debts: [{ id: 1, name: "Tarjeta", balance: 500 }],
};
const clone = (value) => structuredClone(value);

// 1. Cada lado agrega algo distinto.
{
  const local = clone(base);
  local.txns.push(txn(3, "Café"));
  const remote = clone(base);
  remote.txns.push(txn(4, "Uber"));
  const merged = mergeModels(base, local, remote);
  assert.deepEqual(merged.txns.map((t) => t.name).sort(), ["Café", "Comida", "Gas", "Uber"]);
  console.log("ok  lo anotado en cada aparato queda");
}

// 2. Mismo id nuevo en los dos lados (anotados sin conexión).
{
  const local = clone(base);
  local.txns.push(txn(3, "Café"));
  const remote = clone(base);
  remote.txns.push(txn(3, "Uber"));
  const merged = mergeModels(base, local, remote);
  const names = merged.txns.map((t) => t.name).sort();
  assert.deepEqual(names, ["Café", "Comida", "Gas", "Uber"]);
  assert.equal(new Set(merged.txns.map((t) => t.id)).size, merged.txns.length, "ids únicos");
  console.log("ok  mismo id en los dos lados: entran los dos");
}

// A recorded operation survives a lost acknowledgement. Two independent
// operations with identical fields and clocks each count toward the balance.
{
  const original = { ...txn(3, "Café", 7.25), creationId: "a".repeat(32) };
  const independent = { ...original, creationId: "b".repeat(32) };
  const committed = { ...base, txns: [...base.txns, original] };
  const edited = { ...committed, txns: [...base.txns, { ...original, amount: 8.25 }] };
  const other = { ...base, txns: [...base.txns, independent] };
  assert.deepEqual(mergeModels(base, committed, committed).txns.slice(2), [original]);
  assert.deepEqual(mergeModels(base, edited, committed).txns.slice(2), [{ ...original, amount: 8.25 }]);
  const combined = mergeModels(base, other, committed);
  assert.deepEqual(combined.txns.slice(2), [independent, { ...original, id: 4 }]);
  const editedAfterRekey = mergeModels(committed, edited, combined).txns.slice(2);
  assert.equal(editedAfterRekey.length, 2);
  assert.deepEqual(editedAfterRekey.find(t => t.creationId === original.creationId), { ...original, amount: 8.25 });
  assert.equal(editedAfterRekey.find(t => t.creationId === independent.creationId)?.amount, 7.25);
  assert.equal(mergeModels(committed, base, combined).txns.filter(t => t.creationId === original.creationId).length, 0);
  const oldBackup = { ...original };
  delete oldBackup.creationId;
  assert.deepEqual(mergeModels(base, committed, { ...base, txns: [...base.txns, oldBackup] }).txns.slice(2), [original]);
  console.log("ok  operaciones iguales conservadas, reintento único y edición o borrado después de renumerar");
}

// A shared numeric ID can now refer to another operation after the other
// device merged independently and removed the original. The new operation
// must not inherit the edited value (or the older operation's relationships).
{
  const earlier = { ...txn(3, "Café", 7.25), accountId: 1, creationId: "a".repeat(32), bank: { ref: "b1:cafe:1", text: "Café" } };
  const other = { ...txn(3, "Gas", 12.34), accountId: 1, creationId: "b".repeat(32), bank: { ref: "b1:gas:1", text: "Gas" } };
  const clean = { ...base, txns: [], accounts: [{ id: 1, name: "Banco", openingBalance: 50 }] };
  const recorded = { ...clean, txns: [earlier] };
  const combined = mergeModels(clean, { ...clean, txns: [other] }, recorded);
  assert.equal(combined.txns.length, 2);
  const remote = { ...combined, txns: combined.txns.filter(t => t.creationId !== earlier.creationId),
    plans: [{ id: 1, name: "Gas", paidTxnId: other.id, creationId: "c".repeat(32) }] };
  const edited = { ...recorded, txns: [{ ...earlier, amount: 8.25 }] };
  const result = (left,right)=>mergeModels(recorded,left,right);
  for(const merged of [result(edited,remote),result(remote,edited)]){
    assert.equal(merged.txns.length, 2, "a local edit survives the other device's deletion of its original identity");
  const restoredEarlier = merged.txns.find(t => t.creationId === earlier.creationId);
  const restoredOther = merged.txns.find(t => t.creationId === other.creationId);
  assert.equal(restoredEarlier.amount, 8.25);
  assert.equal(restoredEarlier.bank.ref, earlier.bank.ref);
  assert.equal(restoredOther.amount, 12.34);
  assert.equal(restoredOther.bank.ref, other.bank.ref);
  assert.notEqual(restoredEarlier.id, restoredOther.id);
  assert.equal(merged.plans[0].paidTxnId, restoredOther.id);
  assert.equal(merged.txns.reduce((sum,t)=>sum+Math.round(t.amount*100),0),2059);
    assert.deepEqual(mergeModels(merged,merged,merged),merged,"retry is stable");
  }
  for(const unchanged of [recorded,{...recorded,txns:[]}]){
    for(const merged of [result(unchanged,remote),result(remote,unchanged)]){
      assert.equal(merged.txns.length,1,"no edit: only the new identity survives");
      assert.equal(merged.txns[0].creationId,other.creationId);
      assert.equal(merged.txns[0].amount,12.34);
      assert.equal(merged.plans[0].paidTxnId,merged.txns[0].id);
    }
  }
  console.log("ok  deleted shared bank identity never receives a different record's cents or plan linkage");
}

// 3. Borrado sin cambios del otro lado → se borra; borrado vs cambiado → se queda.
{
  const local = clone(base);
  local.txns = local.txns.filter((t) => t.id !== 1);
  const remote = clone(base);
  assert.deepEqual(mergeModels(base, local, remote).txns.map((t) => t.id), [2]);
  const changed = clone(base);
  changed.txns[0].amount = 99;
  assert.deepEqual(mergeModels(base, local, changed).txns.map((t) => t.id).sort(), [1, 2]);
  console.log("ok  borrar respeta cambios del otro lado");
}

// 4. Cambios en campos distintos del mismo registro y de ajustes se unen.
{
  const local = clone(base);
  local.debts[0].balance = 400;
  local.settings.strategy = "Bola de nieve";
  const remote = clone(base);
  remote.debts[0].name = "Tarjeta Chase";
  remote.settings.windowDays = 60;
  const merged = mergeModels(base, local, remote);
  assert.deepEqual(merged.debts[0], { id: 1, name: "Tarjeta Chase", balance: 400 });
  assert.equal(merged.settings.strategy, "Bola de nieve");
  assert.equal(merged.settings.windowDays, 60);
  console.log("ok  cambios en campos distintos se unen");
}

// 5. Choque en el mismo campo: gana este aparato. Sin cambios: igual a la nube.
{
  const local = clone(base);
  local.settings.extraPayment = 50;
  const remote = clone(base);
  remote.settings.extraPayment = 80;
  assert.equal(mergeModels(base, local, remote).settings.extraPayment, 50);
  const untouched = clone(base);
  const remote2 = clone(base);
  remote2.plans.push({ id: 1, name: "Seguro", amount: 300 });
  assert.ok(sameValue(mergeModels(base, untouched, remote2), remote2));
  console.log("ok  choque: gana este aparato; sin cambios: la nube");
}

// 6. Sin base (primera vez) no se pierde nada.
{
  const merged = mergeModels(null, { txns: [txn(1, "A")] }, { txns: [txn(2, "B")] });
  assert.deepEqual(merged.txns.map((t) => t.name).sort(), ["A", "B"]);
  assert.deepEqual(modelCounts(base), { movimientos: 2, planes: 0, deudas: 1, cuentas: 0 });
  console.log("ok  sin base no se pierde nada");
}

// 7. El mismo mes creado en los dos aparatos sin internet queda uno solo.
{
  const start = { months: [{ id: 1, label: "Dic 2026", year: 2026, month: 12, kind: "plan" }], txns: [] };
  const phone = clone(start);
  phone.months.push({ id: 1767300000000, label: "Ene 2027", year: 2027, month: 1, kind: "plan" });
  phone.txns.push({ id: 1767300000001, monthId: 1767300000000, name: "Café", amount: 4 });
  const pc = clone(start);
  pc.months.push({ id: 1767300500000, label: "Ene 2027", year: 2027, month: 1, kind: "plan" });
  pc.txns.push({ id: 1767300500001, monthId: 1767300500000, name: "Gasolina", amount: 40 });
  const merged = mergeModels(start, phone, pc);
  assert.equal(merged.months.filter((m) => m.label === "Ene 2027").length, 1);
  assert.deepEqual(merged.txns.map((t) => t.monthId), [1767300000000, 1767300000000]);
  console.log("ok  mismo mes creado en los dos aparatos queda uno");
}

// 8. A second independently recorded loose debt payment with identical
// amount/day/clock must not disappear. This is real clientStore admission,
// not two manually fabricated records; edits and deletes follow its identity.
{
  const { clientApi, seedToModel } = await import("../src/clientStore.js");
  const { initialData } = await import("./initial.js");
  const { setIdFloor } = await import("./plansJournal.js");
  const { compute } = await import("./finance.js");
  const { normalizeImportModel } = await import("./importModel.js");
  const storage = new Map();
  globalThis.localStorage = { getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,String(v)), removeItem:k=>storage.delete(k) };
  const today = new Date(2026,11,26,12);
  const start = seedToModel(initialData(today));
  start.debts=[{id:1,name:"Deuda QA",currentBalance:100,minPayment:10,sortOrder:1,dueDay:26,apr:0}];
  start.manualPayments=[];
  setIdFloor(()=>1_900_000_000_000);
  const body={debtName:"Deuda QA",date:"2026-12-26",amount:"7.25",notes:"QA"};
  const paid = model => compute(model,today).debts.rows[0].totalPaid;
  clientApi.applySyncedModel(start);await clientApi.createPayment(body);const phone=clientApi.exportModel();
  clientApi.applySyncedModel(start);await clientApi.createPayment(body);const laptop=clientApi.exportModel();
  assert.equal(phone.manualPayments[0].id,laptop.manualPayments[0].id,"same numerical reference");
  assert.equal(mergeModels(start,phone,phone).manualPayments.length,1,"same operation retry once");
  const merged=mergeModels(start,laptop,phone);
  assert.equal(merged.manualPayments.length,2,"two separate debt payments both survive");
  assert.equal(paid(merged),14.50);
  assert.notEqual(phone.manualPayments[0].creationId,laptop.manualPayments[0].creationId);
  assert.equal(normalizeImportModel(phone).manualPayments[0].creationId,phone.manualPayments[0].creationId,"backup keeps identity");
  clientApi.applySyncedModel(phone);await clientApi.patchPayment(phone.manualPayments[0].id,{amount:"8.25"});
  const edited=mergeModels(phone,clientApi.exportModel(),merged);
  assert.equal(edited.manualPayments.length,2);assert.equal(paid(edited),15.50);
  clientApi.applySyncedModel(phone);await clientApi.deletePayment(phone.manualPayments[0].id);
  const removed=mergeModels(phone,clientApi.exportModel(),merged);
  assert.equal(removed.manualPayments.length,1);assert.equal(paid(removed),7.25);
  console.log("ok  pagos sueltos: $14.50 exactos, mismos campos y reloj, reintento, edición/borrado tras rekey");
  setIdFloor(null);
}

// Transfer legs share an amount, note and date, but their accounts are independent.
{
  const common = { ...clone(base), accounts: Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `Cuenta ${i + 1}` })),
    txns: [
      { ...txn(1, null, 20), section:"transferencia", accountId:1, transferGroupId:1, transferLeg:"out", notes:null },
      { ...txn(2, null, 20), section:"transferencia", accountId:2, transferGroupId:1, transferLeg:"in", notes:null },
    ] };
  const local = clone(common), remote = clone(common);
  local.txns[0].accountId = 3; local.txns[1].accountId = 4;
  remote.txns[0].accountId = 5; remote.txns[1].accountId = 6;
  local.txns.forEach(row => { row.amount = 25.01; row.notes = "nota aquí"; });
  remote.txns.forEach(row => { row.amount = 30.02; row.notes = "nota allá"; });
  const changes = [];
  const merged = mergeModels(common, local, remote, changes);
  assert.equal(changes.filter(c => c.ruta[0] === "accountId").length, 2, "la unión detectó las dos cuentas");
  const reviewed = leerChoques(guardarChoques(merged, changes).settings);
  assert.deepEqual(reviewed.filter(c => c.ruta[0] === "accountId").map(c => [c.fila,c.descartado]), [[1,5],[2,6]], "los dos cambios independientes de cuenta sobreviven");
  assert.equal(reviewed.filter(c => c.ruta[0] === "amount").length, 1, "monto idéntico de ambas patas da un solo aviso");
  assert.equal(reviewed.filter(c => c.ruta[0] === "notes").length, 1, "nota idéntica de ambas patas da un solo aviso");
  const unequal = changes.map(c => c.fila === 2 && c.ruta[0] === "amount" ? {...c, descartado:31.03}:c);
  assert.deepEqual(leerChoques(guardarChoques(merged, unequal).settings).filter(c => c.ruta[0] === "amount").map(c => c.descartado), [30.02,31.03], "datos contradictorios no se descartan como eco");
  const malformed = {...merged,txns:[...merged.txns,{...merged.txns[1],id:7}]};
  assert.equal(leerChoques(guardarChoques(malformed, changes).settings).filter(c => c.ruta[0] === "amount").length, 2, "un grupo ambiguo no autoriza compactar avisos");
  // A typed or legacy alias is ambiguous evidence, not another valid pair.
  for (const invalidModel of [
    {...merged, txns:[...merged.txns,{...merged.txns[1],id:7,transferGroupId:null,transfer_group_id:"01"}]},
    {...merged, txns:[...merged.txns,{...merged.txns[0],id:"01",transferGroupId:null,section:"variable"}]},
    {...merged, txns:merged.txns.map((row,i)=>i===0?{...row,transfer_group_id:"1e0"}:row)},
    {...merged, accounts:[...merged.accounts,{...merged.accounts.find(a=>a.id===merged.txns[0].accountId),id:String(merged.txns[0].accountId).padStart(2,"0")}]},
  ]) {
    assert.equal(leerChoques(guardarChoques(invalidModel, changes).settings).filter(c=>c.ruta[0]==="amount").length,2,"identidad ambigua no compacta avisos");
  }
  console.log("ok  transferencias: conflictos por lado y valores contradictorios conservados, ecos exactos compactados");
}

console.log("\nPASS sincronización");

// Balance confirmation is one snapshot: concurrent field changes cannot
// attach a different device's date or observed payments to a balance.
{
  const qa = structuredClone(base);
  qa.debts = [{id:1,name:"Tarjeta QA",currentBalance:1000,balanceConfirmedAt:"2026-12-28",
    balanceConfirmedTxnId:0,balanceConfirmedPayId:0,balanceConfirmedTxnKeys:[],balanceConfirmedPayKeys:[],balanceAnchorEvidence:{balanceCents:100000,interestStart:"2026-12-28"}}];
  const l = clone(qa), r = clone(qa);
  Object.assign(l.debts[0],{currentBalance:900,balanceConfirmedTxnKeys:["c:10000000000000000000000000000001"],balanceAnchorEvidence:{balanceCents:90000,interestStart:"2026-12-28"}});
  Object.assign(r.debts[0],{balanceConfirmedAt:"2026-12-29",balanceConfirmedTxnKeys:["c:20000000000000000000000000000001"],balanceAnchorEvidence:{balanceCents:100000,interestStart:"2026-12-29"}});
  const merged = mergeModels(qa,l,r,[]).debts[0];
  assert.equal(merged.currentBalance,900);
  assert.equal(merged.balanceConfirmedAt,null);
  assert.equal(merged.balanceConfirmedTxnKeys,null);
  assert.equal(merged.balanceConfirmedPayKeys,null);
  // One device changes a complete snapshot, the other only an unrelated
  // field: carry the intact winning snapshot.
  const independent = clone(qa);
  independent.debts[0].notes = "nota";
  const intact = mergeModels(qa,l,independent,[]).debts[0];
  assert.equal(intact.currentBalance,900);
  assert.equal(intact.balanceConfirmedAt,"2026-12-28");
  assert.deepEqual(intact.balanceConfirmedTxnKeys,l.debts[0].balanceConfirmedTxnKeys);
  assert.equal(intact.notes,"nota");
  // An old client changes a balance but does not know to refresh the anchor.
  const old = clone(qa);
  old.debts[0].currentBalance=850;
  const stale = mergeModels(qa,old,independent,[]).debts[0];
  assert.equal(stale.currentBalance,850);
  assert.equal(stale.balanceConfirmedAt,null);
  // Competing balance writes still produce a normal scalar conflict that
  // the existing debt editor can apply; no hidden or array-valued amount.
  r.debts[0].currentBalance=800;
  r.debts[0].balanceAnchorEvidence.balanceCents=80000;
  const conflicts=[];
  const competing=mergeModels(qa,l,r,conflicts).debts[0];
  assert.equal(competing.currentBalance,900);
  assert.equal(competing.balanceConfirmedAt,null);
  assert.ok(conflicts.some(c=>c.lista==="debts" && c.ruta[0]==="currentBalance" && c.queda===900 && c.descartado===800));
  assert.ok(!conflicts.some(c=>c.ruta[0]==="balanceConfirmedAt"));
  console.log("PASS debt balance snapshot remains intact across sync or requires reconfirmation");
}

// AUD-119: when the generic three-way merge keeps an edited debt, a deletion
// in the other device must not silently turn its already recorded payments
// into history. With no immutable debt identity / atomic conflict policy, the
// safe result is to preserve both versions without applying either.
for(const modern of [true,false]){
 const qa=clone(base);qa.debts=[{id:10,name:"Carro QA",currentBalance:5000,apr:.18}];
 qa.txns=[{id:71,date:"2026-12-17",section:"deuda",name:"Carro QA",amount:300,accountId:null,...(modern?{creationId:"c".repeat(32)}:{})}];
 qa.manualPayments=[];
 const deleted=clone(qa);deleted.debts=[];
 deleted.settings.pagosDeudasBorradas=withDeletedDebtPayments(null,"Carro QA",{txns:qa.txns});
 const edited=clone(qa);edited.debts[0].apr=.24;
 const before=JSON.stringify([qa,deleted,edited]);
 for(const [l,r] of [[deleted,edited],[edited,deleted]]){
  assert.throws(()=>mergeModels(qa,l,r,[]),e=>e.code==="PANEL_SYNC_DEBT_DELETION_PAYMENT_CONFLICT","no unir una deuda resucitada sin sus pagos");
  assert.equal(JSON.stringify([qa,deleted,edited]),before,"el rechazo conserva ambas versiones");
 }
 const clean=mergeModels(qa,deleted,qa,[]);
 assert.equal(clean.debts.length,0,"borrado sin edición sigue igual");
 assert.equal(deletedDebtPaymentLookup(clean.settings)(qa.txns[0],"txn"),true,"el historial se conserva");
 assert.equal(mergeModels(qa,deleted,{...qa,debts:[...qa.debts,{id:11,name:"Moto QA",currentBalance:2000}]},[]).debts.map(d=>d.id).join(","),"11","un alta ajena no causa el choque");
}
// Manual payments also count; older historical marks must not create a new
// conflict if the losing deletion did not add any mark for a live payment.
{
 const qa=clone(base);qa.debts=[{id:10,name:"Carro QA",currentBalance:5000,apr:.18}];qa.txns=[];
 qa.manualPayments=[{id:50,debtName:"Carro QA",date:"2026-12-17",amount:300,creationId:"e".repeat(32)}];
 const deleted=clone(qa);deleted.debts=[];
 deleted.settings.pagosDeudasBorradas=withDeletedDebtPayments(null,"Carro QA",{manualPayments:qa.manualPayments});
 const edited=clone(qa);edited.debts[0].apr=.24;
 assert.throws(()=>mergeModels(qa,deleted,edited,[]),e=>e.code==="PANEL_SYNC_DEBT_DELETION_PAYMENT_CONFLICT");
 const withHistory=clone(qa);withHistory.settings.pagosDeudasBorradas=deleted.settings.pagosDeudasBorradas;
 const redeemed=clone(withHistory);redeemed.debts=[];
 const changed=clone(withHistory);changed.debts[0].apr=.24;
 assert.equal(mergeModels(withHistory,redeemed,changed,[]).debts.length,1,"una marca ya histórica no es un conflicto nuevo");
}
// A debt freshly created with the same name after a deletion is legitimate.
const old={...clone(base),debts:[],txns:[]};
const nuevo={...clone(old),debts:[{id:10,name:"Carro QA",currentBalance:2000}]};
assert.equal(mergeModels(old,old,nuevo,[]).debts.length,1);
console.log("PASS AUD-119: conflicto de borrado y pago no se aplica; borrado limpio sigue funcionando");


// AUD-105 residual: same civil month concurrently created as two different
// kinds. A plan and history are not interchangeable financial books.
{
 const b=clone(base);b.months=[];b.txns=[];
 const l=clone(b),r=clone(b),mark=(name,id)=>({id,monthId:1,week:1,date:"2027-01-02",section:"variable",name,amount:10,sortOrder:id});
 l.months=[{id:1,year:2027,month:1,kind:"plan",label:"Ene-2027",sortOrder:202701}];
 r.months=[{id:1,year:2027,month:1,kind:"history",label:"Hist Ene-2027",sortOrder:302701}];
 l.txns=[mark("Plan QA",1)];r.txns=[mark("Hist QA",2)];
 const before=JSON.stringify([b,l,r]);
 for(const [left,right] of [[l,r],[r,l]]){
   assert.throws(()=>mergeModels(b,left,right,[]),e=>e.code==="PANEL_SYNC_CIVIL_MONTH_CONFLICT");
   assert.equal(JSON.stringify([b,l,r]),before,"sin cambios ni reasignación de movimientos");
 }
 const clean=mergeModels(b,l,b,[]);assert.equal(clean.months.length,1);assert.equal(clean.txns[0].name,"Plan QA");
 const same=clone(r);same.months=[{...l.months[0]}];const united=mergeModels(b,l,same,[]);
 assert.equal(united.months.length,1);assert.equal(united.txns.length,2);
 // A legacy duplicate already present on a side is not an auto-resolution.
 const legacy=clone(l);legacy.months.push({...r.months[0],id:2});legacy.txns.push({...r.txns[0],monthId:2});
 assert.equal(mergeModels(legacy,legacy,legacy,[]).months.length,2);
 assert.equal(mergeModels(b,legacy,b,[]).months.length,2);
 // Same month number in another year is independent.
 const different=clone(r);different.months[0]={...different.months[0],year:2028,label:"Hist Ene-2028"};
 assert.equal(mergeModels(b,l,different,[]).months.length,2);
}
console.log("PASS AUD-105: colisión civil plan/historial no reemplaza libros; legado intacto");

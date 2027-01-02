/**
 * PF-AUDIT-104: «Quitar» y «Marcar pagado» en lote eran un bucle de llamadas
 * sueltas. Si una fila fallaba (ya no existía), las anteriores quedaban hechas,
 * la pantalla seguía mostrándolas y el reintento tropezaba siempre con la misma
 * fila. Ahora el lote es todo o nada y se deshace de una vez. Datos inventados.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const almacen = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => { storageWrites++; d.set(k, String(v)); }, removeItem: (k) => { storageWrites++; d.delete(k); }, key: (i) => [...d.keys()][i] ?? null, get length() { return d.size; } }; };
let storageWrites=0;
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 30, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [AHORA])); } static now() { return AHORA; } };
const { clientApi: api } = await import("../src/clientStore.js");

const filas = () => api.exportModel().txns;
const id = (name) => filas().find((t) => t.name === name)?.id;
let n = 0;

async function hogar() {
  await api.resetToSeed();
  const dic = api.exportModel().months.find((m) => m.year === 2026 && m.month === 12 && m.kind === "plan");
  for (const name of ["QA A", "QA B", "QA C"]) await api.createTxn({ monthId: dic.id, week: 4, section: "fijo", name, amount: 10, date: "2026-12-28" });
  return dic;
}

// Quitar A, B y C cuando B ya no existe: no se quita ninguno.
{
  await hogar();
  const [a, b, c] = ["QA A", "QA B", "QA C"].map(id);
  await api.deleteTxn(b);
  await assert.rejects(async () => api.deleteTxns([a, b, c]), /no se quitó ninguno/, "el aviso dice que no se quitó nada");
  assert.ok(id("QA A") && id("QA C"), "A y C siguen: todo o nada");
  // El reintento con lo que sí existe funciona, y un Deshacer lo repone todo.
  const tras = await api.deleteTxns([a, c]);
  assert.ok(!id("QA A") && !id("QA C"), "el lote válido se quita");
  assert.deepEqual([tras.undo?.count, tras.undo?.label], [2, "2 movimientos"], "la barra dice «Se quitaron 2 movimientos»");
  await api.undo();
  assert.ok(id("QA A") && id("QA C"), "un solo Deshacer repone el lote");
  n++;
}

// Marcar pagado A, B y C con B inexistente: ninguno queda pagado.
{
  await hogar();
  const [a, b, c] = ["QA A", "QA B", "QA C"].map(id);
  await api.deleteTxn(b);
  await assert.rejects(async () => api.patchTxns([a, b, c], { paid: true }), /No encontré/);
  assert.deepEqual([a, c].map((x) => filas().find((t) => t.id === x).paid ?? null), [null, null], "nada quedó pagado a medias");
  await api.patchTxns([a, c], { paid: true });
  assert.deepEqual([a, c].map((x) => filas().find((t) => t.id === x).paid), [1, 1], "el lote válido se marca");
  n++;
}

// Las dos patas de una transferencia elegidas a la vez cuentan como una.
{
  const dic = await hogar();
  let s = await api.createAccount({ name: "QA Uno", kind: "banco", openingBalance: 50 });
  s = await api.createAccount({ name: "QA Dos", kind: "banco", openingBalance: 0 });
  const [uno, dos] = ["QA Uno", "QA Dos"].map((name) => s.accounts.rows.find((r) => r.name === name).id);
  await api.createTransfer({ fromAccountId: uno, toAccountId: dos, amount: 5, monthId: dic.id, week: 4, date: "2026-12-28" });
  const patas = filas().filter((t) => t.transferGroupId != null).map((t) => t.id);
  assert.equal(patas.length, 2);
  await api.deleteTxns([...patas, id("QA A")]);
  assert.equal(filas().filter((t) => t.transferGroupId != null).length, 0, "la transferencia se quitó entera");
  assert.ok(!id("QA A"), "y el resto del lote también");
  n++;
}

// Las cinco pantallas con barra en lote usan el lote, no un bucle de llamadas sueltas.
for (const archivo of ["src/pages/Mes.jsx", "src/pages/Semana.jsx", "src/pages/Dia.jsx", "src/simple/MesPlan.jsx", "src/simple/SemanaDia.jsx"]) {
  const texto = readFileSync(new URL(`../${archivo}`, import.meta.url), "utf8");
  assert.doesNotMatch(texto, /for \(const id of [^)]*\) await api\.(deleteTxn|patchTxn)\(/, `${archivo}: sin bucle de llamadas sueltas`);
  assert.match(texto, /api\.deleteTxns\(/, `${archivo}: quitar en lote`);
  assert.match(texto, /api\.patchTxns\(/, `${archivo}: marcar pagado en lote`);
}
n++;

console.log(`PASS fase4 lote entero: ${n} casos (quitar todo o nada, marcar pagado todo o nada, transferencia en el lote, cinco pantallas)`);

// La pantalla no conserva la selección que provocó el rechazo. Sin escritura
// adicional comprueba el libro actual y deja seleccionados sólo A y C intactos.
const {recoverBatchSelection} = await import("../src/ledgerFilter.js");
await hogar();
const current = await api.state();
const a = id("QA A"), b = id("QA B"), c = id("QA C");
const beforeRows = current.ledger.flatMap(row=>row.transactions);
assert.equal(beforeRows.filter(row=>[a,b,c].includes(row.id)).length,3);
assert.ok(beforeRows.filter(row=>[a,b,c].includes(row.id)).every(row=>row.creationId));
await api.deleteTxn(b);
const after = await api.state();
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),beforeRows,after)],[a,c]);
const replaceId = structuredClone(after);
replaceId.ledger.find(row=>row.transactions.some(txn=>txn.id===c)).transactions.find(txn=>txn.id===c).creationId="f".repeat(32);
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),beforeRows,replaceId)],[a]);
const changed = structuredClone(after);
changed.ledger.find(row=>row.transactions.some(txn=>txn.id===a)).transactions.find(txn=>txn.id===a).amount=99;
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),beforeRows,changed)],[c]);
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),beforeRows,null)],[]);
const legacy = beforeRows.map(row=>({...row,creationId:null}));
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),legacy,after)],[]);
const duplicate = structuredClone(after);
const block = duplicate.ledger.find(row=>row.transactions.some(txn=>txn.id===c));
block.transactions.push({...block.transactions.find(txn=>txn.id===c),id:99999});
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),beforeRows,duplicate)],[a]);
// Ambiguous evidence in the previous UI cannot be rehabilitated merely
// because a fresh snapshot now contains one of its rows.
const duplicateBefore=[...beforeRows,{...beforeRows.find(row=>row.id===a),id:99999}];
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),duplicateBefore,after)],[c]);
const idCollisionBefore=[...beforeRows,{...beforeRows.find(row=>row.id===a),creationId:"e".repeat(32)}];
assert.deepEqual([...recoverBatchSelection(new Set([a,b,c]),idCollisionBefore,after)],[c]);

await api.deleteTxns([...recoverBatchSelection(new Set([a,b,c]),beforeRows,after)]);
assert.ok(!id("QA A")&&!id("QA C"));
for (const archivo of ["src/pages/Mes.jsx","src/pages/Semana.jsx","src/pages/Dia.jsx","src/simple/MesPlan.jsx","src/simple/SemanaDia.jsx"]) {
  const code = readFileSync(new URL(`../${archivo}`,import.meta.url),"utf8");
  assert.equal((code.match(/, \{ onBatchRejected \}\);/g)||[]).length,2,archivo);
}
console.log("PASS AUD-104: recuperación de selección con evidencia, sin reintento automático");


let largeBulkFixture;
{
 const {initialData}=await import("./initial.js"),{seedToModel}=await import("../src/clientStore.js");
 const {batchSnapshotIndex,selectedTxnEvidence,expectedTxnEvidence}=await import("../src/batchTxnEvidence.js");
 const {pairKey}=await import("./reconciliationReviews.js");
 const large=seedToModel(initialData(new Date(2026,11,30))),book=large.months[0];
 const cid=i=>i.toString(16).padStart(32,"0");
 large.accounts=[{id:1,name:"QA banco",kind:"banco",openingBalance:50000,sortOrder:1},{id:2,name:"QA efectivo",kind:"efectivo",openingBalance:50000,sortOrder:2}];
 large.txns=Array.from({length:5000},(_,i)=>({id:i+1,creationId:cid(i+1),monthId:book.id,week:4,section:"variable",name:"QA bulk",amount:10.01,date:"2026-12-28",accountId:1,sortOrder:i+1}));
 Object.assign(large.txns[4998],{section:"transferencia",transferGroupId:1,transferLeg:"out"});
 Object.assign(large.txns[4999],{section:"transferencia",transferGroupId:1,transferLeg:"in",accountId:2});
 const plan=(id,paidTxnId)=>({id,creationId:cid(6000+id),name:"QA bulk",amount:10.01,section:"variable",dueDate:"2026-12-28",accountId:1,paidTxnId,paidDate:paidTxnId?"2026-12-28":null,saved:0,sortOrder:id});
 const partial=(i)=>({txnId:i,txnCreationId:cid(i),cents:1001,date:"2026-12-28",section:"variable",accountId:1,name:"QA bulk",notes:"",paid:null,reviewedRemaining:2000,acceptExcess:false});
 large.plans=[plan(1,4901),plan(2,1),{...plan(3,null),amount:20,partialLinks:{[cid(7001)]:partial(4902)}},{...plan(4,null),amount:20,partialLinks:{[cid(7002)]:partial(2)}}];
 large.recurring=[{id:1,creationId:cid(7100),name:"QA bulk",section:"variable",amount:10.01,cadence:"monthly",kind:"recurring",startDate:"2026-12-28",dayOfMonth:28,accountId:1,active:true,sortOrder:1}];
 large.recurringDrafts=[{id:1,creationId:cid(7101),recurringId:1,monthId:book.id,name:"QA bulk",section:"variable",amount:10.01,date:"2026-12-28",accountId:1,status:"confirmed",txnId:4903,sortOrder:1},{id:2,creationId:cid(7102),recurringId:1,monthId:book.id,name:"QA bulk",section:"variable",amount:10.01,date:"2026-12-28",accountId:1,status:"confirmed",txnId:3,sortOrder:2}];
 const r1="12345678-1234-4234-8234-123456789001",r2="12345678-1234-4234-8234-123456789002",r3="12345678-1234-4234-8234-123456789003";
 const decision=(a,b)=>({action:"distinct",ids:[a,b],key:pairKey(large.txns[a-1],large.txns[b-1]),at:"2026-12-29T12:00:00Z"});
 large.settings.reconciliationReviews={[r1]:decision(4,4904),[r2]:decision(4905,4906),[r3]:decision(5,6)};
 large.settings.assistedPlanning={version:1,transfers:{[cid(7200)]:{name:"QA transferencia",section:"transferencia",amount:10.01,accountId:1,toAccountId:2,dueDate:"2026-12-28",links:{[cid(7201)]:{outId:4999,inId:5000,outCreationId:cid(4999),inCreationId:cid(5000),cents:1001,date:"2026-12-28",accountId:1,toAccountId:2}}}},templates:{}};
 largeBulkFixture=structuredClone(large);
 largeBulkFixture.recurring.push({...largeBulkFixture.recurring[0],id:2,creationId:cid(7103),sortOrder:2});
 largeBulkFixture.recurringDrafts[1].recurringId=2;
 await api.applySyncedModel(large);const base=api.exportModel(),ids=Array.from({length:100},(_,i)=>4901+i),index=batchSnapshotIndex(base.txns,base.settings,base),records=new Map(ids.map(id=>[id,selectedTxnEvidence(index,id)])),proof=expectedTxnEvidence(records,ids);
 const nativeFilter=Array.prototype.filter;let scanned=0;Array.prototype.filter=function(...args){if(this.length>1000&&this[0]?.name==="QA bulk"&&this[0]?.monthId!=null)scanned+=this.length;return nativeFilter.apply(this,args);};
 let state;try{state=await api.deleteTxns(ids,proof);}finally{Array.prototype.filter=nativeFilter;}
 const after=api.exportModel();assert.equal(after.txns.length,4900);assert.deepEqual(after.txns,base.txns.slice(0,4900));assert.equal(state.undo.count,99);
 assert.equal(after.plans[0].paidTxnId,null);assert.equal(after.plans[1].paidTxnId,1);assert.equal(after.plans[2].partialLinks[cid(7001)].invalidated,true);assert.deepEqual(after.plans[3],base.plans[3]);
 assert.equal(after.recurringDrafts[0].txnId,null);assert.equal(after.recurringDrafts[0].status,"skipped");assert.deepEqual(after.recurringDrafts[1],base.recurringDrafts[1]);
 assert.equal(after.settings.assistedPlanning.transfers[cid(7200)].links[cid(7201)].invalidated,true);
 assert.deepEqual(Object.values(after.settings.reconciliationReviews).filter(e=>e.action==="reopen").map(e=>e.targets),[[r1],[r2]]);
 await api.undo();assert.deepEqual(api.exportModel().txns,base.txns);assert.deepEqual(api.exportModel().plans,base.plans);assert.deepEqual(api.exportModel().recurringDrafts,base.recurringDrafts);assert.deepEqual(api.exportModel().settings.reconciliationReviews,base.settings.reconciliationReviews);assert.deepEqual(api.exportModel().settings.assistedPlanning,base.settings.assistedPlanning);
 console.log("large Pages batch deletion scanned rows",scanned);
 assert.ok(scanned<=5000*35,"batch deletion repeatedly filters the whole ledger");
}

{
// La misma implementación HTTP que utiliza api.js (sin Vite en esta suite).
// Solo se adaptan las rutas relativas de importación y la constante de build.
const { spawn } = await import("node:child_process");
const { mkdtemp, rm } = await import("node:fs/promises");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const { fileURLToPath } = await import("node:url");
const { createServer } = await import("node:net");
const { openDb, replaceModel } = await import("./db.js");
const { seedToModel } = await import("../src/clientStore.js");
const { initialData } = await import("./initial.js");
const dir = await mkdtemp(join(tmpdir(),"panel-lote-entero-"));
const file = join(dir,"panel.db");
const { normalizeImportModel } = await import("./importModel.js");
let fixture = seedToModel(initialData(new Date(2026,11,30)));
fixture.household.name = "QA lotes";
fixture.months = fixture.months.slice(0,2);
fixture.accounts = [{id:1,name:"QA Banco",kind:"banco",openingBalance:50,sortOrder:1},{id:2,name:"QA Otro",kind:"banco",openingBalance:50,sortOrder:2}];
const row = (id, extra={}) => ({id,monthId:1,week:4,name:"QA "+id,section:"fijo",amount:10,date:"2026-12-28",sortOrder:id,accountId:1,...extra});
fixture.txns = [row(1),row(2),row(3,{monthId:2,week:1,date:"2027-01-02"}),row(4,{section:"transferencia",transferGroupId:1,transferLeg:"out"}),row(5,{section:"transferencia",accountId:2,transferGroupId:1,transferLeg:"in"})];
fixture=normalizeImportModel(fixture);
// Recovery V7.1: deletion must use explicit, unambiguous group identity,
// not every transaction sharing a reused or aliased numeric group.
const withSecondPair=(groupId=2)=>{
  const m=structuredClone(fixture);
  m.txns.push(row(6,{section:"transferencia",accountId:2,transferGroupId:groupId,transferLeg:"out",amount:12.34}),
    row(7,{section:"transferencia",accountId:1,transferGroupId:groupId,transferLeg:"in",amount:12.34}));
  m.plans=[{id:1,name:"QA vínculo uno",section:"variable",amount:10,dueDate:"2026-12-28",paidDate:"2026-12-28",paidTxnId:4,accountId:1,sortOrder:1},
    {id:2,name:"QA vínculo dos",section:"variable",amount:12.34,dueDate:"2026-12-28",paidDate:"2026-12-28",paidTxnId:6,accountId:2,sortOrder:2}];
  return normalizeImportModel(m);
};
const reused=withSecondPair(1), paired=withSecondPair(2);
const variants=[
  ["grupo reutilizado",reused],
  ["alias string",(()=>{const m=withSecondPair(2);for(const t of m.txns.filter(t=>[6,7].includes(t.id)))t.transferGroupId="1";return m;})()],
  ["alias contradictorio",(()=>{const m=withSecondPair(2);m.txns.find(t=>t.id===6).transfer_group_id=1;return m;})()],
  ["ID alias fuera del grupo",(()=>{const m=withSecondPair(2);m.txns.find(t=>t.id===6).id="4";return m;})()],
  ["ID reutilizado por fila ordinaria anterior",(()=>{const m=withSecondPair(2);m.txns.unshift(row(4,{section:"fijo",amount:99.99}));return m;})()],
  ["fila ordinaria comparte grupo",(()=>{const m=withSecondPair(2);m.txns.find(t=>t.id===6).section="fijo";m.txns.find(t=>t.id===6).transferGroupId=1;return m;})()],
  ["creationId duplicado",(()=>{const m=withSecondPair(2);m.txns.find(t=>t.id===4).creationId="a".repeat(32);m.txns.find(t=>t.id===6).creationId="A".repeat(32);return m;})()],
];
const storeSnapshot=()=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).sort().map(k=>[k,localStorage.getItem(k)]);
for(const [label,m] of variants){
  for(const [method,op] of [["grupo",()=>api.deleteTransfer(1)],["movimiento",()=>api.deleteTxn(4)],["lote",()=>api.deleteTxns([1,4,5])]]){
    await api.applySyncedModel(m);
    await api.deleteTxn(3); // previous real undo must survive failed attempt
    const before=api.exportModel(),prior=(await api.state()).undo,storage=storeSnapshot(),writes=storageWrites;
    await assert.rejects(async()=>{
      await op();
      console.log("RED transferencia",label,method,"before",before.txns.map(t=>t.id),"after",api.exportModel().txns.map(t=>t.id));
    },/identidad de la transferencia es ambigua/i,label+" "+method);
    assert.equal(storageWrites,writes,label+" no persistent write");
    assert.deepEqual(storeSnapshot(),storage);assert.deepEqual(api.exportModel(),before);assert.deepEqual((await api.state()).undo,prior);
  }
}
const balanceCents=state=>state.accounts.rows.map(a=>Math.round(a.balance*100));
for(const remove of [()=>api.deleteTransfer(1),()=>api.deleteTxn(4),()=>api.deleteTxns([4,5,4])]){
  await api.applySyncedModel(paired);
  const before=api.exportModel(),balance=balanceCents(await api.state());
  await remove();
  assert.deepEqual(api.exportModel().txns.map(t=>t.id),[1,2,3,6,7]);
  assert.deepEqual(api.exportModel().plans.map(p=>p.paidTxnId??null),[null,6]);
  const after=balanceCents(await api.state());assert.deepEqual(after.map((n,i)=>n-balance[i]),[1000,-1000]);
  await api.undo();assert.deepEqual(api.exportModel().txns,before.txns);assert.deepEqual(api.exportModel().plans,before.plans);
}
for(const grouped of [true,false]){
  const orphan=withSecondPair(2);orphan.txns=orphan.txns.filter(t=>t.id!==5);
  if(!grouped)orphan.txns.find(t=>t.id===4).transferGroupId=null;
  await api.applySyncedModel(orphan);const before=api.exportModel();
  await api.deleteTxn(4);assert.deepEqual(api.exportModel().txns.map(t=>t.id),[1,2,3,6,7]);
  await api.undo();assert.deepEqual(api.exportModel().txns,before.txns);
}
// Exact recorded pair with incomplete financial evidence may still be
// explicitly removed (identity verification must not invent financial data).
const incomplete=withSecondPair(2);incomplete.txns.find(t=>t.id===5).amount=9.99;
await api.applySyncedModel(incomplete);
const incompleteBefore=api.exportModel(),transfer=(await api.state()).transfers.find(t=>t.groupId===1);
assert.equal(transfer.complete,false);assert.equal(transfer.deletable,true);
await api.deleteTransfer(1);assert.deepEqual(api.exportModel().txns.map(t=>t.id),[1,2,3,6,7]);
await api.undo();assert.deepEqual(api.exportModel().txns,incompleteBefore.txns);
await api.applySyncedModel({...paired,txns:paired.txns.filter(t=>t.id!==5)});
await api.deleteTransfer(1);assert.deepEqual(api.exportModel().txns.map(t=>t.id),[1,2,3,6,7]);
console.log("PASS Pages transferencia: 21 rechazos sin writes, 3 pares exactos + par incompleto inequívoco + huérfano explícito, undo, centavos y vínculos");
// Paridad explícita de las validaciones comunes en Pages, sin simular SQL.
for(const [ids,patch,pattern] of [
  [[1,4],{mood:"feliz"},/transferencia/],
  [[1,2],{newAccount:{name:"QA Nueva",kind:"banco",openingBalance:0}},/Ya existe una cuenta/],
  [[1,3],{date:"2026-12-24"},/mes/],
]){
  await api.importModel(fixture,{replace:true});
  const before=api.exportModel();
  await assert.rejects(async()=>api.patchTxns(ids,patch),pattern);
  assert.deepEqual(api.exportModel(),before);
}
await api.importModel(fixture,{replace:true});
await api.patchTxns([1,1,"1",4,5],{amount:12.34});
assert.deepEqual(api.exportModel().txns.map(txn=>txn.amount),[12.34,10,10,12.34,12.34]);
const pagesDeleted=await api.deleteTxns([1,1,"1",4,5,4]);
assert.deepEqual([pagesDeleted.undo.count,pagesDeleted.undo.label],[2,"2 movimientos"]);
assert.deepEqual(api.exportModel().txns.map(txn=>txn.id),[2,3]);
console.log("PASS Pages paridad adicional: fecha, transferencia, cuenta duplicada, parche y baja");
const seed = openDb(file);
replaceModel(seed,fixture);
// Inyectar un error local de escritura, no una validación de aplicación:
seed.exec("CREATE TRIGGER qa_fail_delete BEFORE DELETE ON txn WHEN old.id=2 AND old.household_id=1 BEGIN SELECT RAISE(ABORT,'QA fallo intermedio'); END");
seed.exec("CREATE TRIGGER qa_fail_patch BEFORE UPDATE ON txn WHEN old.id=2 AND new.notes='QA fallo intermedio' BEGIN SELECT RAISE(ABORT,'QA fallo intermedio'); END");
seed.close();
const socket = createServer();
await new Promise(resolve=>socket.listen(0,"127.0.0.1",resolve));
const port = socket.address().port;
await new Promise(resolve=>socket.close(resolve));
const base = "http://127.0.0.1:"+port;
const http = spawn(process.execPath,[fileURLToPath(new URL("./index.js",import.meta.url))],{env:{...process.env,DB_PATH:file,PANEL_BACKUPS_DIR:join(dir,"backups"),PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:["ignore","ignore","ignore"]});
const realFetch=globalThis.fetch;
const requests=[];
const call = async (method,route,body,headers={}) => {
  const response=await realFetch(base+route,{method,headers:{"Content-Type":"application/json",...headers},body:body==null?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json()};
};
const failures=[];
async function caso(label, fn) {
  try { await fn(); console.log("ok",label); }
  catch(error) { failures.push(label); console.error("RED",label,error.message); }
}
try {
  let ready=false;
  for(let i=0;i<60;i++){try{if((await call("GET","/api/health")).status===200){ready=true;break;}}catch{ /* esperando el servidor local */ } await new Promise(resolve=>setTimeout(resolve,100));}
  assert.ok(ready);
  globalThis.fetch=(url,options)=>{requests.push([url,options?.method]);return realFetch(base+url,options);};
  const source=readFileSync(new URL("../src/api.js",import.meta.url),"utf8")
    .replace('"./clientStore"',JSON.stringify(new URL("../src/clientStore.js",import.meta.url).href))
    .replace('"./persistentStorage.js"',JSON.stringify(new URL("../src/persistentStorage.js",import.meta.url).href))
    .replace("import.meta.env.VITE_CLIENT_STORE",'"0"');
  const {api:serverApi}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
  const model=async()=> (await call("GET","/api/export.json")).data;
  const state=()=>serverApi.state();
  const backupDir=join(dir,"backups");
  const backupBytes=()=>existsSync(backupDir)?readdirSync(backupDir).sort().map(name=>[name,readFileSync(join(backupDir,name))]):[];
  const reset=async(modelFixture=fixture)=> {
    // Restauración directa solo del fichero QA, fuera de la API bajo prueba.
    const db=openDb(file);db.exec("DROP TRIGGER IF EXISTS qa_fail_delete; DROP TRIGGER IF EXISTS qa_fail_patch");
    replaceModel(db,modelFixture);db.exec("CREATE TRIGGER qa_fail_delete BEFORE DELETE ON txn WHEN old.id=2 AND old.household_id=1 BEGIN SELECT RAISE(ABORT,'QA fallo intermedio'); END");
    db.exec("CREATE TRIGGER qa_fail_patch BEFORE UPDATE ON txn WHEN old.id=2 AND new.notes='QA fallo intermedio' BEGIN SELECT RAISE(ABORT,'QA fallo intermedio'); END");
    db.close();await serverApi.clearUndo();
  };
  const rejectWhole=async(fn,pattern)=>{
    await reset();
    await serverApi.deleteTxn(3); // deshacer anterior a conservar al fallar
    const before=await model(),undo=(await state()).undo;
    requests.length=0;
    await assert.rejects(fn,pattern);
    assert.deepEqual(await model(),before,"nada se altera");
    assert.equal(requests.length,1,"una sola petición");
    assert.deepEqual((await state()).undo,undo,"deshacer anterior intacto");
  };
  const duplicateCreation=withSecondPair(2);
  duplicateCreation.txns.find(t=>t.id===4).creationId="a".repeat(32);
  duplicateCreation.txns.find(t=>t.id===6).creationId="a".repeat(32);
  const ordinaryGroup=withSecondPair(2);ordinaryGroup.txns.find(t=>t.id===6).section="fijo";ordinaryGroup.txns.find(t=>t.id===6).transferGroupId=1;
  for(const [label,m] of [["grupo reutilizado",reused],["creationId duplicado",duplicateCreation],["fila ordinaria comparte grupo",ordinaryGroup]]){
    for(const [name,remove] of [["grupo",()=>serverApi.deleteTransfer(1)],["movimiento",()=>serverApi.deleteTxn(4)],["lote",()=>serverApi.deleteTxns([1,4,5])]]){
      await caso("HTTP transferencia "+label+" "+name,async()=>{
        await reset(m);await serverApi.deleteTxn(3);
        const before=await model(),prior=(await state()).undo,dbBytes=readFileSync(file),backups=backupBytes();
        await assert.rejects(async()=>{
          await remove();console.log("RED HTTP transferencia",label,name,"before",before.txns.map(t=>t.id),"after",(await model()).txns.map(t=>t.id));
        },/identidad de la transferencia es ambigua/i);
        assert.deepEqual(await model(),before);
        assert.deepEqual((await state()).undo,prior);
        assert.deepEqual(readFileSync(file),dbBytes,"sin escritura al fichero SQLite");
        assert.deepEqual(backupBytes(),backups,"sin cambio de copias diarias");
      });
    }
  }
  for(const [name,remove] of [["grupo",()=>serverApi.deleteTransfer(1)],["movimiento",()=>serverApi.deleteTxn(4)],["lote",()=>serverApi.deleteTxns([4,5,4])]]){
    await caso("HTTP transferencia par exacto "+name,async()=>{
      await reset(paired);const before=await model(),balance=balanceCents(await state());
      await remove();const after=await model();
      assert.deepEqual(after.txns.map(t=>t.id),[1,2,3,6,7]);
      assert.deepEqual(after.plans.map(p=>p.paidTxnId??null),[null,6]);
      assert.deepEqual(balanceCents(await state()).map((n,i)=>n-balance[i]),[1000,-1000]);
      const db=openDb(file);db.exec("DROP TRIGGER qa_fail_delete");db.close();
      await serverApi.undo();assert.deepEqual(await model(),before);
    });
  }
  for(const grouped of [true,false]){
    await caso("HTTP huérfano explícito "+grouped,async()=>{
      const orphan=withSecondPair(2);orphan.txns=orphan.txns.filter(t=>t.id!==5);
      if(!grouped)orphan.txns.find(t=>t.id===4).transferGroupId=null;
      await reset(orphan);const before=await model();
      await serverApi.deleteTxn(4);assert.deepEqual((await model()).txns.map(t=>t.id),[1,2,3,6,7]);
      const db=openDb(file);db.exec("DROP TRIGGER qa_fail_delete");db.close();
      await serverApi.undo();assert.deepEqual(await model(),before);
    });
  }
  await caso("HTTP par incompleto inequívoco por grupo",async()=>{
    await reset(incomplete);const before=await model();
    const transfer=(await state()).transfers.find(t=>t.groupId===1);
    assert.equal(transfer.complete,false);assert.equal(transfer.deletable,true);
    await serverApi.deleteTransfer(1);assert.deepEqual((await model()).txns.map(t=>t.id),[1,2,3,6,7]);
    const db=openDb(file);db.exec("DROP TRIGGER qa_fail_delete");db.close();
    await serverApi.undo();assert.deepEqual(await model(),before);
  });
  await caso("HTTP huérfano inequívoco por grupo",async()=>{
    const orphan=withSecondPair(2);orphan.txns=orphan.txns.filter(t=>t.id!==5);
    await reset(orphan);await serverApi.deleteTransfer(1);
    assert.deepEqual((await model()).txns.map(t=>t.id),[1,2,3,6,7]);
  });
  await caso("HTTP baja ID ausente",()=>rejectWhole(()=>serverApi.deleteTxns([1,99]),/No encontré/));
  await caso("HTTP parche ID ausente",()=>rejectWhole(()=>serverApi.patchTxns([1,99],{paid:true}),/No encontré/));
  await caso("HTTP baja SQL abort intermedio",()=>rejectWhole(()=>serverApi.deleteTxns([1,2]),/QA fallo intermedio/));
  await caso("HTTP parche SQL abort intermedio",()=>rejectWhole(()=>serverApi.patchTxns([1,2],{notes:"QA fallo intermedio"}),/QA fallo intermedio/));
  await caso("HTTP dato incompatible con transferencia",()=>rejectWhole(()=>serverApi.patchTxns([1,4],{mood:"feliz"}),/transferencia/));
  await caso("HTTP nueva cuenta repetida en dos instrucciones",()=>rejectWhole(()=>serverApi.patchTxns([1,2],{newAccount:{name:"QA Nueva cuenta",kind:"banco",openingBalance:0}}),/Ya existe una cuenta/));
  await caso("HTTP cuenta inexistente",()=>rejectWhole(()=>serverApi.patchTxns([1,4],{accountId:99}),/Cuenta no válida/));
  await caso("HTTP duplicados y dos patas una baja",async()=>{
    await reset();const before=await model();requests.length=0;
    const result=await serverApi.deleteTxns([1,1,"1",4,5,4]);
    assert.equal(requests.length,1);
    assert.equal(result.undo.count,2);assert.equal(result.undo.label,"2 movimientos");
    assert.deepEqual((await model()).txns.map(t=>t.id),[2,3]);
    // Trigger provoca rechazo durante replaceModel; deshabilitarlo para probar
    // únicamente el mecanismo real de Deshacer.
    const db=openDb(file);db.exec("DROP TRIGGER qa_fail_delete");db.close();
    await serverApi.undo();assert.deepEqual(await model(),before);
  });
  await caso("HTTP large batch persists review evidence once",async()=>{
    await reset(normalizeImportModel(largeBulkFixture));
    const before=await model(),ids=Array.from({length:100},(_,i)=>4901+i);
    const {batchSnapshotIndex,selectedTxnEvidence,expectedTxnEvidence}=await import("../src/batchTxnEvidence.js");
    const index=batchSnapshotIndex(before.txns,before.settings,before),proof=expectedTxnEvidence(new Map(ids.map(id=>[id,selectedTxnEvidence(index,id)])),ids);
    const db=openDb(file);db.exec("DROP TRIGGER qa_fail_delete; CREATE TABLE qa_reconcile_writes (n INTEGER NOT NULL); INSERT INTO qa_reconcile_writes VALUES (0); CREATE TRIGGER qa_count_reconcile AFTER UPDATE OF reconciliation_json ON settings WHEN new.household_id=1 BEGIN UPDATE qa_reconcile_writes SET n=n+1; END");db.close();
    try{
      const result=await serverApi.deleteTxns(ids,proof),after=await model();
      assert.equal(result.undo.count,99);assert.deepEqual(after.txns,before.txns.slice(0,4900));
      assert.equal(after.plans[0].paidTxnId,null);assert.equal(after.plans[1].paidTxnId,1);
      assert.equal(Object.values(after.plans[2].partialLinks)[0].invalidated,true);assert.deepEqual(after.plans[3],before.plans[3]);
      assert.equal(after.recurringDrafts[0].txnId,null);assert.equal(after.recurringDrafts[0].status,"skipped");assert.deepEqual(after.recurringDrafts[1],before.recurringDrafts[1]);
      const assisted=Object.values(after.settings.assistedPlanning.transfers)[0];assert.equal(Object.values(assisted.links)[0].invalidated,true);
      assert.deepEqual(Object.values(after.settings.reconciliationReviews).filter(e=>e.action==="reopen").map(e=>e.targets),[["12345678-1234-4234-8234-123456789001"],["12345678-1234-4234-8234-123456789002"]]);
      const check=openDb(file),writes=check.prepare("SELECT n FROM qa_reconcile_writes").get().n;check.close();console.log("large HTTP batch review writes",writes);
      await serverApi.undo();const restored=await model();assert.deepEqual(restored.txns,before.txns);assert.deepEqual(restored.plans,before.plans);assert.deepEqual(restored.recurringDrafts,before.recurringDrafts);assert.deepEqual(restored.settings.reconciliationReviews,before.settings.reconciliationReviews);assert.deepEqual(restored.settings.assistedPlanning,before.settings.assistedPlanning);
      assert.equal(writes,1,"one authoritative review update per atomic batch");
    }finally{const cleanup=openDb(file);cleanup.exec("DROP TRIGGER qa_count_reconcile; DROP TABLE qa_reconcile_writes");cleanup.close();}
  });
  await caso("HTTP parche válido duplicado y transferencia",async()=>{
    await reset();requests.length=0;
    await serverApi.patchTxns([1,1,"1",4,5],{amount:12.34});
    assert.equal(requests.length,1);
    assert.deepEqual((await model()).txns.map(t=>t.amount),[12.34,10,10,12.34,12.34]);
  });
  await caso("HTTP fecha inválida en segundo libro",async()=>{
    await reset();const before=await model();
    await assert.rejects(()=>serverApi.patchTxns([1,3],{date:"2026-12-24"}));
    assert.deepEqual(await model(),before);
  });
  await caso("HTTP fila de otro hogar no se modifica",async()=>{
    await reset();
    const db=openDb(file);
    db.exec("INSERT INTO household (id,name) VALUES (2,'QA hogar ajeno')");
    db.exec("INSERT INTO txn (id,household_id,month_id,week,section,name,amount,sort_order) VALUES (99,2,1,4,'fijo','QA ajeno',19.99,99)");
    db.close();
    const before=await model();
    await assert.rejects(()=>serverApi.patchTxns([1,99],{paid:true}),/No encontré/);
    await assert.rejects(()=>serverApi.deleteTxns([1,99]),/No encontré/);
    assert.deepEqual(await model(),before);
    const check=openDb(file);
    assert.equal(check.prepare("SELECT amount FROM txn WHERE id=99 AND household_id=2").get().amount,19.99);
    check.close();
  });
  await caso("HTTP parche válido invalida undo anterior en respuesta",async()=>{
    await reset();await serverApi.deleteTxn(3);
    const result=await serverApi.patchTxns([1,4],{paid:true});
    assert.equal(result.undo,null);
    assert.equal((await state()).undo,null);
  });
  await caso("HTTP payload de lote inválido no escribe",async()=>{
    await reset();const before=await model();
    for(const [route,body] of [["/api/txns/batch-delete",{ids:[1,null]}],["/api/txns/batch-patch",{ids:[1,true],patch:{paid:true}}],["/api/txns/batch-patch",{ids:[1],patch:[]}]]){
      assert.equal((await call("POST",route,body)).status,400);
    }
    assert.deepEqual(await model(),before);
  });
  await caso("HTTP guarda local conserva permiso de escritura",async()=>{
    await reset();const before=await model();
    for(const [route,body] of [["/api/txns/batch-delete",{ids:[1]}],["/api/txns/batch-patch",{ids:[1],patch:{paid:true}}]]) {
      const r=await call("POST",route,body,{Origin:"https://example.invalid","Sec-Fetch-Site":"cross-site"});
      assert.equal(r.status,403);
    }
    assert.deepEqual(await model(),before);
  });
} finally {
  globalThis.fetch=realFetch;
  http.kill();
  if(http.exitCode===null)await new Promise(resolve=>http.once("exit",resolve));
  await rm(dir,{recursive:true,force:true});
}
assert.deepEqual(failures,[]);
console.log("PASS AUD-104 HTTP lotes: atomicidad, estado, undo, permisos y error SQL");
}

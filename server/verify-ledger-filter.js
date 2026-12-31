/**
 * Filtros combinables y vistas guardadas de movimientos.
 *
 * Lo que fija: el recorte no cambia el libro; una vista con nombre viaja en
 * settings (Pages, SQLite, importación y unión); recargar o sincronizar la
 * recupera; un JSON viejo sin vistas entra igual.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  clearSelection,
  filterTxns,
  ledgerFilterTotals,
  normalizeLedgerFilter,
  selectAllIds,
  toggleId,
  txnMatchesQuery,
  txnMatchesSection,
} from "../src/ledgerFilter.js";
import {
  emptyLedgerFilter,
  leerLedgerViews,
  normalizeLedgerViews,
  normalizeLedgerViewUpdate,
  nextLedgerViewId,
  remapLedgerViews,
} from "./ledgerViewsSettings.js";
import { normalizeImportModel } from "./importModel.js";
import { loadModel, openDb, replaceModel } from "./db.js";
import { compute } from "./finance.js";
import seed from "./seed-data.json" with { type: "json" };
import { STORAGE_KEY } from "../src/storageSafety.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

const rows = [
  { id: 1, name: "Nómina", section: "ingreso", amount: 1000, notes: "", method: "Banco" },
  { id: 2, name: "Renta", section: "fijo", amount: 400, notes: "casa", method: "Transfer" },
  { id: 3, name: "Café", section: "variable", amount: 5, notes: "mañana", method: "Efectivo" },
];
const ledgerRows = [
  { ...rows[0], monthId: 1, accountId: 2, paid: 1, date: "2026-11-01" },
  { ...rows[1], monthId: 1, accountId: 2, paid: 1, date: "2026-11-02" },
  { ...rows[2], monthId: 2, accountId: null, paid: 0, date: null },
  { id: 4, name: "Súper", section: "variable", amount: 45.2, notes: "", method: "Tarjeta", monthId: 2, accountId: 3, paid: 0, date: "2026-12-03" },
];
const months = [
  { id: 1, year: 2026, month: 11, label: "Nov-2026" },
  { id: 2, year: 2026, month: 12, label: "Dic-2026" },
];

check("query matches name", txnMatchesQuery(rows[0], "nómi"), true);
check("query misses", txnMatchesQuery(rows[0], "xyz"), false);
check("empty query all", txnMatchesQuery(rows[0], ""), true);
check("section all", txnMatchesSection(rows[1], "all"), true);
check("section fijo", txnMatchesSection(rows[1], "fijo"), true);
check("section mismatch", txnMatchesSection(rows[1], "variable"), false);

const filtered = filterTxns(rows, { query: "a", sectionId: "variable" });
check("filter café only", filtered.map((row) => row.id), [3]);

const none = filterTxns(rows, { query: "zzz", sectionId: "all" });
check("filter empty", none.length, 0);

const snapshot = JSON.stringify(ledgerRows);
const combined = filterTxns(ledgerRows, {
  query: "",
  sectionId: "variable",
  fromMonthId: 2,
  toMonthId: 2,
  accountId: 3,
  method: "Tarjeta",
  minAmount: 40,
  maxAmount: 50,
  paid: "pending",
  avisos: "all",
}, { months, avisoIds: new Set([3]) });
check("combined keeps súper", combined.map((row) => row.id), [4]);
check("filters do not mutate rows", JSON.stringify(ledgerRows), snapshot);

const pending = filterTxns(ledgerRows, { paid: "pending" }, { months });
check("pending only", pending.map((row) => row.id), [3, 4]);
const noAccount = filterTxns(ledgerRows, { accountId: "none" }, { months });
check("without account", noAccount.map((row) => row.id), [3]);
const withAvisos = filterTxns(ledgerRows, { avisos: "with" }, { months, avisoIds: new Set([3]) });
check("with avisos", withAvisos.map((row) => row.id), [3]);
const range = filterTxns(ledgerRows, { fromMonthId: 1, toMonthId: 1 }, { months });
check("month range", range.map((row) => row.id), [1, 2]);

const totals = ledgerFilterTotals(combined);
check("filter totals count", totals.count, 1);
check("filter totals outflow", totals.outflow, 45.2);
check("filter totals do not mutate", JSON.stringify(ledgerRows), snapshot);

check("incomplete amount keeps other filters", normalizeLedgerFilter({ query: "cafe", minAmount: "1." }).query, "cafe");

// Incomplete amounts never become confirmed zero or a rounded/negative value.
const uncertainRows = [
  ...ledgerRows,
  ...[null, "12.34", .005, -2, 100_000_001].map((amount, i) => ({ ...ledgerRows[3], id: 10 + i, amount })),
  { ...ledgerRows[3], id: 15, amount: 20, accountId: "03" },
  { ...ledgerRows[3], id: 16, amount: 2, transfer_group_id: 8 },
];
check("monto acotado excluye provisional", filterTxns(uncertainRows,{ accountId:3, minAmount:0, maxAmount:50 },{months}).map(r=>r.id), [4,16]);
check("totales sin importes provisionales ni transferencia legada", ledgerFilterTotals(uncertainRows), {count:11,income:1000,outflow:470.2,net:529.8,unknown:5});
check("cuenta alias no se vuelve canónica", filterTxns(uncertainRows,{accountId:3},{months}).map(r=>r.id),[4,10,11,12,13,14,16]);
check("método inválido no amplía el recorte", filterTxns(ledgerRows,{accountId:3,sectionId:"variable",method:["Tarjeta"]},{months}).length,0);
check("monto inválido no amplía el recorte", filterTxns(ledgerRows,{accountId:3,sectionId:"variable",minAmount:"1e1"},{months}).length,0);
const methodRows=[{...ledgerRows[3],id:20,method:"all"},{...ledgerRows[3],id:21,method:"none"},{...ledgerRows[3],id:22,method:null},{...ledgerRows[3],id:23,method:{label:"Tarjeta"}}];
check("método literal all no abre todas", filterTxns(methodRows,{method:"all",methodLiteral:true},{months}).map(r=>r.id),[20]);
check("método literal none no equivale a vacío", filterTxns(methodRows,{method:"none",methodLiteral:true},{months}).map(r=>r.id),[21]);
check("sin método no incluye un valor roto", filterTxns(methodRows,{method:"none"},{months}).map(r=>r.id),[22]);

let selected = clearSelection();
check("clear empty", selected.size, 0);
selected = toggleId(selected, 2);
check("toggle add", selected.has(2), true);
selected = toggleId(selected, 2);
check("toggle remove", selected.has(2), false);
selected = selectAllIds([1, 3]);
check("select all size", selected.size, 2);
check("select all has 1", selected.has(1), true);

const vista = {
  id: 1,
  name: "Tarjeta sin revisar",
  filter: { ...emptyLedgerFilter(), method: "Tarjeta", paid: "pending" },
};
check("normalize views", normalizeLedgerViews([vista]).map((row) => row.name), ["Tarjeta sin revisar"]);
assert.throws(() => normalizeLedgerViews([{ id: 1, name: "", filter: emptyLedgerFilter() }]), /no válida/);
check("old json without views", leerLedgerViews(undefined), null);
check("remap account id", remapLedgerViews([vista], { accounts: new Map([["3", 9]]) })[0].filter.accountId, "all");
const withAccount = { ...vista, filter: { ...vista.filter, accountId: 3, fromMonthId: 2 } };
check("remap saved account", remapLedgerViews([withAccount], { accounts: new Map([["3", 9]]) })[0].filter.accountId, 9);
check("remap saved month", remapLedgerViews([withAccount], { months: new Map([["2", 8]]) })[0].filter.fromMonthId, 8);

const almacen = () => {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; } };
};
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();

const { clientApi: api, seedToModel, isBlankHousehold, migrateModel } = await import("../src/clientStore.js");
const { mergeModels } = await import("../src/sync/merge.js");
const { buildDataIndex } = await import("../src/simple/buscador.js");
const { vistaCatalogo } = await import("../src/simple/hoyCatalogo.js");

const golden = compute(seedToModel(seed), new Date(2026, 11, 16));
check("seed total paid", golden.debts.totalPaid, 175);
check("seed debt-free", golden.simulator.freeLabel, "Jul-2029");

await api.state();
const before = api.exportModel();
const txnsBefore = JSON.stringify(before.txns);
const soloVista = migrateModel({ ...before, settings: { ...before.settings, ledgerViews: [vista] } });
check("saved view is user data", isBlankHousehold(soloVista), false);
let state = await api.patchSettings({ ledgerViews: [vista] });
check("pages save view", state.settings.ledgerViews?.[0]?.name, "Tarjeta sin revisar");
check("saving a view does not change txns", JSON.stringify(api.exportModel().txns), txnsBefore);
const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
check("reload from storage", migrateModel(stored).settings.ledgerViews?.[0]?.name, "Tarjeta sin revisar");

const local = api.exportModel();
const remote = { ...before, settings: { ...before.settings } };
const merged = mergeModels(before, local, remote);
check("sync keeps saved view", merged.settings.ledgerViews?.[0]?.name, "Tarjeta sin revisar");
check("sync does not change txns", JSON.stringify(merged.txns), txnsBefore);
const longMethod = "Transferencia bancaria desde cuenta nómina";
const longRows = ledgerRows.map(row => row.id === 4 ? {...row, method:longMethod} : row);
check("método largo no borra filtros combinados", filterTxns(longRows, {method:longMethod, accountId:3, sectionId:"variable"}, {months}).map(row=>row.id), [4]);
const sameMonthA = {id:710, kind:"plan", label:"QA Ene 2030", year:2030, month:1};
const sameMonthB = {...sameMonthA, id:711};
const baseMonth = {settings:{}, months:[], txns:[]};
const mergedMonths = mergeModels(baseMonth, {...baseMonth,months:[sameMonthA]}, {...baseMonth,months:[sameMonthB],settings:{ledgerViews:[{...vista,filter:{...vista.filter,fromMonthId:711,toMonthId:711}}]},txns:[{id:901,monthId:711,section:"variable",method:"Tarjeta",paid:0,amount:42}]});
check("mes duplicado reubica inicio de vista",mergedMonths.settings.ledgerViews[0].filter.fromMonthId,710);
check("mes duplicado reubica final de vista",mergedMonths.settings.ledgerViews[0].filter.toMonthId,710);
check("la vista remapeada conserva movimientos",filterTxns(mergedMonths.txns,mergedMonths.settings.ledgerViews[0].filter,{months:mergedMonths.months}).map(t=>t.id),[901]);


const index = buildDataIndex({ ...state, settings: state.settings });
check("search finds saved view", index.some((item) => item.kind === "vista" && item.label === "Tarjeta sin revisar"), true);
const catalogo = vistaCatalogo("vistas-movimientos", state);
check("hoy catalog lists saved view", catalogo.lines.includes("Tarjeta sin revisar"), true);

// Independent offline additions with colliding labels must preserve every filter.
const { guardarChoques, leerChoques } = await import("../src/sync/choques.js");
const named = (id,name,query) => ({id,name,filter:{...emptyLedgerFilter(),query}});
const asViews = list => ({...before,settings:{...before.settings,ledgerViews:list}});
const nameCollision = mergeModels(asViews([]),asViews([named(1,"Pendiente","renta"),named(7,"Pendiente (2)","seguro")]),asViews([named(2,"pendiente","luz")]),[]);
const retained = leerLedgerViews(nameCollision.settings.ledgerViews) || [];
check("merged duplicate labels preserve both distinct filters and preexisting suffix",retained.map(v=>v.filter.query).sort(),["luz","renta","seguro"]);
check("merged labels remain unique",new Set(retained.map(v=>v.name.toLowerCase())).size,3);
api.applySyncedModel(nameCollision);
check("sync persists every renamed filter",api.exportModel().settings.ledgerViews.map(v=>v.filter.query).sort(),["luz","renta","seguro"]);
const longName="X".repeat(40);
const sameId = mergeModels(asViews([]),asViews([named(1,longName,"izq")]),asViews([named(1,longName,"der")]),[]);
const readSame=leerLedgerViews(sameId.settings.ledgerViews)||[];
check("same newly created id and 40-char names preserve both filters",readSame.map(v=>v.filter.query).sort(),["der","izq"]);
check("collision names within write limits",readSame.every(v=>v.name.length<=40),true);
let blockedOverflow=false;
try {
  mergeModels(asViews([]),asViews(Array.from({length:24},(_,i)=>named(i+1,`Local ${i}`,`local ${i}`))),asViews([named(99,"Remote","remote")]),[]);
} catch(err) { blockedOverflow=/24/.test(err.message); }
check("merge over view limit refuses silent loss",blockedOverflow,true);

// A delete+create must not inherit an independently edited old filter.
const tokenA="a".repeat(32), tokenB="b".repeat(32);
const revivedBase=asViews([named(1,"Rent","rent")]);
const revivedRemote=asViews([{...named(1,"Rent","rent"),filter:{...emptyLedgerFilter(),query:"rent",paid:"pending"}}]);
const revivedLocal=asViews([{...named(1,"Groceries","groceries"),creationId:tokenB}]);
const revival=mergeModels(revivedBase,revivedLocal,revivedRemote,[]);
const revived=leerLedgerViews(revival.settings.ledgerViews)||[];
check("replacement and edited deleted legacy view remain independent",revived.map(v=>[v.name,v.filter.paid]).sort(),[["Groceries","all"],["Rent","pending"]]);
check("old id remains old view",revived.find(v=>v.id===1)?.name,"Rent");
check("new operation retains immutable token",revived.find(v=>v.name==="Groceries")?.creationId,tokenB);
check("new anchor allocator no longer reuses deleted small id",nextLedgerViewId([],tokenB)!==1,true);

const taggedBase=asViews([{...named(10,"Rent","rent"),creationId:tokenA}]);
const oldReaderEdit=asViews([{...named(10,"Rent","from old reader")}]);
const taggedMerge=mergeModels(taggedBase,taggedBase,oldReaderEdit,[]);
check("token omitted by legacy reader stays same view",leerLedgerViews(taggedMerge.settings.ledgerViews)?.map(v=>[v.id,v.creationId,v.filter.query]),[[10,tokenA,"from old reader"]]);
const rekeyedSide=asViews([{...named(88,"Rent","from rekeyed device"),creationId:tokenA}]);
const rekeyedMerged=mergeModels(taggedBase,taggedBase,rekeyedSide,[]);
check("same immutable view rekeyed elsewhere aligns to local id",leerLedgerViews(rekeyedMerged.settings.ledgerViews)?.map(v=>[v.id,v.creationId,v.filter.query]),[[10,tokenA,"from rekeyed device"]]);

const rekeyWithAnotherLegacy=asViews([{...named(88,"Rent","rekeyed"),creationId:tokenA},named(10,"Otro","different")]);
const rekeyWithOther=mergeModels(taggedBase,taggedBase,rekeyWithAnotherLegacy,[]);
const rekeyOtherViews=leerLedgerViews(rekeyWithOther.settings.ledgerViews)||[];
check("legacy row reusing old id cannot hide explicit rekeyed token",rekeyOtherViews.map(v=>v.name).sort(),["Otro","Rent"]);
check("explicit original token retains original link",rekeyOtherViews.find(v=>v.id===10)?.creationId,tokenA);

// Both filters are valid individually. A cross-device min/max combination
// is not. The remote financial write must still arrive with a valid view.
const boundsBase=asViews([named(70,"Rango","")]);
const boundsLocal=asViews([{...named(70,"Rango",""),filter:{...emptyLedgerFilter(),minAmount:100}}]);
const boundsRemote=asViews([{...named(70,"Rango",""),filter:{...emptyLedgerFilter(),maxAmount:50}}]);
boundsRemote.settings={...boundsRemote.settings,extraPayment:123.45};
const boundNotices=[];
let bounded;
try { bounded=mergeModels(boundsBase,boundsLocal,boundsRemote,boundNotices); } catch(err) { console.log("bounds merge:",err.message); }
check("independent valid bounds do not block financial sync",bounded?.settings.extraPayment,123.45);
check("atomic filter remains valid",bounded?.settings.ledgerViews[0].filter.minAmount,100);
check("whole remote alternative recoverable",boundNotices.map(n=>[n.lista,n.fila,n.ruta,n.descartado?.maxAmount]),[["settings.ledgerViews",70,["filter"],50]]);
if(bounded){
  const boundModel=guardarChoques(bounded,boundNotices,"2026-12-24T10:00:00.000Z");
  api.applySyncedModel(boundModel);
  const boundConflict=leerChoques(api.exportModel().settings)[0];
  if(boundConflict) await api.resolveSyncConflict(boundConflict.id,{usar:true});
  check("atomic nested resolver applies valid remote bounds",api.exportModel().settings.ledgerViews[0].filter.maxAmount,50);
  check("atomic nested resolver replaces rather than mixes min/max",api.exportModel().settings.ledgerViews[0].filter.minAmount,null);
}
// Deduplication of a calendar month must also remap the saved alternative.
const boundMonthB={id:711,kind:"plan",label:"QA Ene 2030",year:2030,month:1};
const boundMonthA={...boundMonthB,id:710};
const rangeBase={...boundsBase,months:[]};
const rangeHere={...boundsLocal,months:[boundMonthA],settings:{...boundsLocal.settings,ledgerViews:[{...boundsLocal.settings.ledgerViews[0],filter:{...boundsLocal.settings.ledgerViews[0].filter,fromMonthId:710}}]}};
const rangeThere={...boundsRemote,months:[boundMonthB],settings:{...boundsRemote.settings,ledgerViews:[{...boundsRemote.settings.ledgerViews[0],filter:{...boundsRemote.settings.ledgerViews[0].filter,fromMonthId:711}}]}};
const remappedNotices=[];
const remappedMerged=mergeModels(rangeBase,rangeHere,rangeThere,remappedNotices);
check("coalesced month preserves chosen filter reference",remappedMerged.settings.ledgerViews[0].filter.fromMonthId,710);
check("coalesced month preserves remote alternative reference",remappedNotices[0].descartado.fromMonthId,710);

let firstSync;
try { firstSync=mergeModels(boundsBase,boundsLocal,boundsRemote); } catch(err) { console.log("first sync:",err.message); }
check("merge without explicit collector retains filter conflict",leerChoques(firstSync?.settings).some(c=>c.lista==="settings.ledgerViews"&&c.ruta[0]==="filter"),true);

// Resolve a real nested saved-view conflict through the existing client API.
const conflictBase=asViews([named(50,"Editar QA","antes")]);
const conflictHere=asViews([named(50,"Editar QA","izq")]);
const conflictThere=asViews([named(50,"Editar QA","der")]);
const notices=[];
const conflictModel=guardarChoques(mergeModels(conflictBase,conflictHere,conflictThere,notices),notices,"2026-12-24T10:00:00.000Z");
check("atomic nested conflict generated",notices.map(n=>[n.lista,n.fila,n.ruta]),[["settings.ledgerViews",50,["filter"]]]);
api.applySyncedModel(conflictModel);
const notice=leerChoques(api.exportModel().settings)[0];
let resolved=false;
try { await api.resolveSyncConflict(notice.id,{usar:true}); resolved=true; } catch(err) { console.log("nested resolver:",err.message); }
check("nested conflict resolves",resolved,true);
check("nested resolver persisted discarded query",api.exportModel().settings.ledgerViews[0].filter.query,"der");
check("successful resolution removes only its notice",leerChoques(api.exportModel().settings).length,0);

// A later edit is not overwritten by applying a stale conflict.
api.applySyncedModel(conflictModel);
await api.patchSettings({ledgerViews:[named(50,"Editar QA","nuevo")]});
await assert.rejects(api.resolveSyncConflict(notice.id,{usar:true}),/cambió|no existe/);
check("stale conflict leaves newer filter",api.exportModel().settings.ledgerViews[0].filter.query,"nuevo");
check("stale resolution keeps notice",leerChoques(api.exportModel().settings).length,1);

// A previously persisted field-level notice from an older build remains usable.
const legacyNoticeModel=guardarChoques(conflictHere,[{lista:"settings.ledgerViews",fila:50,nombre:"Editar QA",ruta:["filter","query"],queda:"izq",descartado:"der"}],"2026-12-24T10:00:00.000Z");
api.applySyncedModel(legacyNoticeModel);
const legacyNotice=leerChoques(api.exportModel().settings)[0];
await api.resolveSyncConflict(legacyNotice.id,{usar:true});
check("legacy nested field conflict still resolves",api.exportModel().settings.ledgerViews[0].filter.query,"der");

const taggedHere=asViews([{...named(10,"Rent","left"),creationId:tokenA}]);
const taggedThere=asViews([{...named(10,"Rent","right"),creationId:tokenA}]);
const taggedNotices=[];
const taggedConflictModel=guardarChoques(mergeModels(taggedBase,taggedHere,taggedThere,taggedNotices),taggedNotices,"2026-12-24T10:00:00.000Z");
api.applySyncedModel(taggedConflictModel);
const taggedNotice=leerChoques(api.exportModel().settings)[0];
check("conflict retains immutable view identity",taggedNotice.viewCreationId,tokenA);
const movedConflictSnapshot=api.exportModel();
movedConflictSnapshot.settings={...movedConflictSnapshot.settings,ledgerViews:movedConflictSnapshot.settings.ledgerViews.map(view=>({...view,id:88}))};
api.applySyncedModel(movedConflictSnapshot);
await api.resolveSyncConflict(taggedNotice.id,{usar:true});
check("notice resolves same operation after numeric id rekey",api.exportModel().settings.ledgerViews.map(view=>[view.id,view.creationId,view.filter.query]),[[88,tokenA,"right"]]);
api.applySyncedModel(taggedConflictModel);
// Direct ordinary writes cannot mutate an existing immutable identity.
await assert.rejects(async()=>api.patchSettings({ledgerViews:[{...named(10,"New","left"),creationId:tokenB}]}),/identidad/);
await api.patchSettings({ledgerViews:[named(10,"Rent","left")]});
check("legacy-shaped settings write preserves stored token",api.exportModel().settings.ledgerViews[0].creationId,tokenA);
check("update validator on Node path preserves legacy omission",normalizeLedgerViewUpdate([named(10,"Rent","left")],[{...named(10,"Rent","left"),creationId:tokenA}])[0].creationId,tokenA);
// Simulate a valid replacement snapshot arriving from recovery/sync, against
// which an already persisted conflict must not act on an unrelated view.
const replacementSnapshot=api.exportModel();
replacementSnapshot.settings={...replacementSnapshot.settings,ledgerViews:[{...named(10,"New","left"),creationId:tokenB}]};
api.applySyncedModel(replacementSnapshot);
await assert.rejects(api.resolveSyncConflict(taggedNotice.id,{usar:true}),/identidad/);
check("stale notice cannot overwrite a replacement with same field value",api.exportModel().settings.ledgerViews[0].creationId,tokenB);
check("replacement filter unchanged",api.exportModel().settings.ledgerViews[0].filter.query,"left");
assert.throws(()=>normalizeLedgerViews([{...named(1,"Bad",""),creationId:"bad"}]),/no válida/);
assert.throws(()=>normalizeLedgerViews([{...named(1,"A",""),creationId:tokenA},{...named(2,"B",""),creationId:tokenA}]),/identidad/);
const { valorChoque } = await import("../src/sync/textoChoque.js");
check("atomic range notice shows actionable alternative",valorChoque({lista:"settings.ledgerViews",ruta:["filter"]},{...emptyLedgerFilter(),maxAmount:50}),"Máx. $50");

await api.patchSettings({ ledgerViews: null });
check("clearing views removes them", api.exportModel().settings.ledgerViews, undefined);

const dbFile = path.join(os.tmpdir(), `panel-ledger-views-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
try {
  let db = openDb(dbFile);
  const exported = loadModel(db);
  check("sqlite starts without views", exported.settings.ledgerViews, undefined);
  const imported = normalizeImportModel({ ...exported, settings: { ...exported.settings, ledgerViews: [{...vista,creationId:tokenA}] } });
  check("import keeps views", imported.settings.ledgerViews?.[0]?.name, "Tarjeta sin revisar");
  assert.throws(() => normalizeImportModel({ ...exported, settings: { ...exported.settings, ledgerViews: [{ id: 1 }] } }), /no válida/);
  check("old json import", normalizeImportModel({ ...exported, settings: { ...exported.settings } }).settings.ledgerViews, undefined);
  replaceModel(db, imported);
  check("sqlite returns views", loadModel(db).settings.ledgerViews?.[0]?.name, "Tarjeta sin revisar");
  check("sqlite/import preserves optional immutable identity",loadModel(db).settings.ledgerViews?.[0]?.creationId,tokenA);
  db.exec("UPDATE settings SET ledger_views_json = '[{\"id\":1}]'");
  check("broken sqlite ignored", loadModel(db).settings.ledgerViews, undefined);
  db.exec("ALTER TABLE settings DROP COLUMN ledger_views_json");
  db.close();
  db = openDb(dbFile);
  assert.ok(db.prepare("PRAGMA table_info(settings)").all().some((row) => row.name === "ledger_views_json"), "la base local vieja recibe la columna");
  db.close();
} finally {
  fs.rmSync(dbFile, { force: true });
}

const serverSrc = fs.readFileSync(new URL("./index.js", import.meta.url), "utf8");
assert.ok(/normalizeLedgerViewUpdate\(body\.ledgerViews/.test(serverSrc), "PATCH /api/settings valida las vistas");
console.log("ok  PATCH local valida las vistas");

if (failures.length) {
  console.error("\nLedger filter checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll ledger filter checks passed.");

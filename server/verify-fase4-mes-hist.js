/**
 * PF-AUDIT-105: Captura rápida y Gasto rápido buscaban el mes solo entre los
 * meses del plan. Con «Hist Oct-2026» en el libro, un gasto del 20 oct 2026
 * creaba un «Oct-2026» nuevo y el mes quedaba partido en dos libros; desde ahí
 * Pagar deuda también se iba al mes nuevo. Ahora las tres capturas usan la
 * misma regla (plan; si no hay, Historial) y no se crea un segundo mes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const almacen = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k), key: (i) => [...d.keys()][i] ?? null, get length() { return d.size; } }; };
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 30, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [AHORA])); } static now() { return AHORA; } };
const { clientApi: api } = await import("../src/clientStore.js");
const { mesDelLibro } = await import("../src/planMonths.js");
const { mesDeFecha } = await import("../src/debtPayment.js");
let n = 0;

await api.resetToSeed();
for (const m of api.exportModel().months.filter((x) => x.year === 2026 && x.month === 10)) await api.deleteMonth(m.id);
const state = await api.createMonth({ year: 2026, month: 10, kind: "history" });
const oct = state.months.history.find((m) => m.year === 2026 && m.month === 10);
assert.ok(oct, "el hogar trae «Hist Oct-2026»");
assert.ok(!state.months.plan.some((m) => m.year === 2026 && m.month === 10), "y no tiene Oct-2026 en el plan");

// Las tres capturas caen en el mismo mes.
assert.equal(mesDelLibro(state, "2026-10-20")?.id, oct.id, "Captura y Gasto rápido van al Hist");
assert.equal(mesDeFecha(state, "2026-10-20")?.id, oct.id, "Pagar deuda, igual");
n++;

// Con plan y Hist del mismo mes, manda el del plan (como antes en Pagar deuda).
const dic = state.months.plan.find((m) => m.year === 2026 && m.month === 12);
assert.equal(mesDelLibro(state, "2026-12-05")?.id, dic.id);
assert.equal(mesDelLibro({ months: { plan: [dic], history: [{ ...oct, id: 999, year: 2026, month: 12 }] } }, "2026-12-05")?.id, dic.id, "plan antes que Historial");
n++;

// Un mes que no existe en ninguno sigue sin mes (lo crea la captura al guardar).
assert.equal(mesDelLibro(state, "2029-02-10"), null);
assert.equal(mesDelLibro(state, ""), null);
assert.equal(mesDelLibro(state, "abc"), null);
n++;

// Guardar el gasto en el mes que devuelve deja un solo octubre.
await api.createTxn({ monthId: mesDelLibro(state, "2026-10-20").id, week: 3, section: "variable", name: "QA Atrasado", amount: 25, date: "2026-10-20" });
const meses = api.exportModel().months.filter((m) => m.year === 2026 && m.month === 10);
assert.equal(meses.length, 1, "un solo mes de oct 2026");
n++;

// Las capturas usan esa regla.
const fab = readFileSync(new URL("../src/QuickAddFab.jsx", import.meta.url), "utf8");
assert.doesNotMatch(fab, /m\.kind === "plan" &&\s*m\.year/, "Captura rápida ya no busca solo en el plan");
assert.match(fab, /monthForDate\(state, date\)/);
const gasto = readFileSync(new URL("../src/simple/GastoRapido.jsx", import.meta.url), "utf8");
assert.match(gasto, /export const monthForDate = mesDelLibro;/, "Gasto rápido usa la misma regla");
n++;

console.log(`PASS fase4 mes hist: ${n} casos (las tres capturas al Hist, plan primero, sin mes, un solo octubre, pantallas)`);

// AUD-105: los dos caminos de creación también respetan el mes civil;
// los libros duplicados de versiones antiguas siguen siendo legibles.
const { automaticPlanMonthTarget, existingMonthForCreation } = await import("../src/planMonths.js");
const { spawn } = await import("node:child_process");
const { mkdtempSync, rmSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const { fileURLToPath } = await import("node:url");
const { openDb, replaceModel } = await import("./db.js");
const errors = [];
async function caso(label, run) {
  try { await run(); console.log("ok", label); }
  catch (error) { errors.push(label); console.error("RED", label, error.message); }
}
const fixture = api.exportModel();
fixture.months = [
  { id:101, year:2026, month:11, kind:"plan", label:"Nov-2026", sortOrder:202611 },
  { id:102, year:2026, month:12, kind:"history", label:"Hist Dic 2026 (legado)", sortOrder:302612 },
  { id:103, year:2025, month:4, kind:"plan", label:"Abr-2025", sortOrder:202504 },
  { id:104, year:2025, month:4, kind:"history", label:"Hist Abr-2025", sortOrder:302504 },
];
const sampleTxn = fixture.txns.find(txn => txn.name==="QA Atrasado");
fixture.txns = [
  {...sampleTxn,id:201,creationId:"a".repeat(32),monthId:103,date:"2025-04-04",name:"QA Plan viejo"},
  {...sampleTxn,id:202,creationId:"b".repeat(32),monthId:104,date:"2025-04-05",name:"QA Hist viejo"},
];
fixture.settings.monthChoice = "AUTO";
delete fixture.settings.automaticPlanMonth;
fixture.household.name = "QA libros civiles";
await api.importModel(fixture, { replace:true });

async function rechazos(label, model, create) {
  for (const request of [
    { year:2026, month:11, kind:"plan" },
    { year:2026, month:11, kind:"history" },
    { year:2026, month:12, kind:"history" },
    { year:2026, month:12, kind:"plan" },
  ]) {
    await caso(label + " rechaza " + JSON.stringify(request), async () => {
      const before = await model();
      await assert.rejects(async () => create(request), /Ese mes ya existe/);
      assert.deepEqual(await model(), before, "el rechazo no muta el hogar");
    });
  }
  await caso(label + " admite mismo mes en otro año", async () => {
    const before = await model();
    const state = await create({ year:2025, month:12, kind:"plan" });
    assert.ok(state.createdMonthId);
    const after = await model();
    assert.deepEqual(after.months.filter(m => m.year===2025 && m.month===4), before.months.filter(m => m.year===2025 && m.month===4), "los dos libros legados siguen intactos");
    assert.deepEqual(after.txns, before.txns, "movimientos de libros existentes intactos");
    assert.equal(after.months.filter(m => m.year===2025 && m.month===12).length, 1);
  });
}
await caso("objetivo automatico no propone un Hist actual", () => {
  assert.equal(automaticPlanMonthTarget(fixture.months,"2026-12-30",null),null);
  assert.deepEqual(automaticPlanMonthTarget(fixture.months,"2027-01-01",null),{year:2027,month:1,key:"2027-01"});
});
await caso("formularios abren el libro del mes civil sin perder elección legado", () => {
  const books = {plan: fixture.months.filter(row => row.kind === "plan"),history: fixture.months.filter(row => row.kind === "history")};
  assert.equal(existingMonthForCreation(books,2026,12,"plan","Dic-2026")?.id,102);
  assert.equal(existingMonthForCreation(books,2026,11,"history","Hist Nov-2026")?.id,101);
  assert.equal(existingMonthForCreation(books,2025,4,"history","Hist Abr-2025")?.id,104);
  assert.equal(existingMonthForCreation(books,2025,4,"plan","Abr-2025")?.id,103);
  assert.equal(existingMonthForCreation(books,2029,12,"plan","Dic-2029"),null);
});
await caso("almacen automatico deja intacto un Hist actual", async () => {
  const before = api.exportModel();
  assert.equal(await api.ensureCurrentPlanMonth(),null);
  assert.deepEqual(api.exportModel(),before);
});
await api.importModel(fixture, { replace:true });
await rechazos("Pages", () => api.exportModel(), body => api.createMonth(body));

// Ejercicio de HTTP sobre SQLite desechable, sin tocar datos reales.
const path = mkdtempSync(join(tmpdir(),"panel-mes-civil-"));
const dbPath = join(path,"panel.db");
const db = openDb(dbPath);
replaceModel(db,fixture);
db.close();
const port = Number(process.env.VERIFY_PORT || 8867);
const base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath,[fileURLToPath(new URL("./index.js",import.meta.url))],{
  env:{...process.env, DB_PATH:dbPath, PANEL_BACKUPS_DIR:join(path,"backups"), PANEL_HOST:"127.0.0.1", PORT:String(port)},
  stdio:["ignore","ignore","inherit"],
});
async function call(method, route, body) {
  const response = await fetch(base+route,{method,headers:{"Content-Type":"application/json"},body:body==null?undefined:JSON.stringify(body)});
  const data = await response.json();
  if (!response.ok) throw new Error(response.status+" "+data.error);
  return data;
}
try {
  let ready = false;
  for (let i=0;i<60;i++) {
    try { if (server.exitCode===null && (await fetch(base+"/api/health")).ok) { ready=true; break; } }
    catch { /* arrancando */ }
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(ready,"arranca el servidor desechable");
  await rechazos("SQLite HTTP",()=>call("GET","/api/export.json"),body=>call("POST","/api/months",body));
} finally {
  server.kill();
  if(server.exitCode===null) await new Promise(resolve=>server.once("exit",resolve));
  rmSync(path,{recursive:true,force:true});
}
assert.deepEqual(errors,[],"No se deben crear libros duplicados");
console.log("PASS AUD-105: unicidad civil de nuevas creaciones y legado intacto");

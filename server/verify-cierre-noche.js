/**
 * Medianoche y cierre del turno de noche (problemas 4 y 5 de la revisión del user flow).
 *
 * 1) A las 12:00 AM las páginas vuelven a nacer para tomar el día nuevo; un
 *    formulario con algo escrito avisa a draftGuard y el cambio espera.
 * 2) Antes de las 5:00 AM el Cierre propone el día anterior y deja escoger
 *    cualquiera de los últimos 7 días.
 * 3) Un cierre se puede quitar y se deshace como cualquier baja.
 */
import assert from "node:assert/strict";
import { evidenciaCierre } from "../src/simple/cierreEvidencia.js";
import { clearDrafts, hasDrafts, onDraftsChange, setDraft } from "../src/draftGuard.js";
import { CORTE_HORA, cierreDefault, cierreOpciones, diaAnterior, tarjetaCierre, recuperarCierreAyer, fechaCierreEnlace } from "../src/simple/cierreDia.js";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

await check("draftGuard cuenta formularios y avisa al vaciarse", () => {
  clearDrafts();
  const seen = [];
  const stop = onDraftsChange((any) => seen.push(any));
  const a = Symbol("a");
  const b = Symbol("b");
  setDraft(a, true);
  setDraft(b, true);
  assert.equal(hasDrafts(), true);
  setDraft(a, false);
  assert.equal(hasDrafts(), true, "queda otro formulario");
  setDraft(b, false);
  assert.equal(hasDrafts(), false);
  assert.deepEqual(seen, [true, false], "avisa solo al cambiar de nada a algo y de vuelta");
  stop();
});

await check("antes de las 5:00 AM el Cierre propone el día anterior", () => {
  assert.equal(CORTE_HORA, 5);
  assert.equal(cierreDefault("2026-12-19", new Date(2026, 11, 19, 0, 30)), "2026-12-18");
  assert.equal(cierreDefault("2026-12-19", new Date(2026, 11, 19, 4, 59)), "2026-12-18");
  assert.equal(cierreDefault("2026-12-19", new Date(2026, 11, 19, 5, 0)), "2026-12-19");
  assert.equal(cierreDefault("2026-12-19", new Date(2026, 11, 19, 21, 0)), "2026-12-19");
  assert.equal(diaAnterior("2027-01-01"), "2026-12-31");
});

await check("las opciones van de hoy hacia atrás y dicen cuáles están cerradas", () => {
  const week = [];
  for (let d = 13; d <= 19; d += 1) week.push({ date: `2026-12-${d}`, closed: d === 18, mood: d === 18 ? "planeado" : null, note: null });
  const options = cierreOpciones(week, "2026-12-19");
  assert.equal(options.length, 7);
  assert.equal(options[0].date, "2026-12-19");
  assert.match(options[0].label, /^Hoy, sábado 19 de diciembre$/);
  assert.match(options[1].label, /^Ayer, viernes 18 de diciembre$/);
  assert.equal(options[1].closed, true);
  assert.match(options[2].label, /^Jueves 17 de diciembre$/);
});

await check("la tarjeta de Hoy mira la noche que vas a cerrar", () => {
  const week = [
    { date: "2026-12-18", closed: true, mood: "planeado", note: null },
    { date: "2026-12-19", closed: false, mood: null, note: null },
  ];
  const journal = { today: null, week };
  // 2:00 AM, la noche ya cerrada: la tarjeta no invita a cerrar.
  const madrugada = tarjetaCierre(journal, "2026-12-19", new Date(2026, 11, 19, 2, 0));
  assert.deepEqual(madrugada, { date: "2026-12-18", noche: true, closed: true, mood: "planeado" });
  // 2:00 AM sin cierre de anoche: invita a cerrar ayer.
  const sinCerrar = tarjetaCierre({ today: null, week: [{ date: "2026-12-18", closed: false }] }, "2026-12-19", new Date(2026, 11, 19, 2, 0));
  assert.equal(sinCerrar.noche, true);
  assert.equal(sinCerrar.closed, false);
  // Desde las 5:00 AM se comporta como antes: mira el cierre de hoy.
  const manana = tarjetaCierre(journal, "2026-12-19", new Date(2026, 11, 19, 5, 0));
  assert.deepEqual(manana, { date: "2026-12-19", noche: false, closed: false, mood: null });
  const hoyCerrado = tarjetaCierre({ today: { mood: "ambos" }, week }, "2026-12-19", new Date(2026, 11, 19, 21, 0));
  assert.deepEqual(hoyCerrado, { date: "2026-12-19", noche: false, closed: true, mood: "ambos" });
  // Sin diario no falla.
  assert.equal(tarjetaCierre(null, "2026-12-19", new Date(2026, 11, 19, 2, 0)).closed, false);
});

await check("recuperar ayer tras el corte solo con evidencia real de cierre pendiente", () => {
  const today="2026-12-19", ayer="2026-12-18";
  const journal={today:null,week:[{date:ayer,closed:false},{date:today,closed:false}]};
  const at5=new Date(2026,11,19,5,0);
  assert.equal(recuperarCierreAyer(journal,today,[],new Date(2026,11,19,4,59)),null);
  assert.equal(recuperarCierreAyer(journal,today,[],at5),ayer);
  assert.equal(recuperarCierreAyer(journal,today,[{section:"ingreso",amount:10}],at5),ayer);
  assert.equal(recuperarCierreAyer(journal,today,[{section:"variable",amount:0.01}],at5),null);
  assert.equal(recuperarCierreAyer(journal,today,[{section:"variable",amount:0.01,transferLeg:"out"}],at5),ayer);
  assert.equal(recuperarCierreAyer({...journal,today:{mood:"planeado"}},today,[],at5),null);
  assert.equal(recuperarCierreAyer({...journal,week:[{date:ayer,closed:true}]},today,[],at5),null);
  assert.equal(recuperarCierreAyer({today:null,week:[]},today,[],at5),null);
  assert.equal(fechaCierreEnlace(journal.week,today,"#/hoy/cierre#cierre-"+ayer),ayer);
  assert.equal(fechaCierreEnlace(journal.week,today,"#/inmersiva/hoy/cierre#cierre-"+ayer),ayer);
  assert.equal(fechaCierreEnlace(journal.week,today,"#/hoy/cierre#cierre-2026-12-20"),null);
  assert.equal(fechaCierreEnlace(journal.week,today,"#/hoy/cierre#cierre-2026-02-30"),null);
});
await check("cerrar un día pasado y quitarlo (con deshacer)", async () => {
  const state = await clientApi.state();
  const ayer = diaAnterior(state.today);
  let next = await clientApi.saveJournal({ date: ayer, mood: "impulsivo", note: "turno largo" });
  const entry = next.journal.week.find((day) => day.date === ayer);
  assert.equal(entry.mood, "impulsivo");
  assert.equal(next.journal.today, null, "hoy sigue sin cierre");
  clientApi.beginUndoGroup("quitar");
  next = await clientApi.deleteJournal(ayer);
  clientApi.beginUndoGroup(null);
  assert.equal(next.journal.week.find((day) => day.date === ayer).closed, false);
  assert.ok(next.undo, "se puede deshacer");
  next = await clientApi.undo();
  assert.equal(next.journal.week.find((day) => day.date === ayer).mood, "impulsivo");
});

await check("Cierre: entradas, salidas y categorías exactas con evidencia provisional",()=>{
 const date="2026-12-18",month={kind:"plan",year:2026,month:12};
 const rows=[{id:1,section:"ingreso",name:"Cobro",amount:100.03,date},{id:2,section:"variable",name:"Comida",amount:10.02,date},{id:3,section:"fijo",name:"Renta",amount:20.01,date}];
 const state={ledger:[{month,transactions:rows}]};
 const known=evidenciaCierre(state,date);
 assert.deepEqual([known.income,known.expense,known.net],[100.03,30.03,70]);
 assert.equal(known.largest.txn.id,3);
 assert.equal(evidenciaCierre(state,"2026-12-17").net,null);
 const damaged={ledger:[{month,transactions:[...rows,{id:4,section:"variable",name:"NA",amount:.005,date},{id:5,section:"variable",name:"Sin fecha",amount:2,date:"2026-12-00"}]}]};
 const result=evidenciaCierre(damaged,date);
 assert.equal(result.expense,30.03);assert.equal(result.net,null);assert.equal(result.pending.length,2);
 const alias={ledger:[{month,transactions:[...rows,{id:"2",section:"variable",name:"Aliased",amount:1,date}]}]};
 assert.equal(evidenciaCierre(alias,date).pending.length,2);
 assert.deepEqual(state.ledger[0].transactions,rows);
});

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-cierre-noche: ok");

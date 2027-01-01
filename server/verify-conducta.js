/**
 * Hoy › Patrones, Hábito y Retos (src/simple/conducta.js + server/retosSettings.js).
 *
 * Lo que fija este archivo:
 *  - Patrones se queda escondido con menos de 14 días registrados y, desde 14,
 *    cuenta bien el día de la semana, las categorías y la hora de lo impulsivo.
 *  - Hábito cuenta los últimos 30 días; la racha sale del diario.
 *  - Retos: sin impulsos (en curso, roto, logrado, días sin marca) y de
 *    categoría (roto, logrado), por empezar, dejado y sin datos.
 *  - Lista de 48 h con un reloj fijo: esperando → decide → comprar / no, y
 *    «Cambiar» vuelve a pedir decisión. Lo no comprado suma lo ahorrado.
 *  - De patrón a reto: la categoría que se disparó, o la que ya se pasó.
 *  - Lo que se guarda pasa por una sola validación (normalizeRetos) que
 *    rechaza basura, y la lectura (leerRetos) nunca tumba el panel.
 *  - Ida y vuelta: clientStore (Pages), importación JSON y SQLite, incluida
 *    una base vieja sin la columna.
 *  - buildJournal entrega `history` (90 días, solo marcas válidas, en orden).
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { buildJournal } from "./plansJournal.js";
import { openDb, loadModel, replaceModel } from "./db.js";
import { normalizeImportModel } from "./importModel.js";
import { MAX_ESPERA, MAX_RETOS, leerRetos, normalizeRetos } from "./retosSettings.js";
import {
  MIN_DIAS_PATRONES,
  agregarEspera,
  crearReto, editarReto, eliminarReto, marcarReto, detalleDiasReto,
  decidirEspera,
  dejarReto,
  estadoEspera,
  habito,
  listaEspera,
  listaRetos,
  patrones,
  progresoReto,
  retosGuardados,
  sugerenciaReto,
  sumaDias,
} from "../src/simple/conducta.js";

const ok = (label) => console.log(`ok  ${label}`);
const TODAY = "2026-12-18"; // viernes
const fail = (message) => {
  throw new Error(message);
};
const noNaN = (value, label) => assert.ok(!JSON.stringify(value ?? null).includes("NaN"), `NaN en ${label}`);

const month = (txns) => ({ month: { id: 1, year: 2026, month: 12 }, transactions: txns });
let txnId=0;
const txn = (date, section, name, amount, time = null, extra = {}) => ({ id:++txnId, date, section, name, amount, time, ...extra });

// --- 1. Patrones ------------------------------------------------------------------

/** 14 días, del 5 al 18 de diciembre. Viernes 11 y 18 impulsivos, sábado 12 «ambos». */
function historia(n = 14) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const date = sumaDias(TODAY, -i);
    const mood = date === "2026-12-11" || date === "2026-12-18" ? "impulsivo" : date === "2026-12-12" ? "ambos" : "planeado";
    rows.push({ date, mood });
  }
  return rows;
}

const ledger = [
  month([
    txn("2026-12-11", "variable", "Comida fuera", 40, "22:15"),
    txn("2026-12-18", "variable", "comida fuera", 25, "01:30"),
    txn("2026-12-12", "variable", "Ropa", 60, "15:00"),
    txn("2026-12-11", "fijo", "Renta", 100),
    txn("2026-12-06", "variable", "Super", 30, "10:00"),
    // No cuentan: transferencia, ingreso, monto cero, fecha mala.
    txn("2026-12-11", "variable", "Mover dinero", 500, "12:00", { transferGroupId: 3 }),
    txn("2026-12-11", "ingreso", "Pago", 900, "09:00"),
    txn("2026-12-11", "variable", "Cero", 0, "09:00"),
    txn("2026-13-40", "variable", "Mala", 70, "09:00"),
  ]),
];

const state = {
  today: TODAY,
  journal: {
    streak: 14,
    history: [
      ...historia(),
      { date: sumaDias(TODAY, -120), mood: "impulsivo" }, // fuera de 90 días
      { date: "2026-12-01", mood: "feliz" }, // marca que no existe
      { date: "no", mood: "impulsivo" },
      null,
    ],
  },
  ledger,
  budget: { variable: { lines: [] } },
  settings: {},
};

const before = JSON.stringify(state);
const escondido = patrones({ ...state, journal: { history: historia(MIN_DIAS_PATRONES - 1) } });
assert.equal(escondido.visible, false);
assert.equal(escondido.dias, 13);
assert.equal(escondido.faltan, 1);
assert.deepEqual(escondido.porDia, []);
ok("Patrones se queda escondido con 13 días y dice cuántos faltan");

const p = patrones(state);
assert.equal(JSON.stringify(state), before, "Patrones cambió el estado");
assert.equal(p.visible, true);
assert.equal(p.dias, 14, "el día de hace 120, la marca rara y la fecha mala no cuentan");
assert.equal(p.impulsivos, 3);
const viernes = p.porDia.find((slot) => slot.label === "Viernes");
assert.deepEqual([viernes.registrados, viernes.impulsivos], [2, 2]);
const sabado = p.porDia.find((slot) => slot.label === "Sábado");
assert.deepEqual([sabado.registrados, sabado.impulsivos], [2, 1]);
assert.deepEqual(p.peorDia, { label: "Viernes", impulsivos: 2, registrados: 2 });
assert.equal(p.porDia.reduce((sum, slot) => sum + slot.registrados, 0), 14);
ok("Patrones desde 14 días: el viernes sale como el peor día");

assert.deepEqual(p.categorias.map((row) => [row.name, row.total, row.count]), [
  ["Renta", 100, 1],
  ["Comida fuera", 65, 2],
  ["Ropa", 60, 1],
]);
assert.ok(!p.categorias.some((row) => row.name === "Super"), "un gasto de un día planeado no sale");
ok("en qué se va el dinero los días impulsivos, sin transferencias ni ingresos");

const franja = Object.fromEntries(p.franjas.map((slot) => [slot.id, [slot.total, slot.count]]));
assert.deepEqual(franja, { madrugada: [25, 1], manana: [0, 0], tarde: [60, 1], noche: [40, 1] });
assert.deepEqual(p.promedio, { impulsivo: 75, planeado: 2.73 });
ok("la hora del gasto impulsivo y el promedio por día impulsivo contra planeado");

// Corrupt rows cannot produce a spending pattern, a mood day or a false spike.
const malformedPatterns={...state,ledger:[month([
  txn("2026-12-11","variable","Delivery QA",10.01,"22:15:30"),
  txn("2026-12-11","variable","Delivery QA","1e2","22:15"),
  txn("2026-12-11-extra","variable","Delivery QA",30,"22:15"),
  txn("2026-12-11","variable","Delivery QA",.005,"22:15"),
  txn("2026-12-11","variable","Transfer QA",500,"22:15",{transfer_group_id:8}),
  txn("2026-12-11","variable","Duplicado QA",40,"22:15",{id:900}),
  txn("2026-12-11","variable","Duplicado QA",40,"22:15",{id:"900"}),
  txn("2026-12-11","variable","Hora QA",4.01,"23:99"),
  txn("2026-12-20","variable","Futuro QA",900,"22:15")
])]};
const knownPatterns=patrones(malformedPatterns);
assert.deepEqual(knownPatterns.categorias.map(x=>[x.name,x.total]),[["Delivery QA",10.01],["Hora QA",4.01]]);
assert.equal(knownPatterns.gastosIncompletos,5);
assert.equal(knownPatterns.franjas.find(x=>x.id==="noche").total,10.01,"hora inválida no inventa franja");
assert.equal(patrones({...malformedPatterns,journal:{history:[]}}).gastosIncompletos,5,"la advertencia no depende de tener 14 días");


const h = habito(state);
assert.deepEqual(h, { registrados: 14, impulsivos: 3, planeados: 11, racha: 14 });
assert.deepEqual(habito({ today: TODAY, journal: { streak: "x", history: [] } }), { registrados: 0, impulsivos: 0, planeados: 0, racha: 0 });
ok("Hábito: 30 días y la racha del diario");

// --- 2. Retos ----------------------------------------------------------------------

const reto = (extra) => ({ id: 1, tipo: "sin-impulsos", inicio: "2026-12-13", dias: 7, dejado: false, ...extra });

const roto = progresoReto(reto(), state);
assert.equal(roto.estado, "roto");
assert.equal(roto.rotoEl, "2026-12-18");

const limpio = {
  today: TODAY,
  journal: { history: ["2026-12-13", "2026-12-14", "2026-12-16", "2026-12-17", "2026-12-05", "2026-12-06", "2026-12-07"].map((date) => ({ date, mood: "planeado" })) },
};
const curso = progresoReto(reto(), limpio);
assert.deepEqual(
  [curso.estado, curso.dia, curso.limpios, curso.sinMarca, curso.faltan, curso.fin],
  ["en-curso", 6, 4, 1, 1, "2026-12-19"],
  "el 15 sin marca cuenta como día sin marca; hoy todavía no",
);
assert.equal(progresoReto(reto({ inicio: "2026-12-05", dias: 3 }), limpio).estado, "logrado");
const despues = progresoReto(reto({ inicio: "2026-12-20" }), limpio);
assert.deepEqual([despues.estado, despues.empiezaEn], ["por-empezar", 2]);
assert.equal(progresoReto(reto({ dejado: true }), limpio).estado, "dejado");
assert.equal(progresoReto(reto({ inicio: "2026-08-01", dias: 3 }), limpio).estado, "sin-datos");
assert.equal(progresoReto(reto({ inicio: "2026-02-30" }), limpio).estado, "sin-datos");
ok("reto sin impulsos: en curso, roto, logrado, por empezar, dejado y sin datos");
const pasado = reto({ inicio: "2026-11-01" });
const estadoPasado = (history) => ({ today: "2026-11-08", journal: { history } });
const todos = Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-0${i + 1}`, mood: "planeado" }));
const sinCierres = progresoReto(pasado, estadoPasado([]));
assert.deepEqual(
  [sinCierres.estado, sinCierres.motivo, sinCierres.limpios, sinCierres.sinMarca],
  ["sin-datos", "cierres-incompletos", 0, 7],
  "no registrar nada no prueba un reto logrado",
);
const incompleto = progresoReto(pasado, estadoPasado(todos.slice(0, 6)));
assert.deepEqual([incompleto.estado, incompleto.limpios, incompleto.sinMarca], ["sin-datos", 6, 1]);
assert.equal(progresoReto(pasado, estadoPasado(todos)).estado, "logrado", "completar evidencia confirma el logro");
assert.equal(progresoReto(pasado, { ...estadoPasado(todos.slice(0, 6)), today: "2026-11-07" }).estado, "en-curso", "el último día aún está en curso");
for (const mood of ["impulsivo", "ambos"]) {
  const prueba = progresoReto(pasado, estadoPasado([{ date: "2026-11-04", mood }]));
  assert.deepEqual([prueba.estado, prueba.rotoEl], ["roto", "2026-11-04"], "un cierre impulsivo prueba fallo incluso con días sin cerrar");
}
ok("reto sin impulsos terminado: evidencia incompleta no se convierte en éxito");


const cat = (limite) => ({ id: 2, tipo: "categoria", inicio: "2026-12-11", dias: 7, dejado: false, categoria: "Comida fuera", seccion: "variable", limite });
const logrado = progresoReto(cat(100), state);
assert.deepEqual(
  [logrado.estado, logrado.gastado, logrado.restante, logrado.fin],
  ["logrado", 40, 60, "2026-12-17"],
  "lo del 18 ya cae fuera del reto",
);
const rotoCat = progresoReto(cat(30), state);
assert.deepEqual([rotoCat.estado, rotoCat.gastado, rotoCat.restante], ["roto", 40, 0]);
assert.equal(progresoReto({ ...cat(100), dias: 14 }, state).gastado, 65, "en curso cuenta hasta hoy");
assert.equal(progresoReto({ ...cat(100), dias: 14 }, state).estado, "en-curso");
ok("reto de categoría: logrado, roto y en curso, por sección y nombre");
// Una transferencia histórica no es gasto; un monto corrupto no prueba éxito.
const challengeEvidence = (rows, today = TODAY) => ({
  ...state, today, ledger: [month(rows)],
});
const validSpend = txn("2026-12-12", "variable", "Comida fuera", 49.99);
const legacyTransfer = txn("2026-12-12", "variable", "Comida fuera", 100, null, { transfer_group_id: 8 });
const uncertainSpend = txn("2026-12-13", "variable", "Comida fuera", "1e2");
const wrongDateSpend = txn("2026-12-32", "variable", "Comida fuera", 100);
const unrelated = txn("2026-12-13", "variable", "Ropa", "1e2");
const future = txn("2026-12-19", "variable", "Comida fuera", 100);
const exact = progresoReto(cat(50), challengeEvidence([validSpend, legacyTransfer, unrelated, future]));
assert.deepEqual([exact.estado, exact.gastado, exact.restante], ["logrado", 49.99, 0.01], "transferencia y futuro no rompen un reto");
for (const bad of [uncertainSpend, wrongDateSpend, {...uncertainSpend, amount: 0.001}, {...uncertainSpend, amount: null}, {...uncertainSpend, amount: -1}]) {
  const result = progresoReto(cat(50), challengeEvidence([validSpend, bad]));
  assert.deepEqual([result.estado, result.motivo, result.gastado, result.restante, result.incompletos], ["sin-datos", "gastos-incompletos", 49.99, null, 1]);
}
const activeUncertain = progresoReto({...cat(50), dias: 14}, challengeEvidence([validSpend, uncertainSpend]));
assert.deepEqual([activeUncertain.estado, activeUncertain.restante, activeUncertain.incompletos], ["en-curso", null, 1]);
const knownBreach = progresoReto(cat(49.98), challengeEvidence([validSpend, uncertainSpend]));
assert.deepEqual([knownBreach.estado, knownBreach.gastado, knownBreach.restante], ["roto", 49.99, 0]);
const oldUndated = {month: {id: 2, year: 2026, month: 10}, transactions: [wrongDateSpend]};
const scope = progresoReto(cat(50), {...challengeEvidence([validSpend]), ledger:[month([validSpend]), oldUndated]});
assert.equal(scope.estado, "logrado", "una fecha inválida en otro mes no bloquea este reto");
const duplicate = {...validSpend, id:String(validSpend.id)};
const identityUncertain = progresoReto(cat(50), challengeEvidence([validSpend, duplicate]));
assert.deepEqual([identityUncertain.estado, identityUncertain.incompletos, identityUncertain.gastado], ["sin-datos", 2, 0], "las dos identidades alias no prueban gasto ni cumplimiento");
const creation = "000000000000000000000000000000aa";
const sameCreation = progresoReto(cat(50), challengeEvidence([{...validSpend,creationId:creation},{...validSpend,id:999,creationId:creation}]));
assert.deepEqual([sameCreation.estado, sameCreation.incompletos, sameCreation.gastado], ["sin-datos", 2, 0]);
ok("reto de categoría: evidencia exacta, transferencias antiguas, fecha/monto desconocidos y límite probado");

// PF-AUDIT-092: an unclassified expense could belong to the challenge.
// Its amount is evidence to review, not spent in this category by guessing.
const uncategorized=txn("2026-12-13","variable",null,10.01);
const unclear=progresoReto(cat(50),challengeEvidence([validSpend,uncategorized]));
assert.deepEqual([unclear.estado,unclear.gastado,unclear.restante,unclear.sinCategoria,unclear.sinCategoriaMonto],
 ["sin-datos",49.99,null,1,10.01],"unclassified spend cannot silently grant a successful challenge");
const pendingClass=progresoReto({...cat(50),dias:14},challengeEvidence([validSpend,uncategorized]));
assert.deepEqual([pendingClass.estado,pendingClass.restante,pendingClass.sinCategoriaMonto],["en-curso",null,10.01]);
assert.equal(progresoReto(cat(50),challengeEvidence([validSpend,{...uncategorized,name:"Ropa"}])).estado,"logrado","another confirmed category clears uncertainty");
assert.equal(progresoReto(cat(50),challengeEvidence([validSpend,{...uncategorized,name:"Comida fuera"}])).estado,"roto","actual classification can prove breach");
assert.equal(progresoReto(cat(49.98),challengeEvidence([validSpend,uncategorized])).estado,"roto","already proven breach remains a breach");
for(const ignored of [{...uncategorized,section:"fijo"},{...uncategorized,transfer_group_id:8},{...uncategorized,date:"2026-12-18"},{...uncategorized,amount:0}]){
 assert.equal(progresoReto(cat(50),challengeEvidence([validSpend,ignored])).estado,"logrado","irrelevant, transferred, out-of-window, or genuine zero");
}
for(const unresolved of [{...uncategorized,amount:null},{...uncategorized,date:"2026-12-32"},{...uncategorized,name:"   ",amount:1.005}]){
 const result=progresoReto(cat(50),challengeEvidence([validSpend,unresolved]));
 assert.deepEqual([result.estado,result.restante,result.sinCategoria,result.sinCategoriaMonto,result.sinCategoriaImportesPendientes],["sin-datos",null,1,0,1]);
}
ok("reto: categoría sin asignar no otorga logro, sin presumir destino ni importe");



const conRetos = { ...state, settings: { retos: { retos: [reto({ id: 1, dejado: true }), { ...cat(100), dias: 14 }], espera: [] } } };
assert.deepEqual(listaRetos(conRetos).map(({ progreso }) => progreso.estado), ["en-curso", "dejado"]);
assert.deepEqual(retosGuardados({ settings: { retos: { retos: [{ id: -1 }] } } }), { retos: [], espera: [] });
ok("la lista pone los activos primero; lo guardado roto cuenta como vacío");

// --- 3. Lista de espera de 48 h ------------------------------------------------------

const creado = "2026-12-16T10:00:00.000Z";
const item = { id: 1, nombre: "Tenis", monto: 120, creado, decision: null, decidido: null };
assert.deepEqual(estadoEspera(item, "2026-12-17T10:00:00.000Z"), { estado: "esperando", horasFaltan: 24 });
assert.deepEqual(estadoEspera(item, "2026-12-18T09:30:00.000Z"), { estado: "esperando", horasFaltan: 1 });
assert.deepEqual(estadoEspera(item, "2026-12-18T10:00:00.000Z"), { estado: "decide", horasFaltan: 0 });
assert.deepEqual(estadoEspera({ ...item, decision: "comprar" }, "2026-12-18T10:00:00.000Z"), { estado: "comprar" });
assert.deepEqual(estadoEspera({ ...item, decision: "no" }, "2026-12-18T10:00:00.000Z"), { estado: "no" });
assert.equal(estadoEspera({ ...item, creado: "mañana" }, new Date()).estado, "decide", "una hora mala no deja nada atorado");
ok("48 h con un reloj fijo: esperando, decide, comprar y no");

let retos = agregarEspera({ today: TODAY }, { nombre: "  Tenis   nuevos ", monto: "120" }, new Date(creado));
assert.deepEqual(retos.espera, [{ id: 1, nombre: "Tenis nuevos", monto: 120, creado, decision: null, decidido: null }]);
retos = agregarEspera({ today: TODAY, settings: { retos } }, { nombre: "Audífonos", monto: "" }, new Date("2026-12-17T20:00:00.000Z"));
assert.equal(retos.espera[1].id, 2);
assert.equal(retos.espera[1].monto, null);
retos = decidirEspera({ today: TODAY, settings: { retos } }, 1, "no");
assert.deepEqual([retos.espera[0].decision, retos.espera[0].decidido], ["no", TODAY]);
const now = "2026-12-18T12:00:00.000Z";
let lista = listaEspera({ settings: { retos } }, now);
assert.deepEqual(lista.items.map((row) => [row.item.nombre, row.estado]), [["Audífonos", "esperando"], ["Tenis nuevos", "no"]]);
assert.deepEqual([lista.ahorrado, lista.noCompradas, lista.porDecidir], [120, 1, 0]);
retos = decidirEspera({ today: TODAY, settings: { retos } }, 1, null);
assert.deepEqual([retos.espera[0].decision, retos.espera[0].decidido], [null, null], "Cambiar vuelve a pedir decisión");
lista = listaEspera({ settings: { retos } }, now);
assert.deepEqual([lista.ahorrado, lista.porDecidir], [0, 1]);
retos = decidirEspera({ today: TODAY, settings: { retos } }, 1, "comprar");
assert.equal(listaEspera({ settings: { retos } }, now).items.find((row) => row.item.id === 1).estado, "comprar");
assert.throws(() => agregarEspera({ today: TODAY }, { nombre: "   ", monto: 5 }, new Date()), /Escribe/);
assert.throws(() => agregarEspera({ today: TODAY }, { nombre: "X", monto: -5 }, new Date()), /monto/);
assert.throws(() => decidirEspera({ settings: { retos } }, 1, "no", "nunca"), /día/);
ok("anotar, decidir, cambiar de idea; lo no comprado suma lo ahorrado");

let nuevos = crearReto({ today: TODAY }, { tipo: "sin-impulsos", dias: 7 });
assert.deepEqual(nuevos.retos, [{ id: 1, tipo: "sin-impulsos", inicio: TODAY, dias: 7, dejado: false }]);
assert.throws(() => crearReto({ today: TODAY, settings: { retos: nuevos } }, { tipo: "categoria", dias: "14", categoria: "Delivery", limite: "50.555" }), /no queda claro/);
nuevos = crearReto({ today: TODAY, settings: { retos: nuevos } }, { tipo: "categoria", dias: "14", categoria: "Delivery", limite: "50.56" });
assert.deepEqual(nuevos.retos[1], { id: 2, tipo: "categoria", inicio: TODAY, dias: 14, dejado: false, categoria: "Delivery", seccion: "variable", limite: 50.56 });
nuevos = dejarReto({ settings: { retos: nuevos } }, 1);
assert.equal(nuevos.retos[0].dejado, true);
assert.equal(nuevos.retos[1].dejado, false);
assert.throws(() => crearReto({ today: TODAY }, { tipo: "sin-impulsos", dias: 5 }), /días/);
assert.throws(() => crearReto({ today: TODAY }, { tipo: "categoria", dias: 7, categoria: "", limite: 5 }), /categoría/);
assert.throws(() => crearReto({ today: TODAY }, { tipo: "magia", dias: 7 }), /Tipo/);
assert.throws(() => crearReto({}, { tipo: "sin-impulsos", dias: 7 }), /día/);
ok("crear y dejar retos; lo que no vale no se guarda");

// --- 4. De patrón a reto ---------------------------------------------------------------

const subida = {
  today: TODAY,
  ledger: [month([
    txn("2026-12-14", "variable", "Delivery", 50),
    txn("2026-12-16", "variable", "Delivery", 40),
    txn("2026-12-01", "variable", "Delivery", 30),
    txn("2026-12-15", "variable", "Super", 30),
    txn("2026-11-25", "variable", "Super", 90),
    txn("2026-12-17", "fijo", "Renta", 900),
    txn("2026-12-18","variable","Ropa",200.01),
  ])],
  budget: { variable: { lines: [{ name: "Ropa", status: "⚠ Te pasaste", monthlyAmount: 200 }] } },
};
assert.deepEqual(sugerenciaReto(subida), { motivo: "subio", categoria: "Delivery", seccion: "variable", semana: 90, promedio: 10, limite: 10, dias: 7 });
const yaActivo = { ...subida, settings: { retos: { retos: [{ id: 1, tipo: "categoria", inicio: "2026-12-17", dias: 7, categoria: "delivery", seccion: "variable", limite: 10 }] } } };
assert.deepEqual(sugerenciaReto(yaActivo), { motivo: "pasado", categoria: "Ropa", seccion: "variable", semana: null, promedio: null, limite: 50, dias: 7 });
assert.equal(sugerenciaReto({ ...yaActivo, budget: {} }), null);
assert.equal(sugerenciaReto({ today: TODAY, ledger: [month([txn("2026-12-17", "variable", "Café", 15)])] }), null, "una subida de menos de $20 no es patrón");
ok("de patrón a reto: la categoría que subió, si no la que ya se pasó, y nada si ya hay reto");

const falseSpike={today:TODAY,ledger:[month([
 txn("2026-12-14","variable","Delivery QA","1e2"),txn("2026-12-01","variable","Delivery QA",30)
])]};
assert.equal(sugerenciaReto(falseSpike),null,"el monto inválido no prueba una subida");
const uncertainSpike={today:TODAY,ledger:[month([
 txn("2026-12-14","variable","Delivery QA",90),txn("2026-12-01","variable","Delivery QA",30),
 txn("2026-12-32","variable","Delivery QA",50)
])]};
assert.equal(sugerenciaReto(uncertainSpike),null,"un dato relevante no verificable impide recomendar un tope");
assert.equal(sugerenciaReto({today:TODAY,ledger:[month([txn("2026-12-14","variable","Sin historial QA",90)])]}),null,"sin base previa no se inventa una semana normal de $0");
assert.equal(sugerenciaReto({...falseSpike,budget:{variable:{lines:[{name:"Delivery QA",status:"⚠ Te pasaste",monthlyAmount:50}]}}}),null,"no recicla la misma categoría provisional por fallback");
assert.equal(sugerenciaReto({today:TODAY,budget:{variable:{lines:[{name:"Ropa",status:"⚠ Te pasaste",monthlyAmount:"1e2"}]}}}),null,"límite legado inválido no da sugerencia");
const fallbackBase={today:TODAY,activeMonth:{kind:"plan",year:2026,month:12},budget:{variable:{lines:[{name:"Ropa",status:"⚠ Te pasaste",monthlyAmount:100}]}}};
const plannedOnly={...fallbackBase,ledger:[month([txn("2026-12-20","variable","Ropa",110)])]};
assert.equal(sugerenciaReto(plannedOnly),null,"un gasto previsto no prueba que ya te pasaste");
const actualOver={...fallbackBase,ledger:[month([txn("2026-12-15","variable","Ropa",100.01)])]};
assert.equal(sugerenciaReto(actualOver)?.limite,25,"un centavo observado por encima del límite sí prueba el exceso");
assert.equal(sugerenciaReto({...actualOver,activeMonth:{kind:"plan",year:2026,month:11}}),null,"el estado de otro mes no da consejo de este");
const split={...actualOver,budget:{variable:{lines:[{name:"Ropa",status:"⚠ Te pasaste",monthlyAmount:100,week:1},{name:"Ropa",status:"",monthlyAmount:20,week:2}]}}};
assert.equal(sugerenciaReto(split),null,"una línea semanal sobrepasada no significa exceder el límite entero");



// --- 5. Validación ------------------------------------------------------------------------

const good = { retos: [reto(), cat(30)], espera: [item] };
assert.deepEqual(normalizeRetos(good, fail), good);
assert.equal(normalizeRetos(null, fail), null);
assert.equal(normalizeRetos({}, fail), null);
assert.equal(normalizeRetos({ retos: [], espera: [] }, fail), null);
const malos = [
  ["no es objeto", []],
  ["texto", "retos"],
  ["retos no lista", { retos: {} }],
  ["id cero", { retos: [reto({ id: 0 })] }],
  ["id con decimales", { retos: [reto({ id: 1.5 })] }],
  ["id repetido", { retos: [reto(), reto()] }],
  ["tipo", { retos: [reto({ tipo: "x" })] }],
  ["días", { retos: [reto({ dias: 5 })] }],
  ["fecha imposible", { retos: [reto({ inicio: "2026-02-30" })] }],
  ["categoría vacía", { retos: [{ ...cat(10), categoria: "  " }] }],
  ["límite negativo", { retos: [cat(-1)] }],
  ["límite que no es número", { retos: [cat("mucho")] }],
  ["límite infinito", { retos: [cat(Infinity)] }],
  ["espera sin nombre", { espera: [{ ...item, nombre: "" }] }],
  ["espera sin hora", { espera: [{ ...item, creado: "2026-12-16" }] }],
  ["decisión rara", { espera: [{ ...item, decision: "tal vez", decidido: TODAY }] }],
  ["decisión sin fecha", { espera: [{ ...item, decision: "no", decidido: null }] }],
  ["monto negativo", { espera: [{ ...item, monto: -3 }] }],
  ["demasiados retos", { retos: Array.from({ length: MAX_RETOS + 1 }, (_, i) => reto({ id: i + 1 })) }],
  ["demasiadas compras", { espera: Array.from({ length: MAX_ESPERA + 1 }, (_, i) => ({ ...item, id: i + 1 })) }],
];
for (const [label, raw] of malos) {
  assert.throws(() => normalizeRetos(raw, fail), Error, `aceptó ${label}`);
  assert.equal(leerRetos(raw), null, `leerRetos no toleró ${label}`);
}
assert.equal(normalizeRetos({ retos: [{ ...cat(10), seccion: "otra" }] }, fail).retos[0].seccion, "variable");
assert.equal(normalizeRetos({ espera: [{ ...item, nombre: "x".repeat(200) }] }, fail).espera[0].nombre.length, 80);
ok(`normalizeRetos rechaza ${malos.length} formas de basura y leerRetos nunca lanza`);

// --- 6. Basura en el estado -----------------------------------------------------------------

for (const junk of [null, {}, { today: "ayer" }, { today: TODAY, journal: { history: "x", week: 5 }, ledger: "x", settings: { retos: "x" } }, { today: TODAY, ledger: [null, { transactions: [null, { amount: "x", date: TODAY, section: "variable" }] }], budget: { variable: { lines: [null] } } }]) {
  for (const fn of [patrones, habito, sugerenciaReto, listaRetos, retosGuardados]) noNaN(fn(junk), fn.name);
  noNaN(listaEspera(junk, now), "listaEspera");
}
ok("estados vacíos o con basura no lanzan ni dan NaN");

// --- 7. Ida y vuelta: Pages (clientStore) ----------------------------------------------------

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
const guardado = await clientApi.patchSettings({ retos: good });
assert.deepEqual(guardado.settings.retos, good);
assert.deepEqual((await clientApi.state()).settings.retos, good, "los retos no sobrevivieron la recarga");
await assert.rejects(async () => clientApi.patchSettings({ retos: { retos: [reto({ dias: 5 })] } }), /días/);
assert.deepEqual((await clientApi.state()).settings.retos, good, "un guardado malo borró lo anterior");
await clientApi.patchSettings({ strategy: "Avalancha" });
assert.deepEqual((await clientApi.state()).settings.retos, good, "guardar otro ajuste borró los retos");
const vacio = await clientApi.patchSettings({ retos: null });
assert.equal(vacio.settings.retos, undefined);
ok("Pages: guardar, recargar, rechazar basura sin perder lo anterior y vaciar");

const seed = JSON.parse(readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
const conBasura = structuredClone(seed);
conBasura.settings = { ...(conBasura.settings || {}), retos: { retos: [{ id: "x" }] } };
assert.equal(seedToModel(conBasura).settings.retos, undefined, "un respaldo con retos rotos no debería tumbar la carga");
const conBuenos = structuredClone(seed);
conBuenos.settings = { ...(conBuenos.settings || {}), retos: good };
assert.deepEqual(seedToModel(conBuenos).settings.retos, good);
ok("seedToModel toma retos buenos y suelta los rotos");

// --- 8. Ida y vuelta: importación y SQLite -----------------------------------------------------

const dbFile = path.join(os.tmpdir(), `panel-retos-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
try {
  let db = openDb(dbFile);
  const exported = loadModel(db);
  assert.equal(exported.settings.retos, undefined, "una base nueva no trae retos");
  const imported = normalizeImportModel({ ...exported, settings: { ...exported.settings, retos: good } });
  assert.deepEqual(imported.settings.retos, good);
  assert.throws(() => normalizeImportModel({ ...exported, settings: { ...exported.settings, retos: { retos: [reto({ tipo: "x" })] } } }), /Tipo/);
  assert.equal(normalizeImportModel({ ...exported, settings: { ...exported.settings } }).settings.retos, undefined, "un JSON viejo sin retos entra igual");
  replaceModel(db, imported);
  assert.deepEqual(loadModel(db).settings.retos, good, "SQLite no devolvió los retos");

  db.exec("UPDATE settings SET retos_json = '{\"retos\":[{\"id\":0}]}'");
  assert.equal(loadModel(db).settings.retos, undefined, "un valor roto en la base tumbó la carga");

  // Una base de antes de los retos: sin la columna. Al abrir se agrega sola.
  db.exec("ALTER TABLE settings DROP COLUMN retos_json");
  db.close();
  db = openDb(dbFile);
  const cols = db.prepare("PRAGMA table_info(settings)").all().map((row) => row.name);
  assert.ok(cols.includes("retos_json"), "la migración no agregó retos_json");
  assert.equal(loadModel(db).settings.retos, undefined);
  db.close();
} finally {
  fs.rmSync(dbFile, { force: true });
}
const serverSrc = readFileSync(new URL("./index.js", import.meta.url), "utf8");
assert.ok(/normalizeRetos\(body\.retos/.test(serverSrc), "PATCH /api/settings no valida los retos");
ok("importación JSON y SQLite: ida y vuelta, basura rechazada y base vieja migrada");

// --- 9. buildJournal history y el estado real -----------------------------------------------------

const entries = [
  { date: "2026-12-17", mood: "impulsivo", note: "tarde larga" },
  { date: "2026-12-10", mood: "planeado" },
  { date: "2026-12-12", mood: "rara" },
  { date: "2026-09-01", mood: "ambos" }, // hace más de 90 días
  { date: "2026-12-19", mood: "planeado" }, // mañana
];
const journal = buildJournal(entries, new Date(2026, 11, 18));
assert.deepEqual(journal.history, [{ date: "2026-12-10", mood: "planeado" }, { date: "2026-12-17", mood: "impulsivo" }]);
ok("buildJournal entrega 90 días de marcas válidas, sin notas, en orden");

const real = compute(seedToModel(structuredClone(seed)), TODAY);
assert.ok(Array.isArray(real.journal.history), "el estado real no trae journal.history");
for (const value of [patrones(real), habito(real), sugerenciaReto(real), listaRetos(real), listaEspera(real, now)]) noNaN(value, "estado real");
ok("con el estado real de los datos de ejemplo no hay NaN");

console.log("PASS conducta");

// A personal challenge lives in settings and leaves every transaction untouched.
{
  const state={today:"2026-12-18",settings:{retos:null},ledger:[month([txn(TODAY,"variable","Comida",12.34)])]};
  const before=structuredClone(state);
  state.settings.retos=crearReto(state,{tipo:"manual",nombre:"Cocinar",regla:"Preparar comida",inicio:"2026-12-16",dias:5});
  const id=state.settings.retos.retos[0].id;
  assert.equal(listaRetos(state)[0].progreso.sinMarca,3);
  state.settings.retos=marcarReto(state,id,"2026-12-16",true);
  state.settings.retos=marcarReto(state,id,"2026-12-17",false);
  state.settings.retos=marcarReto(state,id,"2026-12-16",true);
  assert.equal(state.settings.retos.retos[0].marcas.length,2);
  assert.deepEqual(detalleDiasReto(state.settings.retos.retos[0],state).map(row=>row.status),["cumplido","no-cumplido","sin-marca","futuro","futuro"]);
  assert.throws(()=>marcarReto(state,id,"2026-12-19",true),/actual o anterior/);
  const fields={...state.settings.retos.retos[0],nombre:"Cocinar en casa"};
  state.settings.retos=editarReto(state,id,fields);
  assert.equal(state.settings.retos.retos[0].marcas.length,2,"renaming does not delete marks");
  state.settings.retos=editarReto(state,id,{...fields,regla:"Otra regla"});
  assert.deepEqual(state.settings.retos.retos[0].marcas,[],"rule changes reset marks explicitly");
  assert.equal(eliminarReto(state,id),null);
  assert.deepEqual(state.ledger,before.ledger);
  assert.throws(()=>normalizeRetos({retos:[{...fields,marcas:[{date:"2026-12-15",cumplido:true}]}]},fail),/fuera/);
  const duplicate={...fields,marcas:[{date:"2026-12-16",cumplido:true},{date:"2026-12-16",cumplido:false}]};
  assert.throws(()=>normalizeRetos({retos:[duplicate]},fail),/Marca/);
  ok("personal challenge lifecycle, date/identity bounds, marks and history without financial writes");
}

{
 const state={today:"2026-12-18"};
 const reto={id:1,tipo:"manual",nombre:"Tres veces",regla:"Hacer ejercicio",inicio:"2026-12-12",dias:5,objetivoDias:2,dejado:false,marcas:[{date:"2026-12-12",cumplido:true},{date:"2026-12-13",cumplido:false},{date:"2026-12-14",cumplido:true}]};
 assert.equal(progresoReto(reto,state).estado,"logrado","count criteria are not daily streaks");
 assert.equal(progresoReto({...reto,objetivoDias:5},state).estado,"roto","failed day makes the daily goal impossible");
 assert.equal(progresoReto({...reto,objetivoDias:4},state).estado,"sin-datos","missing marks don't invent failure or success");
 assert.throws(()=>normalizeRetos({retos:[{...reto,objetivoDias:6}]},fail),/criterio/);
 ok("personal challenge frequency threshold and uncertain outcome");
}

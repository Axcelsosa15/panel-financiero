/**
 * Buscador del panel (arquitectura de información, cambio B, 19 dic 2026).
 * Búsqueda global de datos (asignación #26).
 *
 * Comprueba, sin navegador, que:
 * - el índice tiene las 32 pantallas de `src/lienzos.js`, cada una una vez,
 *   con una ruta que abre dentro del diseño nuevo;
 * - cada pantalla se encuentra por su propio nombre, con o sin acentos;
 * - los temas sueltos llevan a la pantalla donde viven (liquidez, respaldo…);
 * - la paleta Ctrl+K del panel completo conoce las 32, no solo las 19 del menú;
 * - con datos, la misma búsqueda devuelve movimientos, deudas, cuentas,
 *   categorías, gastos planeados y metas junto a las pantallas;
 * - el texto ignora acentos, el monto acepta `45.20` y `45`, y el mes acepta
 *   `marzo`;
 * - cada resultado de dato abre el registro exacto.
 */
import assert from "node:assert/strict";
import { LIENZOS } from "../src/lienzos.js";
import { anchorRecordId } from "../src/hashRoute.js";
import { isSimpleRoute } from "../src/simple/routes.js";
import { buildDataIndex, buildSearchIndex, normaliza, searchPanel, searchScreens, searchData, parseAmountWord } from "../src/simple/buscador.js";
import { buildCommandItems, commandResults, commandMatches, visibleCommandResults, dataCommandItem, filterCommandItems } from "../src/commandItems.js";

const ok = (msg) => console.log("ok ", msg);

const index = buildSearchIndex();
assert.equal(index.length, LIENZOS.length, "el índice no tiene todas las pantallas");
assert.equal(new Set(index.map((e) => e.id)).size, index.length, "pantalla repetida en el índice");
for (const entry of index) {
  assert.ok(isSimpleRoute(entry.path), `«${entry.label}» no abre dentro del diseño nuevo (${entry.path})`);
  assert.ok(entry.where, `«${entry.label}» no dice en qué flujo vive`);
}
ok(`${index.length} pantallas en el índice, todas abren dentro del marco`);

for (const lienzo of LIENZOS) {
  const hits = searchScreens(index, lienzo.label, 40).map((e) => e.id);
  assert.ok(hits.includes(lienzo.id), `buscar «${lienzo.label}» no encuentra su pantalla`);
  const sinAcentos = searchScreens(index, normaliza(lienzo.label), 40).map((e) => e.id);
  assert.ok(sinAcentos.includes(lienzo.id), `buscar «${normaliza(lienzo.label)}» sin acentos no la encuentra`);
}
ok("cada pantalla se encuentra por su nombre, con y sin acentos");

const primero = (q) => searchScreens(index, q)[0]?.id;
assert.equal(primero("liquidez"), "mapa-financiero");
assert.equal(primero("respaldo"), "guia");
assert.equal(primero("avalancha"), "simulador");
assert.equal(primero("prop firm"), "fondeo");
assert.equal(primero("sin categoria"), "pendientes");
assert.equal(primero("anotar"), "anotar");
const fondo = searchScreens(index, "fondo de emergencia", 20).map((e) => e.id);
assert.ok(fondo.includes("movimientos") && fondo.includes("resumen-metas"), "fondo de emergencia debe llevar a donde se edita y a donde se ve");
ok("los temas sueltos llevan a su pantalla (liquidez, respaldo, avalancha, fondeo, pendientes, fondo)");

assert.deepEqual(searchScreens(index, "zzzz-nada"), [], "una búsqueda sin coincidencias devuelve vacío");
assert.equal(searchScreens(index, "").length, 8, "sin texto muestra las primeras 8");
assert.equal(searchScreens(index, "   ").length, 8, "espacios cuentan como vacío");
ok("vacío y sin coincidencias se comportan");

const items = buildCommandItems({ state: null, route: "/panorama" });
const destinos = new Set(items.filter((i) => i.group === "Ir a").map((i) => i.id));
for (const lienzo of LIENZOS) {
  const porMenu = lienzo.nav && destinos.has(`nav:${lienzo.nav.href}`);
  const porLienzo = destinos.has(`lienzo:${lienzo.id}`);
  assert.ok(porMenu || porLienzo, `Ctrl+K no tiene entrada para «${lienzo.label}»`);
  assert.ok(!(porMenu && porLienzo), `Ctrl+K tiene «${lienzo.label}» dos veces`);
}
ok(`Ctrl+K del panel completo llega a las ${LIENZOS.length} pantallas, cada una una vez`);

const cierre = filterCommandItems(items, "cierre").map((i) => i.id);
assert.ok(cierre.includes("lienzo:cierre"), "Ctrl+K encuentra Cierre");
const categoria = filterCommandItems(items, "categoria").map((i) => i.id);
assert.ok(categoria.includes("nav:/categorias"), "Ctrl+K ignora acentos: «categoria» encuentra Categorías");
assert.ok(filterCommandItems(items, "avalancha").some((i) => i.id === "nav:/simulador"));
assert.ok(filterCommandItems(items, "duplicados conciliacion").some((i) => i.id === "nav:/detalle"));
assert.ok(filterCommandItems(items, "inside tools").some((i) => i.id === "lienzo:todas"));
assert.ok(filterCommandItems(items, "posponer").some((i) => i.id === "lienzo:centro-avisos"));
ok("Ctrl+K comparte vocabulario, encuentra varias palabras en cualquier orden y encuentra las nuevas herramientas");

const hogar = {
  today: "2026-12-15",
  months: {
    plan: [{ id: 12, label: "Dic-2026", year: 2026, month: 12, kind: "plan" }],
    history: [{ id: 3, label: "Mar-2026", year: 2026, month: 3, kind: "history" }],
  },
  ledger: [
    {
      month: { id: 3, label: "Mar-2026", year: 2026, month: 3, kind: "history" },
      transactions: [
        { id: 41, monthId: 3, date: "2026-03-17", amount: 45.2, notes: "Pago tarjeta", name: "Tarjetas", section: "deuda" },
        { id: 42, monthId: 3, date: "2026-03-02", amount: 145, notes: "Renta", name: "Vivienda", section: "fijo" },
      ],
    },
    {
      month: { id: 12, label: "Dic-2026", year: 2026, month: 12, kind: "plan" },
      transactions: [
        { id: 50, monthId: 12, date: "2026-12-10", amount: 80, notes: "Súper", name: "Alimentos", section: "variable" },
      ],
    },
  ],
  debts: { rows: [{ id: 7, name: "Visa Oro", currentBalance: 1200, nextDue: "2026-12-20" }] },
  accounts: { rows: [{ id: 2, name: "Nómina", kind: "banco", balance: 500 }] },
  categories: [{ id: 9, name: "Alimentos", group: "variable" }],
  plans: { rows: [{ id: 4, name: "Seguro del carro", amount: 300, dueDate: "2027-03-01", category: "Seguros" }] },
  investments: { goals: { rows: [{ id: 5, name: "Fondo viaje", targetAmount: 2000, targetDate: "2027-06-01" }] } },
  settings: { ledgerViews: [{ id: 6, name: "Tarjeta sin revisar", filter: { query: "", sectionId: "all", fromMonthId: null, toMonthId: null, accountId: "all", method: "Tarjeta", minAmount: null, maxAmount: null, paid: "pending", avisos: "all" } }] },
};
const datos = buildDataIndex(hogar);
const kinds = new Set(datos.map((item) => item.kind));
for (const kind of ["movimiento", "deuda", "cuenta", "categoria", "planeado", "meta", "vista"]) {
  assert.ok(kinds.has(kind), `el índice de datos no tiene ${kind}`);
}
assert.ok(datos.some((item) => item.recordId === 41), "el historial de marzo entra al índice");
assert.ok(datos.some((item) => item.recordId === 50), "el mes del plan entra al índice");
ok("el índice de datos cubre movimientos, deudas, cuentas, categorías, planes y metas");

const ids = (q) => searchDataHits(q).map((item) => `${item.kind}:${item.recordId}`);
function searchDataHits(q) {
  return searchPanel(index, datos, q).flat.filter((item) => item.kind !== "pantalla");
}
assert.ok(ids("pago tarjeta").includes("movimiento:41"), "el texto encuentra el pago de tarjeta");
assert.ok(ids("super").includes("movimiento:50"), "«super» encuentra «Súper» sin acento");
assert.ok(ids("nomina").includes("cuenta:2"), "«nomina» encuentra «Nómina»");
assert.deepEqual(ids("45.20"), ["movimiento:41"], "45.20 es el monto exacto");
assert.ok(ids("45").includes("movimiento:41"), "45 encuentra 45.20");
assert.ok(!ids("45").includes("movimiento:42"), "45 no encuentra 145");
const marzo = ids("marzo");
assert.ok(marzo.includes("movimiento:41") && marzo.includes("planeado:4"), "marzo encuentra el movimiento y el gasto planeado");
assert.ok(!marzo.includes("movimiento:50"), "marzo no arrastra diciembre");
assert.ok(ids("viaje").includes("meta:5"), "el nombre encuentra la meta");
assert.ok(ids("visa").includes("deuda:7"), "el nombre encuentra la deuda");
assert.ok(ids("alimentos").includes("categoria:9"), "el nombre encuentra la categoría");
ok("texto sin acentos, monto y mes filtran el dato correcto");

const junto = searchPanel(index, datos, "cuenta");
assert.ok(junto.groups.some((group) => group.kind === "pantalla"), "«cuenta» sigue encontrando la pantalla");
assert.ok(junto.groups.some((group) => group.kind === "cuenta"), "«cuenta» también encuentra las cuentas");
assert.equal(junto.groups[0].kind, "pantalla", "las pantallas siguen primero");
assert.equal(junto.flat[0].recordId, "cuentas", "Enter en «cuenta» sigue abriendo Cuentas");
assert.equal(searchPanel(index, datos, "").flat.length, 8, "sin texto no vuelca los datos");
assert.ok(searchPanel(index, datos, "").flat.every((item) => item.kind === "pantalla"));
assert.equal(searchPanel(index, datos, "zzzz-nada").flat.length, 0);
ok("pantallas y datos salen juntos, y el vacío sigue siendo solo pantallas");

const pago = datos.find((item) => item.id === "movimiento:41");
assert.equal(pago.path, "/plan/mes/3#mov-41");
assert.equal(pago.classic, "/mes/3#mov-41");
assert.equal(anchorRecordId("mov", `#${pago.path}`), 41);
assert.equal(datos.find((item) => item.id === "deuda:7").path, "/plan/pasivos#deuda-7");
assert.equal(datos.find((item) => item.id === "cuenta:2").classic, "/cuentas#cuenta-2");
assert.equal(datos.find((item) => item.id === "categoria:9").path, "/herramientas/categorias#cat-item-9");
assert.equal(datos.find((item) => item.id === "planeado:4").path, "/metas#plan-4");
assert.equal(datos.find((item) => item.id === "meta:5").classic, "/equity#goal-5");
assert.equal(anchorRecordId("deuda", "#/deudas#deuda-7"), 7);
assert.equal(anchorRecordId("plan", "#/metas/ideas#plan-4"), 4);
assert.equal(anchorRecordId("mov", "#/hoy"), null);
ok("cada resultado abre el registro exacto");

const conDatos = buildCommandItems({ state: hogar, route: "/panorama" });
const paleta = commandResults(conDatos, hogar, "45.20");
const comando = paleta.find((item) => item.id === "dato:movimiento:41");
assert.ok(comando, "Ctrl+K encuentra el movimiento por monto");
assert.equal(comando.href, "#/mes/3#mov-41");
assert.match(comando.hint, /45\.20/);
assert.match(comando.hint, /mar 2026/i);
assert.equal(dataCommandItem(pago).group, "Movimientos");
const cuentaPaleta = commandResults(conDatos, hogar, "cuenta");
const primeraPantalla = cuentaPaleta.findIndex((item) => item.group === "Ir a");
const primerDato = cuentaPaleta.findIndex((item) => item.id.startsWith("dato:"));
assert.ok(primeraPantalla >= 0 && primerDato > primeraPantalla, "Ctrl+K deja las pantallas antes que los datos");
assert.deepEqual(commandResults(conDatos, hogar, ""), filterCommandItems(conDatos, ""));
assert.ok(!commandResults(conDatos, hogar, "cierre").some((item) => item.id.startsWith("dato:")), "«cierre» sigue siendo una pantalla");
ok("Ctrl+K mezcla pantallas y datos sin perder el salto a la página");

// Hallazgos de revisión (Codex) que Cursor dejó sin resolver:
// 1) un nombre con metacaracteres no revienta la búsqueda.
const raro = buildDataIndex({
  ...hogar,
  accounts: { rows: [{ id: 8, name: "123(", kind: "banco", balance: 10 }] },
});
assert.ok(searchPanel(index, raro, "123(").flat.some((item) => item.kind === "cuenta" && item.recordId === 8), "«123(» encuentra la cuenta sin lanzar");
// 2) el límite es por grupo: 401 movimientos no esconden la cuenta homónima.
const muchos = buildDataIndex({
  ...hogar,
  ledger: [{
    month: hogar.months.plan[0],
    transactions: Array.from({ length: 401 }, (_, i) => ({ id: 1000 + i, monthId: 12, date: "2026-12-01", amount: 1, notes: "Nómina", name: "Ingreso", section: "ingreso" })),
  }],
});
const nomina = searchPanel(index, muchos, "nomina");
assert.ok(nomina.groups.some((group) => group.kind === "cuenta"), "la cuenta Nómina sobrevive a 401 movimientos homónimos");
const hogarMuchos = {
  ...hogar,
  ledger: [{
    month: hogar.months.plan[0],
    transactions: Array.from({ length: 401 }, (_, i) => ({ id: 1000 + i, monthId: 12, date: "2026-12-01", amount: 1, notes: "Nómina", name: "Ingreso", section: "ingreso" })),
  }],
};
assert.ok(
  commandResults(buildCommandItems({ state: hogarMuchos, route: "/panorama" }), hogarMuchos, "nomina")
    .some((item) => item.id === "dato:cuenta:2"),
  "Ctrl+K tampoco esconde la cuenta tras 401 movimientos",
);
// 3) un ingreso esperado sin fecha abre en Próximos, no en Ideas.
const ingresoSinFecha = buildDataIndex({
  ...hogar,
  plans: { rows: [{ id: 6, name: "Bono esperado", amount: 200, section: "ingreso" }] },
}).find((item) => item.kind === "planeado");
assert.equal(ingresoSinFecha.path, "/metas#plan-6", "ingreso sin fecha va a Próximos");
ok("metacaracteres, límite por grupo e ingreso sin fecha (revisión Codex)");

const heavySearch={...hogar,accounts:{rows:[{id:38,name:"Cuenta QA 38",kind:"banco",balance:100}]},ledger:[{month:hogar.months.plan[0],transactions:Array.from({length:1000},(_,i)=>({id:3000+i,monthId:12,date:"2026-12-01",amount:1,notes:"Cuenta QA 38",name:"Movimiento QA "+i,section:"variable",accountId:38}))}]};
const exactIndex=buildDataIndex(heavySearch);
const exact=searchPanel(index,exactIndex,"Cuenta QA 38");
assert.equal(exact.flat[0].id,"cuenta:38","exact account name above incidental transaction matches");
const exactClassic=commandResults(buildCommandItems({state:heavySearch}),heavySearch,"Cuenta QA 38",exactIndex);
assert.equal(exactClassic[0].id,"dato:cuenta:38","exact keyboard Enter targets the account");
// Todos los registros coincidentes son alcanzables en Salto rápido. Antes se
// perdía la séptima cuenta sin un contador, filtro, ni un botón para ver más.
const large = { ...hogar, accounts: { rows: Array.from({ length: 38 }, (_, i) => ({ id: 101+i, name: "Banco prueba " + String(i+1).padStart(2,"0"), kind: "banco", balance: i })) } };
const rows = commandMatches(buildCommandItems({ state: large }), large, "Banco prueba");
const accountGroup = rows.groups.find(group => group.kind === "cuenta");
assert.equal(accountGroup.entries.length, 38);
const paged = visibleCommandResults(rows, { kind: "cuenta", limit: 6 });
assert.equal(paged.total, 38);
assert.equal(paged.items.length, 6);
assert.ok(!paged.items.some(item => item.id === "dato:cuenta:138"));
const expanded = visibleCommandResults(rows, { kind: "cuenta", limit: 46 });
assert.equal(expanded.items.length, 38);
assert.equal(new Set(expanded.items.map(item => item.id)).size, 38);
assert.equal(expanded.items.find(item => item.id === "dato:cuenta:138").href, "#/cuentas#cuenta-138");
assert.equal(visibleCommandResults(rows, { kind: "cuenta", limit: 46, immersive: true }).items.length, 38);
// The search hint/amount filter is evidence, not a balance projection. Never
// turn a missing opening/current balance or finer-than-cent legacy data into
// an apparently exact monetary match.
const evidenceSearch = buildDataIndex({
  accounts: { rows: [
    { id: 11, name: "Sin apertura", kind: "banco", openingBalance: null, balanceToday: 42, balance: 42 },
    { id: 12, name: "Saldo futuro", kind: "banco", openingBalance: 0, balanceToday: null, balance: 42 },
    { id: 13, name: "Negativo", kind: "banco", openingBalance: 0, balanceToday: -7.25, balance: 0 },
    { id: 14, name: "Cero conocido", kind: "banco", openingBalance: 0, balanceToday: 0, balance: 500 },
  ] },
  ledger: [{ month: hogar.months.plan[0], transactions: [
    { id: 20, name: "Inválido", date: "2026-12-01", amount: 1.005, section: "variable" },
    { id: 21, name: "Positivo", date: "2026-12-01", amount: 7.25, section: "variable" },
  ] }],
});
assert.equal(evidenceSearch.find(row=>row.id==="cuenta:11").amountText,"Saldo de hoy por confirmar");
assert.equal(evidenceSearch.find(row=>row.id==="cuenta:12").amountText,"Saldo de hoy por confirmar");
assert.equal(evidenceSearch.find(row=>row.id==="cuenta:14").amountText,"$0");
assert.equal(evidenceSearch.find(row=>row.id==="movimiento:20").amountText,"Monto por confirmar");
assert.deepEqual(searchData(evidenceSearch,"42"),[]);
assert.deepEqual(searchData(evidenceSearch,"1.00"),[]);
assert.deepEqual(searchData(evidenceSearch,"−$7.25").map(row=>row.id),["cuenta:13"]);
assert.deepEqual(searchData(evidenceSearch,"-$7,25").map(row=>row.id),["cuenta:13"]);
assert.deepEqual(searchData(evidenceSearch,"+7.25").map(row=>row.id),["movimiento:21"]);
assert.equal(searchData(evidenceSearch,"7.25").length,2,"unsigned amount remains absolute");
for(const malformed of ["1,23.45","1.2,34","1,250.505","12.34,56"]){assert.equal(parseAmountWord(malformed),null,malformed);}
assert.equal(parseAmountWord("1,250.50").value,1250.5);
assert.equal(parseAmountWord("1.250,50").value,1250.5);
console.log("PASS buscador");

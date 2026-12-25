/**
 * Hoy · widgets de hábitos (src/simple/habitos.js).
 *
 * Lo que fija este archivo:
 *  - «En qué se va el mes» suma por nombre lo que salió este mes (fijo,
 *    variable y deuda; el ahorro no cuenta porque sigue siendo tuyo), da las 3
 *    más grandes con su parte del total y cuenta las veces.
 *  - «A qué hora gastas» reparte los gastos variables con hora en madrugada,
 *    mañana, tarde y noche (las partes del día de Patrones), y dice cuál tiene
 *    más gastos solo si hay base: pocos con hora, o la mayoría sin hora, no bastan.
 *  - Los movimientos sin monto, sin nombre o sin hora no rompen nada.
 *  - Las tarjetas del catálogo usan estas cuentas con los movimientos del mes.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import seed from "./seed-data.json" with { type: "json" };
import { seedToModel } from "../src/clientStore.js";
import { BLOQUES_HORA, MIN_GASTOS_CON_HORA, bloqueDeHora, enQueSeVa, horaDeGasto } from "../src/simple/habitos.js";
import { FRANJAS } from "../src/simple/conducta.js";
import { vistaCatalogo } from "../src/simple/hoyCatalogo.js";
import { HOY_CATALOGO } from "../src/simple/hoyWidgets.js";

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok  ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

const t = (name, amount, section, time = null) => ({ name, amount, section, time, date: "2026-12-20" });
const MES = [
  t("Comida afuera", 10, "variable", "13:30:27"),
  t("Gasolina", 30, "variable", "20:28:35"),
  t("Otro variable", 60, "variable", "17:33:15"),
  t("Otro fijo", 35, "fijo", "17:34:22"),
  t("Comida afuera", 2.99, "variable", "18:53:00"),
  t("Comida afuera", 6, "variable", "23:11:39"),
  t("Comida afuera", 4.59, "variable", "02:03:08"),
  t("Gasolina", 30, "variable", "05:30:00"),
  t("Comida afuera", 8, "variable", "09:17:00"),
  t("Comida afuera", 5.48, "variable", "11:17:50"),
  t("Work", 520, "ingreso", "08:00:00"),
  t("Amex", 10, "ahorro", "08:00:00"),
  t("Klarna", 10, "deuda", null),
  t(null, null, "ingreso", null),
  t("Sin monto", null, "variable", "10:00:00"),
];

check("en qué se va: top 3 por monto, con veces y parte del total", () => {
  const r = enQueSeVa(MES);
  assert.equal(r.total, 202.06);
  assert.equal(r.veces, 11);
  assert.deepEqual(r.items.map((i) => i.label), ["Gasolina", "Otro variable", "Comida afuera"]);
  assert.deepEqual(r.items.map((i) => i.monto), [60, 60, 37.06]);
  assert.deepEqual(r.items.map((i) => i.veces), [2, 1, 6]);
  assert.equal(r.items[2].share, 37.06 / 202.06);
  assert.equal(r.resto, 2);
  assert.deepEqual([r.masVeces.label, r.masVeces.veces, r.masVeces.monto], ["Comida afuera", 6, 37.06]);
});

check("la tarjeta avisa lo que más repites si no es lo más grande", () => {
  const ledger = [{ month: { kind: "plan" }, transactions: MES.map((m, i) => ({ ...m, id: i + 1 })) }];
  const v = vistaCatalogo("en-que-se-va", { today: "2026-12-24", ledger });
  assert.equal(v.value, "$202.06");
  assert.ok(v.lines.includes("Lo que más repites: Comida afuera, 6 veces ($37.06)"), v.lines.join(" | "));
  assert.equal(v.grafica.items[0].top, true);
});

check("en qué se va: sin salidas no hay tarjeta llena", () => {
  assert.equal(enQueSeVa([]), null);
  assert.equal(enQueSeVa([t("Work", 500, "ingreso")]), null);
  assert.equal(enQueSeVa(null), null);
});

check("bloques de hora: madrugada, mañana, tarde, noche", () => {
  assert.deepEqual(BLOQUES_HORA.map((b) => b.id), ["madrugada", "manana", "tarde", "noche"]);
  assert.equal(bloqueDeHora("00:00:00"), "madrugada");
  assert.equal(bloqueDeHora("04:59"), "madrugada");
  assert.equal(bloqueDeHora("05:00"), "manana");
  assert.equal(bloqueDeHora("11:59:59"), "manana");
  assert.equal(bloqueDeHora("12:00"), "tarde");
  assert.equal(bloqueDeHora("17:59"), "tarde");
  assert.equal(bloqueDeHora("18:00"), "noche");
  assert.equal(bloqueDeHora("23:59"), "noche");
  assert.equal(bloqueDeHora(null), null);
  assert.equal(bloqueDeHora("25:00"), null);
  assert.equal(bloqueDeHora("x"), null);
});

check("a qué hora gastas: solo variables con hora, y el bloque con más gastos", () => {
  const r = horaDeGasto(MES);
  assert.equal(r.veces, 9);
  assert.deepEqual(r.bloques.map((b) => [b.id, b.veces]), [["madrugada", 1], ["manana", 3], ["tarde", 2], ["noche", 3]]);
  assert.equal(r.top.id, "manana");
  assert.equal(r.top.monto, 43.48);
  assert.equal(r.bloques.find((b) => b.id === "madrugada").monto, 4.59);
  assert.equal(r.sinHora, 0);
  assert.equal(horaDeGasto([t("Comida", 5, "variable", null)]).veces, 0);
  assert.equal(horaDeGasto([]), null);
});

check("a qué hora gastas: empate gana el que suma más dinero", () => {
  const r = horaDeGasto([t("A", 5, "variable", "09:00"), t("B", 50, "variable", "20:00")]);
  assert.equal(r.top.id, "noche");
});

const conMovimientos = (rows) => ({ today: "2026-12-24", ledger: [{ month: { kind: "plan" }, transactions: rows.map((m, i) => ({ ...m, id: i + 1 })) }] });
const varios = (n, time) => Array.from({ length: n }, () => t("Comida afuera", 10, "variable", time));

check("las partes del día son las mismas de Patrones", () => {
  for (let h = 0; h < 24; h += 1) {
    const patrones = FRANJAS.find((f) => h >= f.from && h < f.to).id;
    assert.equal(bloqueDeHora(`${String(h).padStart(2, "0")}:30`), patrones, `${h}:30`);
  }
  assert.deepEqual(BLOQUES_HORA.map((b) => b.rango), ["12 AM a 5 AM", "5 AM a 12 PM", "12 PM a 6 PM", "6 PM a 12 AM"]);
});

check("a qué hora gastas: con pocos datos no concluye", () => {
  const ver = (rows) => vistaCatalogo("hora-gasto", conMovimientos(rows));
  const uno = ver([...varios(30, null), ...varios(1, "20:00")]);
  assert.equal(uno.value, null);
  assert.equal(uno.note, `Aún es pronto para saberlo: llevas 1 de ${MIN_GASTOS_CON_HORA} gastos variables con hora este mes.`);
  assert.equal(ver(varios(MIN_GASTOS_CON_HORA - 1, "20:00")).value, null);
  assert.equal(ver(varios(MIN_GASTOS_CON_HORA, "20:00")).value, "Noche");
  // Con la mayoría sin hora tampoco: lo que falta puede cambiar el resultado.
  const minoria = ver([...varios(11, null), ...varios(10, "20:00")]);
  assert.equal(minoria.value, null);
  assert.equal(minoria.note, "No alcanza para saberlo: solo 10 de 21 gastos variables tienen hora.");
  assert.equal(ver([...varios(10, null), ...varios(10, "20:00")]).value, "Noche");
});

check("en qué se va: lo que no tiene categoría se llama como en el resto de la app", () => {
  const v = vistaCatalogo("en-que-se-va", conMovimientos([t(null, 40, "variable"), t("  ", 40, "variable"), t("Comida", 50, "variable")]));
  assert.ok(v.note.endsWith("lo más grande: Sin categoría"), v.note);
  assert.equal(v.grafica.items[0].detalle, "$80 · 2 veces");
});

check("las dos tarjetas están en el catálogo y leen el mes", () => {
  const ids = HOY_CATALOGO.map((w) => w.id);
  assert.ok(ids.includes("en-que-se-va"));
  assert.ok(ids.includes("hora-gasto"));
  const state = compute(seedToModel(seed), "2026-12-24");
  for (const id of ["en-que-se-va", "hora-gasto"]) {
    const v = vistaCatalogo(id, state);
    assert.equal(v.id, id);
    assert.ok(v.note.length > 0);
  }
  assert.equal(vistaCatalogo("en-que-se-va", { today: "2026-12-24", ledger: "roto" }).value, null);
  assert.equal(vistaCatalogo("hora-gasto", null).value, null);
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-hoy-habitos: FALLÓ");

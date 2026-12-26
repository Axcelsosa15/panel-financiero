/**
 * Una sola regla para el mes que falta al anotar (problema 9 de la revisión).
 * Gasto rápido, Varios gastos, «+ Nuevo», Pagar y Pagos fijos crean el mes que
 * falta si la fecha está a un año o menos de hoy; un año mal tecleado no.
 */
import assert from "node:assert/strict";
import { categoriasFrecuentes, plantillasFrecuentes } from "../src/simple/simpleModel.js";
import { VENTANA_MESES, mensajeFechaLejana, mesCreable, mesesDesdeHoy } from "../src/planMonths.js";

const failures = [];
function check(name, fn) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

check("meses desde hoy", () => {
  assert.equal(mesesDesdeHoy("2026-12-19", "2026-12-01"), 0);
  assert.equal(mesesDesdeHoy("2026-12-19", "2027-01-02"), 1);
  assert.equal(mesesDesdeHoy("2026-12-19", "2025-12-31"), -12);
  assert.equal(mesesDesdeHoy("2026-12-19", "no es fecha"), null);
});

check("se crea el mes a un año o menos; un año mal tecleado no", () => {
  assert.equal(VENTANA_MESES, 12);
  assert.equal(mesCreable("2026-12-19", "2027-01-05"), true, "enero que nadie creó todavía");
  assert.equal(mesCreable("2026-12-19", "2025-12-05"), true, "hace un año");
  assert.equal(mesCreable("2026-12-19", "2027-12-31"), true);
  assert.equal(mesCreable("2026-12-19", "2028-01-01"), false);
  assert.equal(mesCreable("2026-12-19", "1999-03-04"), false, "el caso de la prueba de Pagar");
  assert.equal(mesCreable("2026-12-19", ""), false);
  for(const invalid of ["2026-12-32","2027-02-29","2026-00-01","2026-12","2026-12-01T12:00:00"]) {
    assert.equal(mesesDesdeHoy("2026-12-19",invalid),null);
    assert.equal(mesCreable("2026-12-19",invalid),false);
  }
  assert.equal(mesCreable("2027-12-19","2028-02-29"),true);
  assert.equal(mesCreable("2026-02-30","2026-03-01"),false);
  assert.match(mensajeFechaLejana("1999-03-04"), /más de un año de hoy/);
});

check("Gasto rápido ofrece primero las categorías que más usas", () => {
  const opciones = ["A", "B", "C", "D", "E"].map((name) => ({ name, group: "variable" }));
  const gasto = (name, date, extra = {}) => ({ name, date, section: "variable", amount: 5, ...extra });
  const estado = (transactions) => ({ today: "2026-12-19", months: { plan: [{ id: 1 }] }, ledger: [{ month: { id: 1 }, transactions }] });
  const nombres = (transactions) => categoriasFrecuentes(estado(transactions), opciones).map((o) => o.name).join("");
  assert.equal(nombres([]), "ABCD", "sin historial, el orden de siempre");
  assert.equal(nombres([gasto("E", "2026-12-18"), gasto("E", "2026-12-01"), gasto("C", "2026-12-02")]), "ECAB");
  assert.equal(nombres([gasto("E", "2026-09-01"), gasto("E", "2027-01-01")]), "ABCD", "ni lo viejo ni lo futuro cuentan");
  assert.equal(nombres([gasto("E", "2026-12-18", { section: "fijo" })]), "ABCD", "la misma palabra en otra sección es otra categoría");
});

check("plantillas: gastos que repites tal cual, para el + de un toque", () => {
  const opciones = [{ name: "Gasolina", group: "variable" }, { name: "Comida", group: "variable" }];
  const gasto = (name, date, amount, extra = {}) => ({ name, date, section: "variable", amount, ...extra });
  const estado = (transactions) => ({ today: "2026-12-19", months: { plan: [{ id: 1 }] }, ledger: [{ month: { id: 1 }, transactions }] });
  const de = (transactions) => plantillasFrecuentes(estado(transactions), opciones);
  assert.deepEqual(de([]), [], "sin historial no hay plantillas");
  assert.deepEqual(de([gasto("Gasolina", "2026-12-18", 40)]), [], "una sola vez no es costumbre");
  const lista = de([
    gasto("Gasolina", "2026-12-18", 40), gasto("Gasolina", "2026-12-10", 40), gasto("Gasolina", "2026-12-03", 40),
    gasto("Comida", "2026-12-17", 12.5, { notes: "Subway" }), gasto("Comida", "2026-12-15", 12.5, { notes: " subway " }),
    gasto("Comida", "2026-12-16", 9),
  ]);
  assert.equal(lista.length, 2);
  assert.equal(lista[0].category.name, "Gasolina");
  assert.equal(lista[0].amount, 40);
  assert.equal(lista[0].veces, 3);
  assert.equal(lista[1].amount, 12.5);
  assert.equal(lista[1].notes, "Subway", "la nota cuenta sin importar mayúsculas ni espacios");
  assert.deepEqual(de([gasto("Gasolina", "2026-09-01", 40), gasto("Gasolina", "2027-01-01", 40)]), [], "ni lo viejo ni lo futuro cuentan");
  assert.deepEqual(de([gasto("Otra", "2026-12-18", 5), gasto("Otra", "2026-12-17", 5)]), [], "solo categorías que se pueden elegir");
  assert.deepEqual(de([gasto("Gasolina", "2026-12-18", 40, { section: "fijo" }), gasto("Gasolina", "2026-12-17", 40, { section: "fijo" })]), [], "otra sección es otra categoría");
  const empate = de([gasto("Comida", "2026-12-02", 9), gasto("Comida", "2026-12-01", 9), gasto("Gasolina", "2026-12-18", 40), gasto("Gasolina", "2026-12-17", 40)]);
  assert.equal(empate[0].category.name, "Gasolina", "a igual uso, la más reciente primero");
});

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-anotar-reglas: ok");

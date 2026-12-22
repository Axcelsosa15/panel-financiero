/**
 * Una sola regla para el mes que falta al anotar (problema 9 de la revisión).
 * Gasto rápido, Varios gastos, «+ Nuevo», Pagar y Pagos fijos crean el mes que
 * falta si la fecha está a un año o menos de hoy; un año mal tecleado no.
 */
import assert from "node:assert/strict";
import { categoriasFrecuentes } from "../src/simple/simpleModel.js";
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

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-anotar-reglas: ok");

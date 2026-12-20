/**
 * Hoy · Mi día de un vistazo (src/simple/hoyResumen.js + orden en Hoy.jsx).
 *
 * Lo que fija este archivo:
 *  - El héroe dice qué parte va usada (sin topar en 100) y cuántos días
 *    quedan contando hoy, solo si el mes activo es el mes de hoy.
 *  - Movimientos de hoy suma salidas y entradas por separado.
 *  - Los topes vacíos se juntan en una invitación; los que tienen datos
 *    conservan su tarjeta.
 *  - «Lo próximo» enlaza a la pestaña de donde salió cada pago.
 *  - El orden en pantalla: atención, héroe, movimientos, próximo/cierre,
 *    topes, lo que está en orden y «Editar widgets» al final.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  contextoMes,
  destinoProximo,
  partirTopes,
  resumenMovimientosHoy,
  textoContextoMes,
  textoTopesVacios,
} from "../src/simple/hoyResumen.js";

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

check("contexto del mes: porcentaje y días contando hoy", () => {
  const contexto = contextoMes({ budget: 1995, spent: 1388.15 }, "2026-12-20", { year: 2026, month: 12 });
  assert.deepEqual(contexto, { pct: 70, dias: 12 });
  assert.equal(textoContextoMes(contexto), "70% usado · quedan 12 días, contando hoy");
});

check("pasado de presupuesto, el porcentaje no se topa en 100", () => {
  const contexto = contextoMes({ budget: 100, spent: 112 }, "2026-12-31", { year: 2026, month: 12 });
  assert.deepEqual(contexto, { pct: 112, dias: 1 });
  assert.equal(textoContextoMes(contexto), "112% usado · queda hoy, último día del mes");
});

check("mirando otro mes no se cuentan los días de este", () => {
  const contexto = contextoMes({ budget: 100, spent: 40 }, "2026-12-20", { year: 2027, month: 1 });
  assert.deepEqual(contexto, { pct: 40, dias: null });
  assert.equal(textoContextoMes(contexto), "40% usado");
  assert.deepEqual(contextoMes({ budget: 0, spent: 0 }, "basura", null), { pct: null, dias: null });
  assert.equal(textoContextoMes({ pct: null, dias: null }), "");
});

check("total de hoy: salidas y entradas por separado, sin monto no suma", () => {
  const total = resumenMovimientosHoy([
    { section: "variable", amount: 18.5 },
    { section: "fijo", amount: 12 },
    { section: "ingreso", amount: 100 },
    { section: "variable", amount: null },
  ]);
  assert.deepEqual(total, { count: 4, salio: 30.5, entro: 100 });
  assert.deepEqual(resumenMovimientosHoy([]), { count: 0, salio: 0, entro: 0 });
  assert.deepEqual(resumenMovimientosHoy(null), { count: 0, salio: 0, entro: 0 });
});

check("topes: con datos en su tarjeta, vacíos en una sola invitación", () => {
  const partidos = partirTopes(["dia", "semana", "mes"], new Set(["mes"]));
  assert.deepEqual(partidos, { conDatos: ["mes"], vacios: ["dia", "semana"] });
  assert.equal(textoTopesVacios(partidos.vacios), "Aún no tienes topes de día ni de semana.");
  assert.equal(textoTopesVacios(["dia", "semana", "mes"]), "Aún no tienes topes de día ni de semana ni límites por categoría.");
  assert.equal(textoTopesVacios(["semana"]), "Aún no tienes topes de semana.");
  assert.equal(textoTopesVacios(["mes"]), "Aún no tienes límites por categoría.");
  assert.equal(textoTopesVacios([]), "");
  // Sin widgets a la vista no sale ni tarjeta ni invitación.
  assert.deepEqual(partirTopes([], new Set(["mes"])), { conDatos: [], vacios: [] });
});

check("lo próximo enlaza a la pestaña de donde salió", () => {
  assert.deepEqual(destinoProximo({ origen: "plan" }), { href: "/metas", label: "Ver Metas →", tipo: "gasto planeado" });
  assert.deepEqual(destinoProximo({ origen: "deuda" }), { href: "/plan/pasivos", label: "Ver Deudas →", tipo: "pago de deuda" });
  assert.deepEqual(destinoProximo({ origen: "fijo" }), { href: "/plan/pagos-fijos", label: "Ver pagos fijos →", tipo: "gasto fijo" });
  assert.equal(destinoProximo(null).href, "/metas");
});

check("orden en pantalla: lo de hoy antes que el detalle, editar al final", () => {
  const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
  const orden = [
    'title="Necesita atención"',
    "Te queda este mes",
    'id="s-today-title"',
    "s-hoy-duo",
    "topesPartidos.conDatos.map",
    "s-topes-vacios",
    'title="De otras pestañas"',
    "<WidgetsEditor",
  ].map((marker) => hoy.indexOf(marker));
  assert.ok(orden.every((index) => index >= 0), `marcadores: ${orden.join(",")}`);
  assert.deepEqual([...orden].sort((a, b) => a - b), orden, "el orden de Hoy cambió");
  // La acción principal se ve sin buscar el + de abajo.
  assert.ok(hoy.includes('className="s-ghost s-hoy-anotar"'), "falta «+ Anotar» en Movimientos de hoy");
  assert.ok(hoy.includes('className="s-primary s-hoy-cta"'), "falta la acción del estado vacío");
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-hoy-resumen: FALLÓ");

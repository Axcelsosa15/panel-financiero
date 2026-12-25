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
  avisoUrgente,
  COLORES_CATEGORIA,
  colorCategoria,
  contextoMes,
  destinoProximo,
  estadoRitmoHoy,
  ordenarAtencion,
  movimientosPeriodo,
  partirMovimientosHoy,
  partirTopes,
  presupuestoRitmo,
  resumenMovimientosHoy,
  senalesSinEco,
  textoContextoMes,
  textoEstadoHoy,
  textoTarjetasVacias,
  tocaAhora,
  topeDestacado,
  urgenciaProximo,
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

check("presupuesto por día y semana: el ritmo para llegar a fin de mes", () => {
  // Quedan $606.85 y 12 días contando hoy: $50.57 por día, $354 por semana.
  assert.deepEqual(
    presupuestoRitmo({ budget: 1995, left: 606.85 }, 12),
    { porDia: 50.57, porSemana: 354, exceso: 0 },
  );
  // Quedan menos de 7 días: la semana no pasa del restante total.
  assert.deepEqual(
    presupuestoRitmo({ budget: 1000, left: 300 }, 3),
    { porDia: 100, porSemana: 300, exceso: 0 },
  );
  // Último día del mes: hoy es todo el presupuesto que queda.
  assert.deepEqual(
    presupuestoRitmo({ budget: 1000, left: 42.5 }, 1),
    { porDia: 42.5, porSemana: 42.5, exceso: 0 },
  );
});

check("lo gastado hoy se resta una sola vez del día", () => {
  const money = (n) => `$${n.toFixed(2)}`;
  // Amanecen $300 para 10 días: el día es de $30 y no se mueve al gastar.
  const alGastar = (salio) => {
    const ritmo = presupuestoRitmo({ budget: 1000, left: 300 - salio }, 10, salio);
    return { ritmo, estado: estadoRitmoHoy(ritmo, salio) };
  };
  for (const salio of [0, 15, 30, 45]) assert.equal(alGastar(salio).ritmo.porDia, 30, `gastando ${salio}`);
  assert.equal(alGastar(0).ritmo.porSemana, 210);
  assert.equal(alGastar(15).ritmo.porSemana, 210);
  assert.equal(alGastar(15).estado.quedaHoy, 15);
  assert.equal(alGastar(15).estado.pct, 50);
  assert.equal(textoEstadoHoy(alGastar(15).estado, alGastar(15).ritmo, money), "Vas bien hoy · quedan $15.00");
  // Gastar justo el día es 100 %, no «pasado»; un centavo más, sí.
  assert.deepEqual([alGastar(30).estado.nivel, alGastar(30).estado.pct], ["apretado", 100]);
  assert.equal(alGastar(30.01).estado.nivel, "pasado");
  assert.equal(textoEstadoHoy(alGastar(45).estado, alGastar(45).ritmo, money), "Pasado hoy · $15.00 de más");
  // El gasto de hoy vació el mes justo: el día sigue siendo el que amaneció.
  assert.deepEqual(presupuestoRitmo({ budget: 1000, left: 0 }, 10, 300), { porDia: 30, porSemana: 210, exceso: 0 });
  // El gasto de hoy pasó el mes: ritmo $0 y exceso, como siempre.
  assert.deepEqual(presupuestoRitmo({ budget: 1000, left: -20 }, 10, 320), { porDia: 0, porSemana: 0, exceso: 20 });
});

check("presupuesto por día y semana: pasado, sin límites y sin días", () => {
  // Ya se pasó: $0 y el exceso aparte, sin negativos confusos.
  assert.deepEqual(
    presupuestoRitmo({ budget: 1000, left: -25.5 }, 10),
    { porDia: 0, porSemana: 0, exceso: 25.5 },
  );
  assert.deepEqual(
    presupuestoRitmo({ budget: 1000, left: 0 }, 10),
    { porDia: 0, porSemana: 0, exceso: 0 },
  );
  // Sin límites mensuales no se inventan cifras.
  assert.equal(presupuestoRitmo({ budget: 0, left: 0 }, 12), null);
  // Mirando otro mes no hay días conocidos: tampoco.
  assert.equal(presupuestoRitmo({ budget: 1000, left: 500 }, null), null);
  assert.equal(presupuestoRitmo(null, 12), null);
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

check("atención sin eco: el ritmo no repite el héroe, las alertas reales se quedan", () => {
  const signals = [
    { id: "plan", level: "caution" },
    { id: "payday", level: "caution" },
    { id: "atraso", level: "warn" },
    { id: "semana", level: "ok" },
  ];
  // Con el héroe a la vista, «Ritmo del presupuesto» sobra: misma cifra y
  // mismo porcentaje que la tarjeta de abajo.
  assert.deepEqual(
    senalesSinEco(signals, true).map((s) => s.id),
    ["payday", "atraso", "semana"],
  );
  // Héroe oculto o sin límites: la señal es la única que habla del ritmo.
  assert.deepEqual(senalesSinEco(signals, false), signals);
  assert.deepEqual(senalesSinEco(null, true), []);
  assert.deepEqual(senalesSinEco(undefined, false), []);
});

check("estado del ritmo de hoy: bien, apretado y pasado con texto", () => {
  const ritmo = { porDia: 50.57, porSemana: 354, exceso: 0 };
  assert.deepEqual(estadoRitmoHoy(ritmo, 30.5), { nivel: "bien", etiqueta: "Vas bien hoy", salio: 30.5, quedaHoy: 20.07, pct: 60 });
  assert.equal(estadoRitmoHoy(ritmo, 45).nivel, "apretado");
  assert.equal(estadoRitmoHoy(ritmo, 50.57).nivel, "apretado", "justo en el día no es pasado");
  const pasado = estadoRitmoHoy(ritmo, 65.5);
  assert.equal(pasado.nivel, "pasado");
  assert.equal(pasado.quedaHoy, -14.93);
  assert.equal(estadoRitmoHoy({ porDia: 0, porSemana: 0, exceso: 25 }, 10).etiqueta, "Pasado este mes");
  assert.equal(estadoRitmoHoy(null, 10), null, "sin ritmo no se inventa estado");
  // La píldora del héroe es una línea corta: lo que queda o lo que sobra.
  // Cuánto llevas lo dice Movimientos y el día está en el ritmo: sin eco.
  const money = (n) => `$${n.toFixed(2)}`;
  assert.equal(textoEstadoHoy(estadoRitmoHoy(ritmo, 30.5), ritmo, money), "Vas bien hoy · quedan $20.07");
  assert.equal(textoEstadoHoy(pasado, ritmo, money), "Pasado hoy · $14.93 de más");
  const exceso = { porDia: 0, porSemana: 0, exceso: 25 };
  assert.equal(textoEstadoHoy(estadoRitmoHoy(exceso, 10), exceso, money), "Pasado este mes · ritmo $0");
  assert.equal(textoEstadoHoy(null, ritmo, money), "");
});

check("atención ordenada por urgencia y urgencia de lo próximo", () => {
  const orden = ordenarAtencion([
    { id: "semana", level: "ok" },
    { id: "payday", level: "caution" },
    { id: "atraso", level: "warn" },
    { id: "otra", level: "caution" },
  ]);
  assert.deepEqual(orden.map((s) => s.id), ["atraso", "payday", "otra", "semana"]);
  assert.deepEqual(urgenciaProximo(-1), { nivel: "warn", etiqueta: "Vencido" });
  assert.deepEqual(urgenciaProximo(0), { nivel: "warn", etiqueta: "Hoy" });
  assert.deepEqual(urgenciaProximo(1), { nivel: "caution", etiqueta: "Mañana" });
  assert.deepEqual(urgenciaProximo(3), { nivel: "caution", etiqueta: "En 3 días" });
  assert.deepEqual(urgenciaProximo(6), { nivel: "ok", etiqueta: "En 6 días" });
});

check("tope destacado y color de categoría estable", () => {
  const list = [
    { seccion: "variable", categoria: "Alimentos", mes: { pct: 34, over: false } },
    { seccion: "fijo", categoria: "Vivienda", mes: { pct: 100, over: false } },
    { seccion: "variable", categoria: "Transporte", mes: { pct: 6, over: false } },
  ];
  assert.equal(topeDestacado(list, "mes"), "variable:Alimentos", "un fijo completo es lo esperado: no se destaca");
  const fijoPasado = list.map((row) => (row.seccion === "fijo" ? { ...row, mes: { pct: 100, over: true } } : row));
  assert.equal(topeDestacado(fijoPasado, "mes"), "fijo:Vivienda", "un fijo que se pasó sí se destaca");
  const variableLlena = [...list, { seccion: "variable", categoria: "Ropa", mes: { pct: 100, over: false } }];
  assert.equal(topeDestacado(variableLlena, "mes"), "variable:Ropa");
  const conPasado = [...list, { seccion: "variable", categoria: "Ocio", mes: { pct: 100, over: true } }];
  assert.equal(topeDestacado(conPasado, "mes"), "variable:Ocio", "el pasado gana al que está justo");
  assert.equal(topeDestacado(list.slice(0, 1), "mes"), null);
  assert.equal(colorCategoria("Alimentos"), colorCategoria("alimentos"), "misma categoría, mismo color");
  assert.ok(COLORES_CATEGORIA.includes(colorCategoria("Transporte")));
});

check("movimientos de hoy: se pliegan tras 5 y el resto se resume", () => {
  const moves = Array.from({ length: 13 }, (_, i) => ({
    section: i === 12 ? "ingreso" : "variable",
    amount: i === 12 ? 1250 : 10 + i,
  }));
  const plegado = partirMovimientosHoy(moves, false);
  assert.equal(plegado.visibles.length, 5);
  assert.equal(plegado.ocultos, 8);
  // Ocultos: 15+16+17+18+19+20+21 de salida y el ingreso de 1250 aparte.
  assert.equal(plegado.salioOcultos, 126);
  assert.equal(plegado.entroOcultos, 1250);
  const abierto = partirMovimientosHoy(moves, true);
  assert.equal(abierto.visibles.length, 13);
  assert.equal(abierto.ocultos, 0);
  // Con 6 o menos no se esconde nada: plegar uno solo no ahorra pantalla.
  assert.equal(partirMovimientosHoy(moves.slice(0, 6), false).ocultos, 0);
  assert.equal(partirMovimientosHoy(moves.slice(0, 7), false).ocultos, 2);
  assert.deepEqual(partirMovimientosHoy(null, false), { visibles: [], ocultos: 0, salioOcultos: 0, entroOcultos: 0 });
  const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
  assert.ok(hoy.includes('className="s-hoy-moves-toggle"'), "falta el botón de expandir movimientos");
  assert.ok(hoy.includes("aria-expanded={movimientosAbiertos}"), "el botón debe anunciar si está abierto");
});

check("orden actual y V3: comparten las tarjetas y conservan sus acciones", () => {
  const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
  const render = hoy.slice(hoy.indexOf("const renderBlock"));
  // El orden ya no está escrito en el JSX: sale de bloquesHoy() (hoyWidgets.js),
  // y el de fábrica de cada diseño lo fija server/verify-hoy-widgets.js.
  assert.ok(hoy.includes("bloquesHoy(widgets, layoutV3"), "Hoy pinta en el orden de bloquesHoy");
  assert.ok(render.includes("{blocks.map(renderBlock)}"), "Hoy recorre los bloques en orden");
  for (const marker of ["node = monthlyCard", "node = movementCard", "duoCards(block.ids)", "topesVacios", "<TopesWidget", "dashboard(block)", "s-v3-extra-grid", "s-v3-dashboard"]) assert.ok(hoy.includes(marker), marker);
  // V3: Movimientos va dentro del tablero de arriba cuando sigue a Cheque.
  assert.ok(hoy.includes('{block.movimientos ? arreglo("movimientos", movementCard) : null}'), "V3 prioriza movimientos");
  for(const marker of ['title="Necesita atención"','title="De otras pestañas"','<WidgetsEditor']) assert.ok(render.includes(marker),marker);
  // El presupuesto por día y por semana vive en el héroe, primera pantalla.
  assert.ok(hoy.includes("Presupuesto por día"), "falta «Presupuesto por día» en el héroe");
  assert.ok(hoy.includes("Presupuesto por semana"), "falta «Presupuesto por semana» en el héroe");
  // La acción principal se ve sin buscar el + de abajo.
  assert.ok(hoy.includes('className="s-ghost s-hoy-anotar"'), "falta «+ Anotar» en Movimientos de hoy");
  assert.ok(hoy.includes('className="s-primary s-hoy-cta"'), "falta la acción del estado vacío");
});

check("la línea de arriba sale solo con algo urgente y la tarjeta lejos", () => {
  const warn = { id: "atraso", level: "warn", label: "Deuda atrasada" };
  const caution = { id: "semana", level: "caution", label: "Vence en próximos 7 días" };
  const abajo = ["disponible", "mes", "otras", "atencion"];
  assert.deepEqual(avisoUrgente([warn, caution], abajo), { cuenta: "1 urgente", texto: "Deuda atrasada" });
  assert.deepEqual(avisoUrgente([warn, { ...warn, label: "Pagos" }], abajo), { cuenta: "2 urgentes", texto: "Deuda atrasada y 1 más" });
  assert.equal(avisoUrgente([caution], abajo), null, "por revisar no interrumpe");
  assert.equal(avisoUrgente([warn], ["disponible", "mes"]), null, "quitaste la tarjeta");
  assert.equal(avisoUrgente([warn], ["disponible", "atencion", "mes"]), null, "ya la tienes arriba");
  assert.equal(avisoUrgente(null, null), null);
});

check("«Lo que toca ahora»: una sola cosa, en orden, y nada si no hay nada", () => {
  const warn = { id: "atraso", level: "warn", label: "Deuda atrasada", value: "$682", status: "6 deudas atrasadas · $682 registrados para ponerte al día", href: "#/plan/pasivos" };
  const caution = { id: "semana", level: "caution", label: "Vence en próximos 7 días", value: "—", status: "x", href: "#/metas" };
  const enPantalla = ["disponible", "mes", "movimientos", "proximo", "otras", "atencion"];
  const renta = { name: "Renta", amount: 950, days: 1, origen: "fijo" };
  const urgente = tocaAhora({ senales: [caution, warn], enPantalla, proximo: renta, sinCategoria: 3 });
  assert.deepEqual([urgente.tipo, urgente.titulo, urgente.cifra, urgente.detalle, urgente.href, urgente.alertas], ["urgente", "Deuda atrasada", "$682", "6 deudas atrasadas", "#/plan/pasivos", 2]);
  assert.equal(tocaAhora({ senales: [{ ...warn, value: "—" }], enPantalla }).cifra, null, "sin importe no se enseña un guion ni $0");
  // Sin urgencias: el pago de mañana, a la pestaña de donde sale.
  const pago = tocaAhora({ senales: [caution], enPantalla, proximo: renta, sinCategoria: 3 });
  assert.deepEqual([pago.tipo, pago.etiqueta, pago.monto, pago.href, pago.alertas], ["pago", "Mañana", 950, "/plan/pagos-fijos", 0]);
  assert.equal(tocaAhora({ enPantalla, proximo: { ...renta, days: -2 } }).etiqueta, "Vencido");
  // Un pago más lejos no interrumpe; siguen los movimientos sin categoría.
  const ordenar = tocaAhora({ enPantalla, proximo: { ...renta, days: 2 }, sinCategoria: 1 });
  assert.deepEqual([ordenar.tipo, ordenar.titulo], ["categoria", "1 movimiento sin categoría"]);
  // Lo que quitaste de Hoy, o ya tienes arriba, no vuelve por aquí.
  assert.equal(tocaAhora({ senales: [warn], enPantalla: ["disponible", "mes"], proximo: renta, sinCategoria: 3 }), null);
  assert.equal(tocaAhora({ enPantalla: ["proximo", "mes"], proximo: renta }), null, "Lo próximo ya abre Hoy");
  assert.equal(tocaAhora({ enPantalla, proximo: null, sinCategoria: 0 }), null, "no se inventa una tarea");
  assert.equal(tocaAhora(), null);
});

check("las tarjetas vacías se cuentan por lo que son: falta un dato o no hay novedades", () => {
  const falta = { tipo: "falta" }, nada = { tipo: "nada" };
  assert.deepEqual(textoTarjetasVacias([falta, nada, falta]), { titulo: "Faltan 2 datos", resto: "1 sin novedades" });
  assert.deepEqual(textoTarjetasVacias([falta]), { titulo: "Falta 1 dato", resto: "Ver" });
  assert.deepEqual(textoTarjetasVacias([nada, nada]), { titulo: "Sin novedades", resto: "2 tarjetas" });
});

check("períodos del resumen: fechas reales de plan, sin futuro ni transferencias", () => {
  const state = { today: "2026-12-02", ledger: [
    { month: { kind: "plan" }, transactions: [
      { id: 1, date: "2026-11-28", amount: 20, section: "variable" },
      { id: 2, date: "2026-12-01", amount: 30, section: "ingreso" },
      { id: 3, date: "2026-12-03", amount: 50, section: "variable" },
      { id: 4, date: "2026-12-02", amount: 80, transferGroupId: 9 }
    ] },
    { month: { kind: "real" }, transactions: [{ id: 5, date: "2026-12-01", amount: 99 }] },
  ] };
  assert.deepEqual(movimientosPeriodo(state,"semana").map(t=>t.id), [2,1]);
  assert.deepEqual(movimientosPeriodo(state,"mes").map(t=>t.id), [2]);
  assert.equal(resumenMovimientosHoy(movimientosPeriodo(state,"semana")).salio, 20);
});
console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-hoy-resumen: FALLÓ");

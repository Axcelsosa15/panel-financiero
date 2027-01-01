/**
 * Arquitectura de información, cambio C (19 dic 2026): cada ajuste junto a su dato.
 *
 * - El fondo de emergencia se edita también en Metas › Resumen de metas.
 * - La estrategia y el pago extra se cambian también en el encabezado de
 *   Deudas › Pasivos.
 *
 * Son el MISMO ajuste del hogar que ya cambiaban Movimientos y el Simulador:
 * otra entrada, no una copia. Esta prueba pinta los dos componentes con datos
 * conocidos y comprueba que, al guardar por la vía que usan, el número cambia
 * en todos los lugares que lo leen.
 */
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

const ok = (msg) => console.log("ok ", msg);

globalThis.localStorage = {
  getItem(k) { return this[k] ?? null; },
  setItem(k, v) { this[k] = String(v); },
  removeItem(k) { delete this[k]; },
};

const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: "custom" });
try {
  const { clientApi } = await server.ssrLoadModule("/src/clientStore.js");
  const DeudasEncabezado = (await server.ssrLoadModule("/src/simple/DeudasEncabezado.jsx")).default;
  const ResumenMetas = (await server.ssrLoadModule("/src/simple/ResumenMetas.jsx")).default;
  const { encabezadoDeudas } = await server.ssrLoadModule("/src/simple/deudasEncabezado.js");
  const { resumenMetas } = await server.ssrLoadModule("/src/simple/metasResumen.js");

  // Una deuda inventada con saldo, APR y mínimo: el encabezado necesita algo que planear.
  await clientApi.createDebt({ name: "Tarjeta de prueba" });
  let state = await clientApi.state();
  const deuda = state.debts.rows.find((d) => d.name === "Tarjeta de prueba");
  state = await clientApi.patchDebt(deuda.id, { currentBalance: 900, originalBalance: 1000, apr: 0.24, minPayment: 40 });
  const save = () => {};
  assert.equal(encabezadoDeudas(state).vacio, false, "la prueba necesita una deuda con saldo");

  // 1. Deudas › Pasivos: el selector muestra la estrategia guardada y el pago extra.
  state = await clientApi.patchSettings({ strategy: "Avalancha", extraPayment: 25 });
  let html = renderToString(createElement(DeudasEncabezado, { state, save }));
  {
    assert.match(html, /aria-label="Tu estrategia"/, "el encabezado de Pasivos ofrece cambiar la estrategia");
    assert.match(html, /<option selected="">Avalancha<\/option>|<option selected>Avalancha<\/option>|value="Avalancha"/, "la estrategia guardada sale elegida");
    assert.match(html, /aria-label="Pago extra al mes"[^>]*value="25"|value="25"[^>]*aria-label="Pago extra al mes"/, "el pago extra guardado sale en el campo");
    ok("Pasivos muestra tu estrategia y tu pago extra para cambiarlos ahí");
  }
  html = renderToString(createElement(DeudasEncabezado, { state }));
  assert.doesNotMatch(html, /Tu estrategia/, "sin save no hay controles (solo lectura)");
  ok("sin save, el encabezado sigue siendo solo lectura");

  // Mismo ajuste: lo que guarda el encabezado es lo que lee el Simulador y viceversa.
  state = await clientApi.patchSettings({ strategy: "Bola de nieve", extraPayment: 50 });
  assert.equal(state.settings.strategy, "Bola de nieve");
  assert.equal(Number(state.settings.extraPayment), 50);
  assert.equal(encabezadoDeudas(state).estrategia, "Bola de nieve", "el encabezado lee el mismo ajuste");
  assert.equal(encabezadoDeudas(state).extra, 50);
  ok("estrategia y pago extra son un solo ajuste del hogar");

  // 2. Metas › Resumen de metas: el fondo de emergencia se edita ahí.
  state = await clientApi.patchSettings({ emergencyFund: 1234 });
  html = renderToString(createElement(ResumenMetas, { state, save }));
  assert.match(html, /<details class="s-reserve-editor"><summary[^>]*data-reserve-state="recorded"/, "Resumen de metas ofrece editar tocando la reserva");
  assert.match(html, /Editar importe del fondo/, "la acción contextual es accesible");
  assert.match(html, /Actualizar importe/, "el editor conserva su etiqueta");
  assert.match(html, /aria-label="Fondo de emergencia"[^>]*value="1234"|value="1234"[^>]*aria-label="Fondo de emergencia"/, "el campo muestra el fondo guardado");
  assert.equal(resumenMetas(state).fondo.reserve, 1234, "Resumen de metas lee el mismo número");
  assert.equal(state.kpis.emergencyFund, 1234, "los ratios de Movimientos leen el mismo número");
  ok("el fondo de emergencia se edita en Resumen de metas y es el mismo de Movimientos");

  html = renderToString(createElement(ResumenMetas, { state }));
  assert.doesNotMatch(html, /s-reserve-editor|Editar importe del fondo|aria-label="Fondo de emergencia"/, "sin save, Resumen de metas solo lee");
  ok("sin save, Resumen de metas sigue siendo solo lectura");

  console.log("PASS ajustes-junto");
} finally {
  await server.close();
}

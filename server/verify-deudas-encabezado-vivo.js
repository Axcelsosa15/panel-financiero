/**
 * Encabezado de Deudas vivo (26 dic 2026).
 *
 * - Las tres estrategias se eligen también tocando su tarjeta.
 *   El selector «Tu estrategia» sigue.
 * - Cada estrategia lleva una barra de plazo y lo que gana o pierde frente a la tuya.
 * - El pago extra trae atajos y una línea de impacto calculada con el mismo
 *   simulate() del Simulador.
 * - Solo hay un aviso con role=status (el de Guardado), y nada se anima con
 *   «reducir movimiento». Las cifras no cuentan hasta el total.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString as rts } from "react-dom/server";

// React separa textos vecinos con <!-- -->; se quitan para leer el texto tal cual.
const renderToString = (el) => rts(el).replaceAll("<!-- -->", "");

const ok = (msg) => console.log("ok ", msg);
globalThis.localStorage = {
  getItem(k) { return this[k] ?? null; },
  setItem(k, v) { this[k] = String(v); },
  removeItem(k) { delete this[k]; },
};

const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: "custom" });
try {
  const { clientApi } = await server.ssrLoadModule("/src/clientStore.js");
  const mod = await server.ssrLoadModule("/src/simple/DeudasEncabezado.jsx");
  const DeudasEncabezado = mod.default;
  const { encabezadoDeudas } = await server.ssrLoadModule("/src/simple/deudasEncabezado.js");
  const { simulate, activeDebtSummary, asDate } = await server.ssrLoadModule("/server/finance.js");

  for (const [name, b, apr, min] of [["Tarjeta A", 2400, 0.29, 70], ["Préstamo B", 600, 0.08, 40]]) {
    await clientApi.createDebt({ name });
    const st = await clientApi.state();
    const d = st.debts.rows.find((r) => r.name === name);
    await clientApi.patchDebt(d.id, { currentBalance: b, originalBalance: b, apr, minPayment: min });
  }
  let state = await clientApi.patchSettings({ strategy: "Bola de nieve", extraPayment: null });
  const save = () => {};
  const h = encabezadoDeudas(state);
  assert.equal(h.vacio, false);

  let html = renderToString(createElement(DeudasEncabezado, { state, save }));
  assert.match(html, /aria-label="Tu estrategia"/, "el selector sigue");
  assert.match(html, /<button[^>]*class="s-deudas-opcion"[^>]*aria-pressed="true"[^>]*>[\s\S]*?Bola de nieve · la tuya/, "tu estrategia sale marcada en su tarjeta");
  assert.match(html, /<button[^>]*class="s-deudas-opcion"[^>]*aria-pressed="false"[^>]*>[\s\S]*?Avalancha/, "Avalancha se puede elegir tocando su tarjeta");
  assert.match(html, /<button[^>]*class="s-deudas-opcion"[^>]*aria-pressed="false"[^>]*><span>Híbrida<\/span>/, "Híbrida también se elige");
  assert.equal((html.match(/class="s-deudas-barra"/g) || []).length, 3, "una barra de plazo por estrategia");
  assert.match(html, /class="s-deudas-frente"/, "las otras dicen qué ganan o pierden frente a la tuya");
  ok("las tarjetas eligen la estrategia y comparan su plazo");

  for (const label of ["Sin extra", "+$50", "+$100", "+$200"]) assert.ok(html.includes(`>${label}</button>`), `atajo ${label}`);
  assert.match(html, /aria-pressed="true"[^>]*>Sin extra<\/button>/, "sin extra guardado: el atajo «Sin extra» sale marcado");
  ok("el pago extra trae atajos y marca el guardado");

  // La línea de impacto usa el mismo simulate(): $50 de prueba frente a 0.
  const debts = activeDebtSummary(state.debts.rows).rows;
  const hoy = asDate(state.today);
  const start = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
  const con50 = simulate({ debts, strategy: "Bola de nieve", extra: 50, start });
  const i = mod.impactoExtra(state, h);
  assert.equal(i.tipo, "prueba");
  assert.equal(i.adelanto, h.meses - con50.months, "los meses de adelanto salen del Simulador");
  assert.match(html, /class="s-deudas-impacto"/);
  assert.match(html, /quedarías libre/);
  ok("sin extra, la línea dice qué harían $50 al mes, con las cuentas del Simulador");

  state = await clientApi.patchSettings({ extraPayment: 100 });
  html = renderToString(createElement(DeudasEncabezado, { state, save }));
  assert.match(html, /aria-pressed="true"[^>]*>\+\$100<\/button>/, "el atajo de $100 sale marcado");
  assert.match(html, /Con tus <strong>\$100<\/strong> de extra/);
  assert.match(html, /que sin pago extra\./);
  ok("con extra, la línea dice cuánto te adelanta frente a no pagar extra");

  assert.doesNotMatch(html, /role="status"/, "sin un cambio hecho aquí no hay ningún aviso de estado");
  html = renderToString(createElement(DeudasEncabezado, { state }));
  const buttons=[...html.matchAll(/<button[^>]*>/g)].map(match=>match[0]);
  assert.equal(buttons.length,1,"solo el control de detalle de lectura");
  assert.match(buttons[0],/class="pf-card-detail-toggle"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(html, /<button[^>]*aria-pressed=/,"sin save no hay controles de estrategia o extra");
  assert.doesNotMatch(html, /s-deudas-impacto/, "sin save no hay línea de impacto");
  ok("sin save, el encabezado sigue siendo solo lectura");
  assert.equal(mod.debtUndoScrollDelta({top:620,bottom:664},120,624),52,"undo under the footer requires minimum positive scroll");
  assert.equal(mod.debtUndoScrollDelta({top:80,bottom:124},120,624),-52,"undo under header needs minimum negative scroll");
  assert.equal(mod.debtUndoScrollDelta({top:300,bottom:344},120,624),0,"already reachable consumes no scroll");

  const css = readFileSync(new URL("../src/simple/deudas.css", import.meta.url), "utf8");
  const vivo = css.slice(css.indexOf("Encabezado de Deudas vivo"));
  assert.ok(vivo.length > 100, "el bloque del encabezado vivo existe");
  for (const [, props] of vivo.matchAll(/transition:\s*([^;]+);/g)) {
    for (const parte of props.replace(/var\([^)]*\)/g, "curva").split(",")) {
      assert.match(parte.trim(), /^(none|transform|opacity|background-color|border-color)\b/, `solo se animan transform, opacity o color: ${parte}`);
      const ms = parte.match(/(\d+)ms/);
      if (ms) assert.ok(Number(ms[1]) <= 200, `200 ms o menos: ${parte}`);
    }
  }
  const keyframes = vivo.split("\n").filter((l) => l.startsWith("@keyframes"));
  assert.ok(keyframes.length >= 2, "hay keyframes del encabezado");
  for (const linea of keyframes) {
    const props = [...linea.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    assert.ok(props.length && props.every((x) => x === "opacity" || x === "transform"), `los keyframes solo tocan transform y opacity: ${linea}`);
  }
  assert.match(vivo, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none[\s\S]*transition: none/, "con reducir movimiento no se mueve nada");
  ok("movimiento dentro de las reglas del 24 dic");

  console.log("PASS deudas-encabezado-vivo");
} finally {
  await server.close();
}

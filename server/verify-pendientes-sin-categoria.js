/**
 * Pendientes sin categorías de la sección (auditoría B3, 24 dic 2026).
 *
 * Antes, si no había categorías del tipo del gasto (fijo o variable), el
 * selector salía vacío y no había forma de salir de ahí. Ahora sale un aviso
 * con «Crear categoría →», como en Gasto rápido. Con categorías, el selector y
 * Asignar siguen igual.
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

const estado = (categories) => ({
  today: "2026-12-24",
  categories,
  months: { plan: [{ id: 1, label: "Diciembre" }] },
  ledger: [{
    month: { id: 1 },
    transactions: [
      { id: 11, section: "variable", amount: 12, name: "", notes: "Café", date: "2026-12-23" },
      { id: 12, section: "fijo", amount: 40, name: "", notes: "Gimnasio", date: "2026-12-22" },
    ],
  }],
});

const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: "custom" });
try {
  const Organizar = (await server.ssrLoadModule("/src/simple/Organizar.jsx")).default;
  const { pendingTxns } = await server.ssrLoadModule("/src/simple/simpleModel.js");
  // Quita los marcadores <!-- --> que React deja entre trozos de texto.
  const pintar = (state) => renderToString(createElement(Organizar, { tab: "pendientes", state, save: () => {} })).replace(/<!-- -->/g, "");

  // La prueba necesita dos pendientes, uno de cada sección.
  assert.equal(pendingTxns(estado([])).length, 2, "la prueba necesita dos pendientes");

  {
    const html = pintar(estado([]));
    assert.doesNotMatch(html, /<select/, "sin categorías no sale un selector vacío");
    assert.match(html, /No tienes categorías de gastos variables\./, "el aviso dice que faltan las variables");
    assert.match(html, /No tienes categorías de gastos fijos\./, "el aviso dice que faltan las fijas");
    const enlaces = html.match(/href="#\/herramientas\/categorias"[^>]*>Crear categoría →/g) || [];
    assert.equal(enlaces.length, 2, "cada pendiente sin categorías trae su enlace a Categorías");
    assert.match(html, /aria-label="Quitar Café"/, "quitar el pendiente sigue disponible");
    ok("sin categorías: aviso y «Crear categoría →» en lugar del selector vacío");
  }

  {
    // Solo hay variables: el café se asigna como siempre y el gimnasio pide crear una fija.
    const html = pintar(estado([{ id: 1, name: "Comida", group: "variable", sortOrder: 1 }]));
    assert.equal((html.match(/<select/g) || []).length, 1, "solo el pendiente con categorías lleva selector");
    assert.match(html, /<option value="Comida">Comida<\/option>/, "el selector ofrece la categoría de su sección");
    assert.match(html, />Asignar</, "Asignar sigue en el pendiente con categorías");
    assert.match(html, /No tienes categorías de gastos fijos\./, "el fijo sin categorías avisa");
    assert.doesNotMatch(html, /No tienes categorías de gastos variables\./, "el variable no avisa si hay categorías");
    ok("con categorías de una sola sección: selector donde hay, enlace donde falta");
  }
} finally {
  await server.close();
}

console.log("PASS pendientes sin categoría");

/**
 * Pendientes sin categorías de la sección (auditoría B3, 24 dic 2026).
 *
 * Antes, si no había categorías del tipo del gasto (fijo o variable), el
 * selector salía vacío y no había forma de salir de ahí. Ahora sale un aviso
 * con «Crear categoría →», como en Gasto rápido. Con categorías, el selector y
 * guardar al elegir siguen igual.
 */
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { confirmLedgerName } from "../src/ledgerConfirm.js";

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
  const { pendingTxns, expenseCategories } = await server.ssrLoadModule("/src/simple/simpleModel.js");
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
    assert.doesNotMatch(html, />Asignar</, "elegir ya guarda: sin nada elegido no hay botón Asignar (L2-5)");
    assert.match(html, /No tienes categorías de gastos fijos\./, "el fijo sin categorías avisa");
    assert.doesNotMatch(html, /No tienes categorías de gastos variables\./, "el variable no avisa si hay categorías");
    ok("con categorías de una sola sección: selector donde hay, enlace donde falta");
  }
  {
    // AUD-032: an unnamed bank expense no longer becomes a debt payment just
    // by getting a category with the debt's name, so assigning it has nothing to
    // double-count and does not prompt. The shared guard still runs before the
    // row animation or mutation (it covers card purchases and «deuda» rows).
    const today = new Date(2026, 11, 24);
    const model = seedToModel(initialData(today));
    model.accounts = [{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
    model.debts = [{id:1,name:"Acreedor QA",currentBalance:800,minPayment:40,apr:.12,dueDay:25,sortOrder:1}];
    model.manualPayments = [{id:1,debtName:"Acreedor QA",amount:20,date:"2026-12-24",sortOrder:1}];
    model.categories.push({id:500,name:"Acreedor QA",group:"variable",sortOrder:500});
    model.txns = [{id:1,monthId:1,week:4,section:"variable",name:null,amount:20,date:"2026-12-24",accountId:1,sortOrder:1}];
    const state = compute(model,today), txn = pendingTxns(state)[0];
    const name = expenseCategories(state).find(c=>c.name==="Acreedor QA").name;
    assert.equal(state.debts.rows[0].totalPaid,20);
    assert.equal(state.debts.rows[0].doubleCountRisk,false);
    let prompts=0;
    assert.equal(await confirmLedgerName({next:name,section:txn.section,accountId:txn.accountId,
      accounts:state.accounts.rows,txns:[txn],manualPayments:model.manualPayments,
      confirm:()=>{prompts++;return false;}}),true);
    assert.equal(prompts,0);assert.equal(model.txns[0].name,null);
    const source = readFileSync(new URL("../src/simple/Organizar.jsx",import.meta.url),"utf8");
    const assign = source.slice(source.indexOf("const assign = async (txn, boton)"),source.indexOf("const remove = async (txn, boton)"));
    assert.match(assign,/if \(!\(await confirmLedgerName\([\s\S]*?\)\)\) return;/);
    assert.ok(assign.indexOf("confirmLedgerName(") < assign.indexOf("suavizarBaja("));
    assert.ok(assign.indexOf("suavizarBaja(") < assign.indexOf("api.patchTxn("));
    assert.doesNotMatch(assign,/setChoice\(/,"declining must preserve selected category");
    model.txns[0].name=name;const after=compute(model,today);
    assert.equal(after.debts.rows[0].totalPaid,20,"only the loose payment pays");
    assert.equal(after.debts.rows[0].doubleCountRisk,false);
    assert.deepEqual(after.debts.rows[0].otherSectionPayments,{count:1,amount:20},"Pasivos points at the variable row");
    ok("Pendientes: asignar una categoría con nombre de deuda ya no la paga ni pide confirmar; el aviso sigue antes de mover la fila");
  }

} finally {
  await server.close();
}

console.log("PASS pendientes sin categoría");

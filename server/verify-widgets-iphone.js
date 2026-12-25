/**
 * Los widgets de Scriptable, ejecutados con un iPhone de mentira que apunta
 * cada texto que pintan. Lo que fija: un mes pasado de presupuesto no se lee
 * como dinero que queda, y la cifra del día dice que es presupuesto.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ritmoSnapshot } from "../src/ritmoSnapshot.js";

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

async function pintar(archivo, snapshot) {
  const textos = [];
  const caja = () => ({
    addText: (texto) => { textos.push(texto); return {}; },
    addStack: caja,
    addSpacer() {},
    layoutVertically() {},
  });
  const iphone = {
    Color: Object.assign(function Color() {}, { gray() {}, white() {} }),
    Font: new Proxy({}, { get: () => () => ({}) }),
    ListWidget: function ListWidget() { return caja(); },
    Request: function Request() { this.loadJSON = async () => snapshot; },
    Script: { setWidget() {}, complete() {} },
    config: { runsInWidget: true, widgetFamily: "medium" },
  };
  const codigo = readFileSync(new URL(`../scriptable/${archivo}`, import.meta.url), "utf8");
  await new AsyncFunction(...Object.keys(iphone), codigo)(...Object.values(iphone));
  return textos;
}

const ahora = new Date();
const dos = (n) => String(n).padStart(2, "0");
const fecha = `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
const bien = ritmoSnapshot({ budgetTotal: 1000, gastadoMes: 700, gastadoHoy: 10, diasRestantes: 10, fecha });
const pasado = ritmoSnapshot({ budgetTotal: 1000, gastadoMes: 1200.5, gastadoHoy: 20, diasRestantes: 7, fecha });

let textos = await pintar("PanelRitmoWidget.js", bien);
assert.ok(textos.includes("QUEDA HOY · PRESUPUESTO"), textos.join(" / "));
assert.ok(textos.includes("$21") && textos.includes("Mes: $300"), textos.join(" / "));

textos = await pintar("PanelRitmoWidget.js", pasado);
assert.ok(textos.includes("Mes: −$200.50"), `el mes pasado lleva su signo: ${textos.join(" / ")}`);
assert.ok(textos.includes("$0"), "hoy queda $0, sin signo");

textos = await pintar("PanelHoyWidget.js", bien);
assert.ok(textos.includes("QUEDA HOY · PRESUPUESTO") && textos.includes("$21"), textos.join(" / "));

textos = await pintar("PanelBloqueoWidget.js", bien);
assert.ok(textos.includes("Vas bien · 32% del presupuesto de hoy"), textos.join(" / "));

for (const archivo of ["PanelRitmoWidget.js", "PanelHoyWidget.js", "PanelBloqueoWidget.js"]) {
  textos = await pintar(archivo, { ...bien, fecha: "2020-01-01" });
  assert.ok(textos.includes("Datos de ayer. Abre el panel."), `${archivo}: no enseña cifras viejas`);
}

console.log("PASS widgets del iPhone: presupuesto con su nombre y con su signo");

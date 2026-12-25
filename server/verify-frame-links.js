/**
 * Enlaces de piezas viejas dentro del marco nuevo (src/simple/frameLinks.js).
 *
 * La fuga que cierra: antes la traducción ocurría al PULSAR y el manejador se
 * saltaba ⌘+clic, Ctrl+clic y clic central, así que el navegador abría la ruta
 * vieja y la pestaña nueva mostraba el PANEL CLÁSICO. Ahora se reescribe el
 * `href`, así que el destino correcto lo recibe todo lo que hace el navegador
 * por su cuenta. Aquí se prueba la decisión, que es lo que tenía el fallo;
 * el enganche al DOM vive en useFrameLinks.js.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CLASSIC_ATTR, applyFrameLinks, frameHref } from "../src/simple/frameLinks.js";
import { allSimplePaths, simpleRoute } from "../src/simple/routes.js";
import { classicHref } from "../src/simple/links.js";

/** Ancla de mentira con lo justo que mira frameLinks.js. */
function anchor(href, { dataset = {}, target = "" } = {}) {
  const attrs = { href };
  return {
    dataset,
    target,
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    setAttribute: (name, value) => { attrs[name] = value; },
    get href() { return attrs.href; },
    get classic() { return attrs[CLASSIC_ATTR] ?? null; },
  };
}

function root(...anchors) {
  return { querySelectorAll: () => anchors };
}

/* --- qué href toca poner --- */

assert.equal(frameHref(anchor("#/deudas")), "#/plan/pasivos");
assert.equal(frameHref(anchor("#/proximos")), "#/metas/proximos");
assert.equal(frameHref(anchor("#/equity#ahorros")), "#/patrimonio/capital#ahorros");
console.log("ok  ruta vieja → pestaña del marco");

assert.equal(frameHref(anchor("#/plan/pasivos")), null, "ya está en el marco");
assert.equal(frameHref(anchor("#/mesada")), null, "no hay pestaña equivalente");
assert.equal(frameHref(anchor("https://ejemplo.com")), null, "enlace externo");
assert.equal(frameHref(anchor("#sin-cuenta")), null, "ancla de la misma página");
assert.equal(frameHref(null), null);
console.log("ok  lo que no hay que tocar, no se toca");

assert.equal(frameHref(anchor("#/ajustes", { dataset: { salirDelMarco: "" } })), null);
assert.equal(frameHref(anchor("#/cheque", { dataset: { salirDelMarco: "" } })), null);
console.log("ok  las salidas deliberadas al panel clásico se respetan");

assert.equal(frameHref(anchor("#/deudas", { target: "_blank" })), null, "el enlace ya decide dónde abre");
console.log("ok  con target se deja en paz");

/* --- la reescritura sobre un trozo del marco --- */

const deudas = anchor("#/deudas");
const salida = anchor("#/ajustes", { dataset: { salirDelMarco: "" } });
const propio = anchor("#/plan/mes");
const tree = root(deudas, salida, propio);

assert.equal(applyFrameLinks(tree), 1, "solo se reescribe el que lo necesita");
assert.equal(deudas.href, "#/plan/pasivos");
assert.equal(deudas.classic, "#/deudas", "la ruta vieja queda guardada");
assert.equal(salida.href, "#/ajustes");
assert.equal(propio.href, "#/plan/mes");
console.log("ok  reescribe lo justo y guarda la ruta vieja");

assert.equal(applyFrameLinks(tree), 0, "idempotente: la segunda pasada no cambia nada");
assert.equal(deudas.href, "#/plan/pasivos");
assert.equal(applyFrameLinks(null), 0);
assert.equal(applyFrameLinks({}), 0);
console.log("ok  idempotente y a prueba de raíz vacía");

/* --- la regresión de verdad: ningún href del marco sale al panel clásico --- */

// Cada ruta vieja que tiene pestaña, reescrita, cae dentro del marco. Si una
// cayera fuera, ⌘+clic volvería a abrir el panel clásico.
const viejas = [
  "#/detalle", "#/deudas", "#/anual", "#/cuentas", "#/balance", "#/equity",
  "#/prop-firms", "#/panorama", "#/simulador", "#/etapas", "#/categorias",
  "#/ajustes", "#/avisos", "#/ayuda", "#/mapa-financiero", "#/mapa-bancario", "#/presupuesto", "#/proximos",
  "#/mes", "#/cheque", "#/mes/12/semana/2", "#/cuentas#transferencia",
];
for (const href of viejas) {
  const mapped = frameHref(anchor(href));
  assert.ok(mapped, `${href} debería traducirse a una pestaña`);
  const path = mapped.slice(1).split("#")[0];
  assert.ok(
    simpleRoute(path),
    `${href} → ${mapped} se sale del marco: con ⌘+clic abriría el panel clásico`,
  );
}
console.log(`ok  ${viejas.length} rutas viejas aterrizan dentro del marco`);

// Y al revés: ninguna ruta propia del marco se reescribe (no hay bucles).
for (const path of allSimplePaths()) {
  assert.equal(frameHref(anchor(`#${path}`)), null, `#${path} no debería reescribirse`);
}
console.log(`ok  las ${allSimplePaths().length} rutas del marco se quedan como están`);

/* --- las salidas deliberadas llevan su marca --- */

// Un enlace que PROMETE el panel clásico y no lleva `data-salir-del-marco`
// se reescribiría a la pestaña desde la que se pulsó: el enlace mentiría y no
// llevaría a ninguna parte. Pasó de verdad al mover la reescritura a la raíz
// del marco, así que se comprueba en el código, no a ojo.
const PROMESAS = ["Vista clásica", "Panel completo →"];
const dir = new URL("../src/simple/", import.meta.url);
let salidas = 0;
for (const file of readdirSync(dir).filter((name) => name.endsWith(".jsx"))) {
  const source = readFileSync(new URL(file, dir), "utf8");
  for (const line of source.split("\n")) {
    if (!line.includes("<a ") || !PROMESAS.some((text) => line.includes(text))) continue;
    assert.ok(
      line.includes("data-salir-del-marco"),
      `src/simple/${file}: este enlace promete el panel clásico pero el marco lo reescribiría:\n    ${line.trim()}`,
    );
    salidas += 1;
  }
}
assert.ok(salidas >= 5, `esperaba al menos 5 salidas marcadas, encontré ${salidas}`);
console.log(`ok  las ${salidas} salidas al panel clásico llevan su marca`);

/* --- el panel clásico no debe enlazar a pantallas que solo sirve el marco --- */

// Un enlace escrito en código que pinta el panel clásico y que apunta a una
// ruta del marco expulsa al usuario al diseño nuevo sin avisar — el reflejo de
// la fuga que arregla este archivo. Si esa pantalla tiene equivalente clásico,
// hay que escribir la ruta vieja: funciona en el panel y el marco la reescribe
// sola.
//
// Pero «tiene equivalente clásico» hay que comprobarlo, no suponerlo. Estos
// cuatro saltan al diseño nuevo a propósito, porque esa pantalla NO existe en
// el panel clásico. Cada uno con su prueba, para que nadie los "arregle" como
// se intentó con el de los previstos:
const SALTOS_DELIBERADOS = new Map([
  ["#/", "el logo del panel: «volver al modo simple» (lo dice su aria-label)"],
  ["#/hoy/anotar", "Hoy › Anotar solo existe en el diseño nuevo"],
  ["#/mas", "Más (sincronizar móvil y computadora) solo existe en el diseño nuevo"],
  // Los previstos (state.plans) solo se crean y editan en el diseño nuevo:
  // src/simple/Futuro.jsx tiene PlanForm y PlanEdit, incluidos los que no
  // tienen fecha. Ninguna página del panel clásico menciona state.plans
  // siquiera — Próximos pinta state.upcoming, que son deudas y gastos fijos,
  // otra cosa. Mandar estos enlaces a #/proximos deja al usuario en una
  // pantalla donde lo que venía a completar no aparece.
  ["#/metas", "los previstos sin fecha o sin monto solo se editan en Metas (Futuro.jsx)"],
  ["#/plan#metodos-grupo", "la edición múltiple de métodos está en Varios gastos (Organizar.jsx/BatchMethod); la CTA anuncia modo diario"],
  ["#/plan/presupuesto#s-budget-title", "la asignación de topes a cuentas solo se edita en Presupuesto diario (Organizar.jsx); la CTA lo anuncia"],
]);

function jsxDe(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".jsx"))
    .map((entry) => [entry.name, readFileSync(new URL(entry.name, dir), "utf8")]);
}

const clasico = [
  ...jsxDe(new URL("../src/", import.meta.url)).map(([name, body]) => [`src/${name}`, body]),
  ...jsxDe(new URL("../src/pages/", import.meta.url)).map(([name, body]) => [`src/pages/${name}`, body]),
];
assert.ok(clasico.length > 20, `esperaba los .jsx del panel clásico, encontré ${clasico.length}`);

let revisados = 0;
for (const [file, source] of clasico) {
  for (const match of source.matchAll(/href="(#\/[^"]*)"/g)) {
    const href = match[1];
    if (SALTOS_DELIBERADOS.has(href)) continue;
    const path = href.slice(1).split("#")[0];
    const target = simpleRoute(path);
    assert.ok(
      !target,
      `${file}: «${href}» es una ruta del marco, así que desde el panel clásico expulsa al diseño nuevo.\n`
      + `    Escribe «${classicHref(target)}»: funciona en el panel y el marco la reescribe sola.\n`
      + "    Si el salto es a propósito, añádelo a SALTOS_DELIBERADOS con su motivo.",
    );
    revisados += 1;
  }
}
console.log(`ok  ${revisados} enlaces del panel clásico se quedan en el panel clásico`);

console.log("Frame link checks passed.");

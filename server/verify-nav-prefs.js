/**
 * Unit checks for client nav prefs (order + hide) — no browser needed.
 */
import {
  applyNavPrefs,
  defaultHrefOrder,
  moveNavLink,
  normalizePrefs,
  toggleNavHidden,
} from "../src/navPrefs.js";
import { NAV_GROUPS } from "../src/navGroups.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

const defaults = normalizePrefs(null);
check("default order length", defaults.order.length, defaultHrefOrder().length);
check("default hidden empty", defaults.hidden.length, 0);
check("default first", defaults.order[0], "/hoy");
check("límites por semana after hoy", defaults.order[1], "/presupuesto");
const legacy = normalizePrefs({ order: ["/panorama", "/detalle", "/mes"], hidden: [] });
check("saved prefs get hoy first", legacy.order.slice(0, 3), ["/hoy", "/panorama", "/detalle"]);

const junk = normalizePrefs({ order: ["/deudas", "/nope", "/panorama"], hidden: ["/nope", "/deudas"] });
check("drops unknown hrefs", junk.order.includes("/nope"), false);
check("keeps known order lead", junk.order[1], "/deudas");
check("hidden only known", junk.hidden, ["/deudas"]);

const moved = moveNavLink(defaults, "/detalle", -1);
check("move detalle up swaps with mes", moved.order.indexOf("/detalle") < moved.order.indexOf("/mes"), true);
check("hoy stays first", moved.order[0], "/hoy");

const noOp = moveNavLink(defaults, "/hoy", -1);
check("cannot move first up", noOp.order[0], "/hoy");

const across = moveNavLink(defaults, "/prop-firms", -1);
check("move prop-firms up swaps with equity", across.order.indexOf("/prop-firms") < across.order.indexOf("/equity"), true);
check("prop-firms still after cuentas", across.order.indexOf("/prop-firms") > across.order.indexOf("/cuentas"), true);
check("default deudas before patrimonio", defaults.order.indexOf("/deudas") < defaults.order.indexOf("/cuentas"), true);
check("simulador pertenece a deudas", defaults.order.indexOf("/simulador") < defaults.order.indexOf("/cuentas"), true);
check("cheque last in presupuesto", defaults.order.indexOf("/cheque") > defaults.order.indexOf("/detalle"), true);
const remapped = normalizePrefs({ order: ["/inversiones", "/deudas"], hidden: ["/inversiones"] });
check("remap inversiones to equity order", remapped.order[1], "/equity");
check("remap inversiones to equity hidden", remapped.hidden, ["/equity"]);

const hiddenOne = toggleNavHidden(defaults, "/ayuda");
check("hide ayuda", hiddenOne.hidden.includes("/ayuda"), true);
const shown = toggleNavHidden(hiddenOne, "/ayuda");
check("show ayuda again", shown.hidden.includes("/ayuda"), false);

let allButOne = defaults;
for (const href of defaults.order.slice(1)) {
  allButOne = toggleNavHidden(allButOne, href);
}
check("can hide all but one", allButOne.hidden.length, defaults.order.length - 1);
const refuse = toggleNavHidden(allButOne, defaults.order[0]);
check("refuse hide last visible", refuse.hidden.length, allButOne.hidden.length);

const visible = applyNavPrefs(NAV_GROUPS, hiddenOne, { includeHidden: false });
const flatVisible = visible.flatMap((g) => g.links.map((l) => l.href));
check("apply hides ayuda", flatVisible.includes("/ayuda"), false);

const editing = applyNavPrefs(NAV_GROUPS, hiddenOne, { includeHidden: true });
const flatEdit = editing.flatMap((g) => g.links.map((l) => ({ href: l.href, hidden: l.hidden })));
const ayuda = flatEdit.find((l) => l.href === "/ayuda");
check("edit mode still lists hidden", Boolean(ayuda), true);
check("edit mode marks hidden", ayuda?.hidden, true);

const reordered = applyNavPrefs(NAV_GROUPS, moved, { includeHidden: false });
const plan = reordered.find((g) => g.id === "plan");
check("presupuesto order after move", plan.links.map((l) => l.href), ["/presupuesto", "/detalle", "/mes", "/cheque"]);
check("presupuesto marks preserved", plan.links.map((l) => l.mark), ["Pb", "Dt", "Me", "Ch"]);

const defaultApplied = applyNavPrefs(NAV_GROUPS, defaults, { includeHidden: false });
// Desde el 19 dic las salas son los seis flujos del diseño nuevo (cambio A).
const byId = (id) => defaultApplied.find((g) => g.id === id)?.links.map((l) => l.href);
check("default group ids", defaultApplied.map((g) => g.id), ["hoy", "plan", "deudas", "metas", "patrimonio", "herramientas"]);
check("default hoy order", byId("hoy"), ["/hoy"]);
check("default presupuesto order", byId("plan"), ["/presupuesto", "/mes", "/detalle", "/cheque"]);
check("default deudas order", byId("deudas"), ["/deudas", "/simulador"]);
check("default metas order", byId("metas"), ["/proximos", "/anual", "/etapas"]);
check("default patrimonio order", byId("patrimonio"), ["/cuentas", "/mapa-financiero", "/balance", "/equity", "/prop-firms", "/panorama"]);
check("default herramientas order", byId("herramientas"), ["/categorias", "/ajustes", "/ayuda"]);

if (failures.length) {
  console.error("\nFAIL");
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log("\nAll nav prefs checks passed.");

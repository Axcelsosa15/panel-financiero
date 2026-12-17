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
check("panorama after hoy", defaults.order[1], "/panorama");
const legacy = normalizePrefs({ order: ["/panorama", "/detalle", "/mes"], hidden: [] });
check("saved prefs get hoy first", legacy.order.slice(0, 3), ["/hoy", "/panorama", "/detalle"]);

const junk = normalizePrefs({ order: ["/deudas", "/nope", "/panorama"], hidden: ["/nope", "/deudas"] });
check("drops unknown hrefs", junk.order.includes("/nope"), false);
check("keeps known order lead", junk.order[1], "/deudas");
check("hidden only known", junk.hidden, ["/deudas"]);

const moved = moveNavLink(defaults, "/mes", -1);
check("move mes up swaps with detalle", moved.order.indexOf("/mes") < moved.order.indexOf("/detalle"), true);
check("hoy stays first", moved.order[0], "/hoy");

const noOp = moveNavLink(defaults, "/hoy", -1);
check("cannot move first up", noOp.order[0], "/hoy");

const across = moveNavLink(defaults, "/prop-firms", -1);
check("move prop-firms up swaps with equity", across.order.indexOf("/prop-firms") < across.order.indexOf("/equity"), true);
check("prop-firms still after cuentas", across.order.indexOf("/prop-firms") > across.order.indexOf("/cuentas"), true);
check("default patrimonio lead", defaults.order.indexOf("/cuentas") < defaults.order.indexOf("/deudas"), true);
check("default herramientas lead", defaults.order.indexOf("/ayuda") < defaults.order.indexOf("/simulador"), true);
check("cheque last in flujo", defaults.order.indexOf("/cheque") > defaults.order.indexOf("/anual"), true);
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
const flujo = reordered.find((g) => g.id === "flujo");
check("flujo order after move", flujo.links.map((l) => l.href), ["/hoy", "/panorama", "/mes", "/detalle", "/presupuesto", "/proximos", "/mapa-financiero", "/anual", "/cheque"]);
check("flujo marks preserved", flujo.links.map((l) => l.mark), ["Ho", "Rs", "Me", "Dt", "Pb", "Px", "Mf", "An", "Ch"]);

const defaultApplied = applyNavPrefs(NAV_GROUPS, defaults, { includeHidden: false });
const flujoDefault = defaultApplied.find((g) => g.id === "flujo");
const patrimonioDefault = defaultApplied.find((g) => g.id === "patrimonio");
const herramientasDefault = defaultApplied.find((g) => g.id === "herramientas");
check("default flujo order", flujoDefault.links.map((l) => l.href), ["/hoy", "/panorama", "/detalle", "/mes", "/presupuesto", "/proximos", "/mapa-financiero", "/anual", "/cheque"]);
check("default patrimonio order", patrimonioDefault.links.map((l) => l.href), ["/cuentas", "/deudas", "/balance", "/equity", "/prop-firms", "/etapas"]);
check("default herramientas order", herramientasDefault.links.map((l) => l.href), ["/ayuda", "/simulador", "/categorias", "/ajustes"]);

if (failures.length) {
  console.error("\nFAIL");
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log("\nAll nav prefs checks passed.");

/**
 * Unit checks for side panel presentation mode (rail / wrap class).
 * No React mount — keeps collapse rules regression-safe after decoupling.
 */
import {
  isSideRail,
  railMark,
  sideCollapsedWrapClass,
  sideConexionesDockClass,
  sidePanelClassName,
} from "../src/sidePanelMode.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

check("rail when collapsed desktop", isSideRail({ collapsed: true, mobileDrawer: false, editMode: false }), true);
check("no rail when expanded", isSideRail({ collapsed: false }), false);
check("no rail on mobile drawer", isSideRail({ collapsed: true, mobileDrawer: true }), false);
check("no rail in edit mode", isSideRail({ collapsed: true, editMode: true }), false);
check("edit overrides mobile+collapsed", isSideRail({ collapsed: true, mobileDrawer: true, editMode: true }), false);

check("wrap class when rail prefs", sideCollapsedWrapClass({ sideCollapsed: true, editMode: false }), "side-collapsed");
check("wrap class cleared in edit", sideCollapsedWrapClass({ sideCollapsed: true, editMode: true }), "");
check("wrap class when expanded", sideCollapsedWrapClass({ sideCollapsed: false }), "");

check("panel class open+rail", sidePanelClassName({ open: true, rail: true }), "side-panel is-open is-rail");
check("panel class closed", sidePanelClassName({ open: false, rail: false }), "side-panel");

check("conexiones dock open", sideConexionesDockClass({ open: true }), "side-conexiones-dock is-open");
check("conexiones dock closed", sideConexionesDockClass({ open: false }), "side-conexiones-dock");
check("conexiones dock rail", sideConexionesDockClass({ open: true, rail: true }), "side-conexiones-dock is-open is-rail");

check("rail mark Panorama", railMark("Panorama"), "P");
check("rail mark Capital propio", railMark("Capital propio"), "C");
check("rail mark empty", railMark(""), "·");
check("rail mark keeps accent", railMark("Área"), "Á");
check("rail mark explicit wins", railMark("Panorama", "Rs"), "Rs");
check("rail mark explicit trimmed", railMark("Mensual", " Me "), "Me");

if (failures.length) {
  console.error("\nSide panel mode checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll side panel mode checks passed.");

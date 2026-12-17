/**
 * Unit checks for client UI prefs (density + shell/side collapse) + command palette filter.
 */
import {
  DENSITIES,
  loadUiPrefs,
  normalizeUiPrefs,
  saveUiPrefs,
  toggleDensity,
  toggleShellCollapsed,
  toggleSideCollapsed,
  UI_PREFS_KEY,
} from "../src/uiPrefs.js";
import { buildCommandItems, filterCommandItems } from "../src/commandItems.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

check("default density comfortable", normalizeUiPrefs(null).density, "comfortable");
check("default shell expanded", normalizeUiPrefs(null).shellCollapsed, false);
check("default side expanded", normalizeUiPrefs(null).sideCollapsed, false);
check("default palette slate-teal", normalizeUiPrefs(null).paletteId, "slate-teal");
check("default paletteTokens null", normalizeUiPrefs(null).paletteTokens, null);
check("accepts compact", normalizeUiPrefs({ density: "compact" }).density, "compact");
check("accepts shellCollapsed", normalizeUiPrefs({ shellCollapsed: true }).shellCollapsed, true);
check("accepts sideCollapsed", normalizeUiPrefs({ sideCollapsed: true }).sideCollapsed, true);
check("accepts paletteId", normalizeUiPrefs({ paletteId: "ocean" }).paletteId, "ocean");
check("rejects unknown density", normalizeUiPrefs({ density: "ultra" }).density, "comfortable");
check("rejects unknown palette", normalizeUiPrefs({ paletteId: "neon" }).paletteId, "slate-teal");
check("densities list", DENSITIES, ["comfortable", "compact"]);

const mem = {
  data: {},
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null;
  },
  setItem(key, value) {
    this.data[key] = String(value);
  },
};

const saved = saveUiPrefs({ density: "compact", shellCollapsed: true, sideCollapsed: true }, mem);
check("save returns compact", saved.density, "compact");
check("save returns collapsed", saved.shellCollapsed, true);
check("save returns side collapsed", saved.sideCollapsed, true);
check("storage key written", mem.getItem(UI_PREFS_KEY) != null, true);
check("load roundtrip density", loadUiPrefs(mem).density, "compact");
check("load roundtrip shell", loadUiPrefs(mem).shellCollapsed, true);
check("load roundtrip side", loadUiPrefs(mem).sideCollapsed, true);

const toggled = toggleDensity({ density: "comfortable" });
check("toggle to compact", toggled.density, "compact");
check("toggle back", toggleDensity(toggled).density, "comfortable");
check("toggle keeps shell", toggleDensity({ density: "comfortable", shellCollapsed: true }).shellCollapsed, true);
check("toggle keeps side", toggleDensity({ density: "comfortable", sideCollapsed: true }).sideCollapsed, true);

const shell = toggleShellCollapsed({ density: "comfortable", shellCollapsed: false });
check("toggle shell on", shell.shellCollapsed, true);
check("toggle shell off", toggleShellCollapsed(shell).shellCollapsed, false);
check("toggle shell keeps density", shell.density, "comfortable");
check("toggle shell keeps side", toggleShellCollapsed({ sideCollapsed: true }).sideCollapsed, true);

const side = toggleSideCollapsed({ density: "comfortable", sideCollapsed: false });
check("toggle side on", side.sideCollapsed, true);
check("toggle side off", toggleSideCollapsed(side).sideCollapsed, false);
check("toggle side keeps density", side.density, "comfortable");
check("toggle side keeps shell", toggleSideCollapsed({ shellCollapsed: true }).shellCollapsed, true);

const items = buildCommandItems({
  state: {
    today: "2026-12-16",
    activeMonth: { id: 3, label: "Dic-2026" },
  },
  route: "/mes/3",
  onOpenQuickAdd: () => {},
  onToggleDensity: () => {},
  onToggleShell: () => {},
  onToggleSide: () => {},
  density: "comfortable",
  shellCollapsed: false,
  sideCollapsed: false,
});
check("has resumen", items.some((item) => item.id === "nav:/panorama"), true);
check("has hoy", items.some((item) => item.id === "ledger:hoy"), true);
check("has semana 2", items.some((item) => item.id === "ledger:semana-2"), true);
check("has budget week", items.some((item) => item.id === "budget:semana-2"), true);
check("has quick-add", items.some((item) => item.id === "action:quick-add"), true);
check("has shell toggle", items.some((item) => item.id === "action:shell"), true);
check("has side toggle", items.some((item) => item.id === "action:side"), true);
check("has conexion jump", items.some((item) => item.id.startsWith("jump:")), true);

const filtered = filterCommandItems(items, "deu");
check("filter deudas", filtered.some((item) => item.id === "nav:/deudas"), true);
check("filter drops balance", filtered.some((item) => item.id === "nav:/balance"), false);
check("empty query keeps all", filterCommandItems(items, "").length, items.length);

const collapsedItems = buildCommandItems({
  state: null,
  onToggleShell: () => {},
  onToggleSide: () => {},
  shellCollapsed: true,
  sideCollapsed: true,
});
check(
  "shell label expand",
  collapsedItems.find((item) => item.id === "action:shell")?.label,
  "Expandir panel superior",
);
check(
  "side label expand",
  collapsedItems.find((item) => item.id === "action:side")?.label,
  "Expandir panel lateral",
);

if (failures.length) {
  console.error("\nUI prefs checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll UI prefs checks passed.");

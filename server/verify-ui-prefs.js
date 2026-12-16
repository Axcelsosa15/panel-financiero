/**
 * Unit checks for client UI prefs (density) + command palette filter.
 */
import {
  DENSITIES,
  loadUiPrefs,
  normalizeUiPrefs,
  saveUiPrefs,
  toggleDensity,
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
check("accepts compact", normalizeUiPrefs({ density: "compact" }).density, "compact");
check("rejects unknown density", normalizeUiPrefs({ density: "ultra" }).density, "comfortable");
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

const saved = saveUiPrefs({ density: "compact" }, mem);
check("save returns compact", saved.density, "compact");
check("storage key written", mem.getItem(UI_PREFS_KEY) != null, true);
check("load roundtrip", loadUiPrefs(mem).density, "compact");

const toggled = toggleDensity({ density: "comfortable" });
check("toggle to compact", toggled.density, "compact");
check("toggle back", toggleDensity(toggled).density, "comfortable");

const items = buildCommandItems({
  state: {
    today: "2026-12-16",
    activeMonth: { id: 3, label: "Dic-2026" },
  },
  onOpenQuickAdd: () => {},
  onToggleDensity: () => {},
  density: "comfortable",
});
check("has resumen", items.some((item) => item.id === "nav:/"), true);
check("has hoy", items.some((item) => item.id === "ledger:hoy"), true);
check("has semana 2", items.some((item) => item.id === "ledger:semana-2"), true);
check("has quick-add", items.some((item) => item.id === "action:quick-add"), true);

const filtered = filterCommandItems(items, "deu");
check("filter deudas", filtered.some((item) => item.id === "nav:/deudas"), true);
check("filter drops balance", filtered.some((item) => item.id === "nav:/balance"), false);
check("empty query keeps all", filterCommandItems(items, "").length, items.length);

if (failures.length) {
  console.error("\nUI prefs checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll UI prefs checks passed.");

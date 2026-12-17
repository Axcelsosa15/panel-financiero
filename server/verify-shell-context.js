/**
 * Unit checks for sticky shell context + strip stats (UI only).
 */
import { shellContext, shellGroup, shellStripStats } from "../src/shellContext.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

check("group flujo resumen", shellGroup("/panorama"), "flujo");
check("group flujo mes", shellGroup("/mes/3/semana/1"), "flujo");
check("group patrimonio etapas", shellGroup("/etapas"), "patrimonio");
check("group patrimonio balance", shellGroup("/balance"), "patrimonio");
check("group patrimonio equity", shellGroup("/equity"), "patrimonio");
check("group patrimonio deudas", shellGroup("/deudas"), "patrimonio");
check("group herramientas ayuda", shellGroup("/ayuda"), "herramientas");
check("group herramientas ajustes", shellGroup("/ajustes"), "herramientas");

const state = {
  household: { name: "Casa Axcel" },
  today: "2026-03-15",
  activeMonth: { id: 3, label: "Mar-2026" },
  dashboard: {
    flow: 420,
    due15: 120,
    due15Count: 2,
    totalBalance: 8450,
    freeLabel: "Jun-2029",
  },
};

const ctx = shellContext("/mes", state);
check("context page Mes", ctx.page, "Mes");
check("context month", ctx.month, "Mar-2026");
check("context household", ctx.household, "Casa Axcel");
check("context groupTitle Flujo", ctx.groupTitle, "Flujo");

const flujo = shellStripStats("/panorama", state);
check("flujo strip length", flujo.length, 3);
check("flujo first id", flujo[0].id, "flow");
check("flujo has due", flujo.some((s) => s.id === "due"), true);

const patrimonio = shellStripStats("/deudas", state);
check("patrimonio first id", patrimonio[0].id, "debt");
check("patrimonio free label", patrimonio[1].value, "Jun-2029");

const empty = shellStripStats("/panorama", null);
check("no state empty strip", empty, []);

if (failures.length) {
  console.error("FAIL shell-context\n" + failures.join("\n"));
  process.exit(1);
}
console.log("PASS shell-context");

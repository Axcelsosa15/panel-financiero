/**
 * Unit checks for sticky shell context + strip stats (UI only).
 */
import { shellContext, shellGroup, shellGroupTitle, shellStripStats } from "../src/shellContext.js";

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
check("context groupTitle Presupuesto", ctx.groupTitle, "Presupuesto");

// El nombre del grupo es el mismo flujo que en el diseño nuevo (cambio A, 19 dic).
check("título Pasivos es Deudas", shellGroupTitle("/deudas"), "Deudas");
check("título Panorama es Herramientas", shellGroupTitle("/panorama"), "Herramientas");
check("título Próximos es Metas", shellGroupTitle("/proximos"), "Metas");
check("título Anual es Metas", shellGroupTitle("/anual"), "Metas");
check("título Etapas es Herramientas", shellGroupTitle("/etapas"), "Herramientas");
check("título Mapa financiero es Patrimonio", shellGroupTitle("/mapa-financiero"), "Patrimonio");
check("título Semana es Presupuesto", shellGroupTitle("/mes/3/semana/1"), "Presupuesto");
check("título ruta desconocida", shellGroupTitle("/no-existe"), "Hoy");

const flujo = shellStripStats("/panorama", state);
check("flujo strip length", flujo.length, 3);
check("flujo first id", flujo[0].id, "flow");
check("flujo has due", flujo.some((s) => s.id === "due"), true);

const patrimonio = shellStripStats("/deudas", state);
check("patrimonio first id", patrimonio[0].id, "debt");
check("patrimonio free label", patrimonio[1].value, "Jun-2029");

const empty = shellStripStats("/panorama", null);
check("no state empty strip", empty, []);

// Una baldosa que vale «—» no dice nada y aun así se comía ~130px de pantalla
// en un móvil, justo encima del contenido.
const sinDatos = {
  activeMonth: { id: 12, label: "Dic-2026" },
  dashboard: { flow: 0, due15: 0, due15Count: 0, totalBalance: 0 },
};
const filtradas = shellStripStats("/", sinDatos);
check("sin flujo no hay baldosa de flujo", filtradas.some((s) => s.id === "flow"), false);
check("sin pagos no hay baldosa de pagos", filtradas.some((s) => s.id === "due"), false);
check("deuda en cero sí se muestra ($0 es un dato)", filtradas.some((s) => s.id === "debt"), true);
check("ninguna baldosa vale «—»", filtradas.every((s) => s.value !== "—"), true);

if (failures.length) {
  console.error("FAIL shell-context\n" + failures.join("\n"));
  process.exit(1);
}
console.log("PASS shell-context");

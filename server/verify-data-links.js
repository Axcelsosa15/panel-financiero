/**
 * Unit checks for contextual deep links between pages + hash anchors.
 */
import {
  buildAllDataLinkGroups,
  buildDataLinks,
  routeMonthId,
  routeWeek,
} from "../src/dataLinks.js";
import { parseHashRoute } from "../src/hashRoute.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

check("hash path only", parseHashRoute("/cuentas"), { path: "/cuentas", anchor: "" });
check("hash path+anchor", parseHashRoute("/cuentas#transferencia"), { path: "/cuentas", anchor: "transferencia" });
check("hash equity ahorros", parseHashRoute("/equity#ahorros"), { path: "/equity", anchor: "ahorros" });
check("hash empty", parseHashRoute(""), { path: "/", anchor: "" });

const state = {
  activeMonth: { id: 7, label: "Dic-2026" },
};

check("week from mes", routeWeek("/mes/7/semana/3"), 3);
check("week from presupuesto", routeWeek("/presupuesto/2"), 2);
check("week none", routeWeek("/mes/7"), null);
check("month from route", routeMonthId("/mes/7/semana/1", state), 7);
check("month from state", routeMonthId("/balance", state), 7);

const mes = buildDataLinks("/mes/7", state);
check("mes has presupuesto", mes.some((link) => link.href === "#/presupuesto"), true);
check("mes has proximos", mes.some((link) => link.id === "proximos"), true);
check("mes has cheque", mes.some((link) => link.href === "#/cheque"), true);

const semana = buildDataLinks("/mes/7/semana/2", state);
check(
  "semana → plan week",
  semana.some((link) => link.href === "#/presupuesto/2"),
  true,
);
check(
  "semana → mes completo",
  semana.some((link) => link.href === "#/mes/7"),
  true,
);

const presupuesto = buildDataLinks("/presupuesto/2", state);
check(
  "presupuesto → real week",
  presupuesto.some((link) => link.href === "#/mes/7/semana/2"),
  true,
);
check("presupuesto → cheque", presupuesto.some((link) => link.href === "#/cheque"), true);

const cheque = buildDataLinks("/cheque", state);
check("cheque → cuentas", cheque.some((link) => link.href === "#/cuentas"), true);
check("cheque → presupuesto", cheque.some((link) => link.href === "#/presupuesto"), true);
check("cheque → deudas", cheque.some((link) => link.href === "#/deudas"), true);

const cuentas = buildDataLinks("/cuentas", state);
check("cuentas → equity", cuentas.some((link) => link.href === "#/equity"), true);
check(
  "cuentas → transfer anchor",
  cuentas.some((link) => link.href === "#/cuentas#transferencia"),
  true,
);

const equity = buildDataLinks("/equity", state);
check("equity → cuentas", equity.some((link) => link.href === "#/cuentas"), true);
check("equity → prop", equity.some((link) => link.href === "#/prop-firms"), true);

const prop = buildDataLinks("/prop-firms", state);
check("prop → equity", prop.some((link) => link.href === "#/equity"), true);

const balance = buildDataLinks("/balance", state);
check("balance jumps count", balance.length >= 4, true);
check("balance → deudas", balance.some((link) => link.href === "#/deudas"), true);

const resumen = buildDataLinks("/panorama", state);
check("resumen → mes", resumen.some((link) => link.href === "#/mes/7"), true);
check("resumen → equity", resumen.some((link) => link.href === "#/equity"), true);
check(
  "resumen → equity ahorros",
  resumen.some((link) => link.href === "#/equity#ahorros"),
  true,
);
check("resumen → proximos", resumen.some((link) => link.href === "#/proximos"), true);
check("resumen → cheque", resumen.some((link) => link.href === "#/cheque"), true);

const proximos = buildDataLinks("/proximos", state);
check("proximos → deudas", proximos.some((link) => link.href === "#/deudas"), true);
check("proximos → presupuesto", proximos.some((link) => link.href === "#/presupuesto"), true);
check("proximos → cheque", proximos.some((link) => link.href === "#/cheque"), true);

const ajustes = buildDataLinks("/ajustes", state);
check("ajustes has ayuda", ajustes.some((link) => link.href === "#/ayuda"), true);

const etapas = buildDataLinks("/etapas", state);
check("etapas → cheque", etapas.some((link) => link.href === "#/cheque"), true);
check("resumen → etapas", resumen.some((link) => link.href === "#/etapas"), true);
const catalog = buildAllDataLinkGroups(state);
check("catalog has groups", catalog.length >= 8, true);
check(
  "catalog includes mes",
  catalog.some((group) => group.id === "mes" && group.links.length > 0),
  true,
);
check(
  "catalog includes balance",
  catalog.some((group) => group.id === "balance" && group.links.some((l) => l.href === "#/deudas")),
  true,
);
check(
  "catalog includes cheque",
  catalog.some((group) => group.id === "cheque" && group.links.some((l) => l.href === "#/cuentas")),
  true,
);

if (failures.length) {
  console.error("\nData links checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll data links checks passed.");

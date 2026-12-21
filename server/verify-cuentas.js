import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountActivity, accountTotals, parseAmount, transferIssue, transfersTotal } from "../src/cuentasStats.js";

const state = { ledger: [{ month: { id: 1 }, transactions: [
  { accountId: 1, section: "variable", date: "2026-12-02" },
  { accountId: 1, section: "ingreso", date: "2026-12-10" },
  { accountId: 1, section: "transferencia", transferGroupId: 7, date: "2026-12-05" },
  { accountId: 2, section: "transferencia", transferGroupId: 7, date: "2026-12-05" },
  { accountId: null, section: "variable" },
] }] };
const activity = accountActivity(state);
assert.deepEqual(activity(1), { txns: 2, transfers: 1, lastDate: "2026-12-10" });
assert.deepEqual(activity(2), { txns: 0, transfers: 1, lastDate: "2026-12-05" });
assert.deepEqual(activity(9), { txns: 0, transfers: 0, lastDate: null });

const totals = accountTotals([
  { kind: "banco", balance: 500, openingBalance: 300 },
  { kind: "efectivo", balance: 40, openingBalance: null },
  { kind: "tarjeta", balance: 220, openingBalance: 100 },
]);
assert.deepEqual(totals, { liquid: 540, liquidOpening: 300, cards: 220, cardCount: 1 });

assert.equal(parseAmount("$1,250.50"), 1250.5);
assert.equal(parseAmount("12,5"), 12.5);
assert.equal(parseAmount(""), null);
assert.ok(Number.isNaN(parseAmount("abc")));

assert.match(transferIssue({ accountCount: 1 }), /al menos 2/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "" }), /Elige/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "1", amount: "5" }), /distintas/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "2", amount: "0" }), /mayor que cero/);
assert.equal(transferIssue({ accountCount: 2, fromId: "1", toId: "2", amount: "25" }), "");
assert.equal(transfersTotal([{ amount: 10 }, { amount: "5.5" }, { amount: null }]), 15.5);

const css = readFileSync(new URL("../src/pages/patrimonio.css", import.meta.url), "utf8");
const simpleCss = readFileSync(new URL("../src/simple/patrimonio.css", import.meta.url), "utf8");
assert.match(css, /main\.tower\.cuentas-tower \.tower-eyebrow,[\s\S]*?font-size: \.8rem/, "la migaja de Cuentas debe leerse (0.8rem)");
assert.match(css, /main\.tower\.cuentas-tower \.edit,[\s\S]*?min-height:\s*44px/, "los campos de Cuentas deben poder tocarse (44px)");
assert.match(css, /main\.tower\.cuentas-tower button\.ghost\.cta-swap \{[\s\S]*?min-height:\s*44px/, "invertir origen y destino debe poder tocarse (44px)");
assert.match(css, /main\.tower\.cuentas-tower a\.traffic-chip,[\s\S]*?min-height:\s*44px/, "el aviso de movimientos sin cuenta debe poder tocarse (44px)");
assert.match(css, /main\.tower\.propfirms-tower button\.traffic-chip:hover[\s\S]*?background: transparent/, "el hover de un filtro de Fondeo no debe tapar el texto");
assert.match(css, /button\.traffic-chip\[aria-pressed="true"\][\s\S]*?color: #fff/, "en el modo simple el filtro activo de Fondeo debe distinguirse");
assert.match(css, /main\.tower\.balance-tower \.ops-meta a,[\s\S]*?min-height:\s*44px/, "los enlaces de Balance deben poder tocarse (44px)");
assert.match(css, /main\.tower\.propfirms-tower button\.traffic-chip,[\s\S]*?min-height:\s*44px/, "los filtros de Fondeo deben poder tocarse (44px)");
assert.match(css, /main\.tower\.cuentas-tower \.table-wrap th,[\s\S]*?font-size: \.8rem/, "los encabezados de Cuentas deben leerse (0.8rem)");
assert.match(simpleCss, /\.s-patrimonio-head \.s-stat small \.s-link \{[\s\S]*?min-height:\s*44px/, "los enlaces de las cifras de Patrimonio deben poder tocarse (44px)");

console.log("PASS cuentas");

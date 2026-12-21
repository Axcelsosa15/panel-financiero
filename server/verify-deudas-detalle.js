import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDuplicateDebt, debtProgress, nextDueDebt, deadlineNote, paymentsTotal } from "../src/deudasStats.js";

const rows = [
  { id: 1, name: "Visa", originalBalance: 1000, currentBalance: 400, nextDue: "2026-12-20", minPayment: 35 },
  { id: 2, name: "Auto", originalBalance: 5000, currentBalance: 4000, nextDue: "2026-12-20", minPayment: 220 },
  { id: 3, name: "Tienda", originalBalance: null, currentBalance: 90, nextDue: "2026-12-18", minPayment: null },
  { id: 4, name: "Saldada", originalBalance: 300, currentBalance: 0, nextDue: "2026-12-17" },
  { id: 5, name: "Vieja", currentBalance: 50, nextDue: "2026-12-01" },
];
assert.equal(isDuplicateDebt(rows, "  visa "), true);
assert.equal(isDuplicateDebt(rows, "Nueva"), false);
assert.equal(isDuplicateDebt(rows, "  "), false);

const p = debtProgress(rows);
assert.deepEqual([p.counted, p.original, p.current, p.paid], [3, 6300, 4400, 1900]);
assert.equal(Math.round(p.share * 1000), 302);
assert.equal(debtProgress([]).share, null);

const next = nextDueDebt(rows, "2026-12-17");
assert.deepEqual([next.name, next.date, next.days, next.amount, next.sameDay], ["Tienda", "2026-12-18", 1, null, 1]);
const later = nextDueDebt(rows.filter(r => r.id !== 3), "2026-12-17");
assert.deepEqual([later.name, later.sameDay], ["Auto", 2], "same day: bigger minimum first");
assert.equal(nextDueDebt([{ currentBalance: 0, nextDue: "2026-12-30" }], "2026-12-17"), null);

assert.equal(deadlineNote("2026-12-15", "2026-12-17"), "La fecha límite de la oferta pasó hace 2 días.");
assert.equal(deadlineNote("2026-12-17", "2026-12-17"), "La oferta vence hoy.");
assert.equal(deadlineNote("2026-12-18", "2026-12-17"), "La oferta vence en 1 día.");
assert.equal(deadlineNote("2027-01-30", "2026-12-17"), "");
assert.equal(deadlineNote("", "2026-12-17"), "");
assert.equal(paymentsTotal([{ amount: 10.1 }, { amount: "5" }, { amount: null }]), 15.1);

// Toques y letra de Deudas: torre clásica, hoja de pago y encabezado del modo simple.
const css = readFileSync(new URL("../src/pages/pasivos.css", import.meta.url), "utf8");
const simpleCss = readFileSync(new URL("../src/simple/deudas.css", import.meta.url), "utf8");
assert.match(css, /\.deudas-tower \.tower-head a,[\s\S]*?min-height:\s*44px/, "«Ver vencimientos» debe poder tocarse (44px)");
assert.match(css, /\.deudas-tower \.hint a,[\s\S]*?min-height:\s*44px/, "los enlaces de aviso de Deudas deben poder tocarse (44px)");
assert.match(css, /\.deudas-tower \.deudas-incomplete button,[\s\S]*?min-height:\s*44px/, "Ver incompletos y Agregar deuda deben poder tocarse (44px)");
assert.match(css, /\.deudas-tower button\.danger,[\s\S]*?min-height:\s*44px/, "Quitar acreedor debe poder tocarse (44px)");
assert.match(css, /\.deudas-tower \.credit-toggle\.ghost \{[\s\S]*?min-width:\s*44px/, "el detalle del acreedor debe poder tocarse (44px)");
assert.match(css, /\.deudas-tower \.edit,[\s\S]*?min-height:\s*44px/, "los campos de Deudas deben poder tocarse (44px)");
assert.match(css, /\.deudas-tower \.tw-heading,[\s\S]*?font-size: \.8rem/, "los encabezados de Deudas deben leerse (0.8rem)");
assert.match(css, /\.deudas-tower \.deudas-dinero-dias \{[\s\S]*?font-size:\s*\.8rem/, "los días de atraso deben leerse (0.8rem)");
assert.match(css, /\.deudas-tower \.caution-text,[\s\S]*?color: #854d0e/, "el aviso de atraso debe contrastar sobre el fondo de la tabla");
assert.match(css, /\.pf-plan-deuda :is\(button, \.edit, select, summary\) \{[\s\S]*?min-height:\s*44px/, "Dividir en Deudas debe poder tocarse (44px)");
assert.match(simpleCss, /\.s-deudas-hero \.s-eyebrow,[\s\S]*?font-size:\s*0\.8rem/, "las cifras de Deudas deben leerse (0.8rem)");
assert.match(simpleCss, /\.simple \.s-deudas-page \.s-legacy \.pw-actions button,[\s\S]*?min-height:\s*44px/, "Ir a panel y Personalizar layout en Pasivos deben poder tocarse (44px)");
assert.match(simpleCss, /\.simple \.s-deudas-page \.s-legacy th,[\s\S]*?font-size:\s*0\.8rem/, "los encabezados de Pasivos en el marco simple deben leerse (0.8rem)");
assert.match(simpleCss, /\.simple \.s-deudas-hero \.s-deudas-plan select,[\s\S]*?color:\s*var\(--s-ink\)/, "«Tu estrategia» debe leerse sobre el encabezado oscuro");
assert.match(css, /@container \(max-width: 420px\) \{[\s\S]*?\.deudas-tower \.credit-fields,[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/, "el detalle del acreedor debe caber en una columna en teléfono estrecho");

console.log("PASS deudas detalle");

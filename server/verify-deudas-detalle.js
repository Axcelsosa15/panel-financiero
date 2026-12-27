import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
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

// Pasivos debe mostrar la cuota pendiente real de Próximos, no un mínimo ya pagado.
const upcoming = [
  { source: "deuda", id: 1, name: "Pagada", date: "2026-12-17", remaining: 0, status: "Pagado ✓" },
  { source: "fijo", id: 1, name: "Renta", date: "2026-12-17", remaining: 20, status: "Pendiente" },
  { source: "deuda", id: 2, name: "Parcial", date: "2026-12-18", remaining: .01, status: "Pago parcial" },
  { source: "deuda", id: 3, name: "Sin mínimo", date: "2026-12-18", remaining: null, status: "Pendiente" },
  { source: "deuda", id: 4, name: "Atrasada", date: "2026-12-15", remaining: 100, status: "Pendiente" },
  { source: "deuda", id: 5, name: "Siguiente cuota", date: "2026-12-20", remaining: 60.03, status: "Pendiente" },
];
assert.deepEqual(nextDueDebt(rows, "2026-12-17", upcoming), { id: 2, name: "Parcial", date: "2026-12-18", days: 1, amount: .01, sameDay: 2 });
assert.equal(nextDueDebt(rows, "2026-12-17", []), null, "la ventana vacía no inventa mínimos");
assert.equal(nextDueDebt(rows, "2026-12-17", upcoming.filter(row => row.id === 3)).amount, null);
assert.equal(nextDueDebt(rows, "2026-12-17", upcoming.filter(row => row.id === 5)).amount, 60.03);
assert.equal(nextDueDebt([{ id: 2, paymentAllocationAmbiguous: true }], "2026-12-17", [upcoming[2]]).amount, null);
assert.equal(nextDueDebt(rows, "2026-12-17", [{...upcoming[2],date:"2027-02-30"}]), null);
assert.equal(nextDueDebt([{currentBalance:500,minPayment:50,paidInDueMonth:49.99,nextDue:"2026-12-18"}], "2026-12-17").amount, .01,"compatibilidad: mínimo menos pago confirmado");
assert.equal(nextDueDebt([{currentBalance:500,minPayment:50,paymentStatus:"Pagado ✓",nextDue:"2026-12-18"}], "2026-12-17"), null);

// Real engine: a split plan, one-cent remainder, future movement and a
// fully paid earlier creditor. Covering the first part advances to the next.
const date = new Date(2026, 11, 16);
const model = seedToModel(initialData(date));
const month = model.months.find(row => row.year === 2026 && row.month === 12);
model.debts = [
  {id:1,name:"Cubierta",currentBalance:500,minPayment:35,apr:.1,dueDay:17,sortOrder:1},
  {id:2,name:"Dividida",currentBalance:1000,minPayment:100.05,apr:.2,dueDay:21,sortOrder:2,
    plan:{repeat:false,parts:[{date:"2026-12-18",amount:40.02},{date:"2026-12-21",amount:60.03}]}},
];
model.accounts = [{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
model.budgetLines=[];
const txn = (id,name,date,amount) => ({id,monthId:month.id,week:2,section:"deuda",name,date,amount,accountId:1,sortOrder:id});
model.txns = [txn(1,"Cubierta","2026-12-10",35),txn(2,"Dividida","2026-12-11",40.01),txn(3,"Dividida","2026-12-21",60.03)];
let state = compute(model,date);
assert.deepEqual(nextDueDebt(state.debts.rows,state.today,state.upcoming.rows),{id:2,name:"Dividida",date:"2026-12-18",days:2,amount:.01,sameDay:1});
model.txns.push(txn(4,"Dividida","2026-12-16",.01));
state = compute(model,date);
assert.deepEqual(nextDueDebt(state.debts.rows,state.today,state.upcoming.rows),{id:2,name:"Dividida",date:"2026-12-21",days:5,amount:60.03,sameDay:1});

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

/**
 * Próximos pagos: upcoming rows expose source ids; create/edit/delete
 * via clientStore (gasto fijo) and debt patches affect the calendar.
 * Loads the golden workbook fixture (not Pages empty first-run).
 */
import "./verify-proximos-detalle.js";
import { clientApi, seedToModel } from "../src/clientStore.js";
import golden from "./seed-data.json" with { type: "json" };

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected)
    || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6)
    || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

globalThis.localStorage = {
  store: Object.create(null),
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null;
  },
  setItem(key, value) {
    this.store[key] = String(value);
  },
  removeItem(key) {
    delete this.store[key];
  },
};

await clientApi.importModel(seedToModel(golden), { replace: true });
const today = new Date();

const baseline = await clientApi.state();
check("seed upcoming rows", baseline.upcoming.rows.length > 0, true);
const first = baseline.upcoming.rows[0];
check("upcoming has id", typeof first.id, "number");
check("upcoming has source", ["deuda", "fijo"].includes(first.source), true);
check("upcoming has dueDay", first.dueDay == null || (first.dueDay >= 1 && first.dueDay <= 31), true);

const beforeCount = baseline.upcoming.rows.length;
const marker = `Pago prueba ${Date.now()}`;

await clientApi.createBudget({
  group: "fijo",
  name: marker,
  dueDay: today.getDate(),
  monthlyAmount: 42.5,
});
const afterCreate = await clientApi.state();
const created = afterCreate.upcoming.rows.find((row) => row.name === marker);
check("create aparece en próximos", Boolean(created), true);
check("create source fijo", created?.source, "fijo");
check("create amount", created?.amount, 42.5);
check("create dueDay", created?.dueDay, today.getDate());
check("create bumped count", afterCreate.upcoming.rows.length >= beforeCount + 1, true);

await clientApi.patchBudget(created.id, { monthlyAmount: 99, dueDay: today.getDate() });
const afterPatch = await clientApi.state();
const patched = afterPatch.upcoming.rows.find((row) => row.id === created.id && row.source === "fijo");
check("patch amount", patched?.amount, 99);

const debtRow = afterPatch.upcoming.rows.find((row) => row.source === "deuda");
if (debtRow) {
  const prevAmount = debtRow.amount;
  await clientApi.patchDebt(debtRow.id, { minPayment: 123.45 });
  const afterDebt = await clientApi.state();
  const updatedDebt = afterDebt.upcoming.rows.find((row) => row.id === debtRow.id && row.source === "deuda");
  check("patch deuda amount", updatedDebt?.amount, 123.45);
  await clientApi.patchDebt(debtRow.id, { minPayment: prevAmount });
}

await clientApi.deleteBudget(created.id);
const afterDelete = await clientApi.state();
check(
  "delete quita de próximos",
  afterDelete.upcoming.rows.some((row) => row.name === marker),
  false,
);

if (failures.length) {
  console.error("\nFAILED proximos entry");
  for (const failure of failures) console.error("  " + failure);
  process.exit(1);
}
console.log("\nPróximos pagos entry checks passed");

{
  const { default: assert } = await import("node:assert/strict");
  const { validatePlan, partsFor, applyCredit } = await import("./installments.js");
  const { compute } = await import("./finance.js");
  const { initialData } = await import("./initial.js");
  const { seedToModel } = await import("../src/clientStore.js");
  const { planPaycheck, paycheckDefaults } = await import("../src/paycheck.js");
  const today = new Date(2026,11,17);
  const fixture = seedToModel(initialData(today));
  const parts = [{date:"2026-12-31",amount:50},{date:"2026-12-16",amount:50.01}];
  const plan = validatePlan({repeat:true,parts},100.01);
  assert.throws(()=>validatePlan({parts},99));
  assert.throws(()=>validatePlan({parts:[{date:"2026-02-29",amount:1}]},1));
  assert.throws(()=>validatePlan({parts:[parts[0],{date:"2027-01-01",amount:50.01}]},100.01));
  assert.equal(partsFor(plan,"2027-02")[1].date,"2027-02-28");
  assert.equal(partsFor({...plan,repeat:false},"2027-01"),null);
  assert.deepEqual(applyCredit(plan.parts,60).map(p=>p.remaining),[0,40.01]);
  fixture.settings.windowDays=15;
  fixture.budgetLines=[{id:1,group:"fijo",name:"Renta",monthlyAmount:100.01,dueDay:31,plan}];
  fixture.accounts=[{id:1,kind:"banco",name:"Banco",openingBalance:300}];
  fixture.txns=[{id:1,monthId:fixture.months[0].id,date:"2026-12-16",name:"Renta",section:"fijo",accountId:1,amount:25,week:3}];
  const state=compute(fixture,today);
  assert.equal(state.upcoming.sumAll,75.01);
  assert.equal(state.upcoming.sum7,25.01);
  assert.equal(state.upcoming.rows.length,2);
  const flow=planPaycheck(state,{...paycheckDefaults(state),payday:"2026-12-18",net:"500",essentials:"0",weekly:"0",floor:"0"});
  assert.equal(flow.due,25.01);
  fixture.debts=[{id:2,name:"Renta",currentBalance:500,minPayment:100.01,dueDay:31,plan}];
  fixture.txns[0].section="deuda";
  assert.equal(compute(fixture,today).upcoming.sumAll,75.01);
  console.log("PASS cuotas, fechas, abonos y reserva semanal");
}

{
  const { default: assert } = await import("node:assert/strict");
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/pages/proximos.css", import.meta.url), "utf8");
  assert.match(css, /\.proximos-tower \.proximos-link \{[^}]*min-height:\s*44px/, "los enlaces de Próximos deben poder tocarse (44px)");
  assert.match(css, /\.proximos-tower \.pf-tools button\.ghost,[\s\S]*?min-height:\s*44px/, "los botones de Próximos deben poder tocarse (44px)");
  assert.match(css, /\.proximos-tower details\.pay-box > summary \{[^}]*min-height:\s*44px/, "«Solo esta cuota» debe poder tocarse (44px)");
  assert.match(css, /\.proximos-tower \.pw-jump,[\s\S]*?min-height:\s*44px/, "«Ir a panel» en Próximos debe poder tocarse (44px)");
  assert.match(css, /\.proximos-tower \.tower-eyebrow \{[^}]*font-size:\s*0\.8rem/, "la migaja de Próximos debe leerse (0.8rem)");
  assert.match(css, /\.proximos-tower \.table-wrap th \{[^}]*font-size:\s*0\.8rem/, "los encabezados de Próximos deben leerse (0.8rem)");
  assert.match(css, /\.simple \.s-legacy \.proximos-tower \.table-wrap th,[\s\S]*?font-size:\s*0\.8rem/, "en el modo simple los encabezados de Próximos deben leerse (0.8rem)");
  const page = readFileSync(new URL("../src/pages/Proximos.jsx", import.meta.url), "utf8");
  assert.ok(page.indexOf('id="calendar"') < page.indexOf('id="create"'), "el calendario de Próximos debe ir delante de Programar pagos por defecto");
  assert.doesNotMatch(css, /\.proximos-tower \.pw-panel\[data-panel="(?:metrics|calendar|create)"\] \{ order:/, "el orden personalizado de paneles no debe pisarse con CSS");
  assert.match(css, /\.s-proximos \.s-small,[\s\S]*?min-height:\s*44px/, "Editar y Pagado de Próximos en modo simple deben poder tocarse (44px)");
  assert.match(css, /\.s-proximos \.s-pill,[\s\S]*?font-size:\s*0\.8rem/, "las pastillas de Próximos en modo simple deben leerse (0.8rem)");
  console.log("PASS proximos toques y letra");
}

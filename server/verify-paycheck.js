import assert from "node:assert/strict";
import "./verify-presupuesto.js";
import { compute } from "./finance.js";
import { paycheckCashConfidence } from "../src/paycheckConfidence.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

/** Isolated fixture — does not touch localStorage or seed goldens. */
function fixture() {
  return {
    household: { id: 1, name: "Demo" },
    settings: {
      monthChoice: "AUTO",
      extraPayment: null,
      strategy: "Avalancha",
      windowDays: 1,
      emergencyFund: null,
    },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [
      // 470 − 20 renta with account = 450 banco + 50 efectivo → liquid 500
      { id: 1, kind: "banco", openingBalance: 470, name: "Banco", sortOrder: 1 },
      { id: 2, kind: "efectivo", openingBalance: 50, name: "Efectivo", sortOrder: 2 },
      { id: 3, kind: "tarjeta", openingBalance: 7000, name: "Tarjeta", sortOrder: 3 },
    ],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 320, dueDay: 18, sortOrder: 1 }],
    debts: [{ id: 1, name: "Equipo", currentBalance: 900, minPayment: 80, dueDay: 17, apr: 0, sortOrder: 1 }],
    debtPayments: [],
    manualPayments: [],
    txns: [
      {
        id: 1,
        monthId: 1,
        week: 3,
        name: "Renta",
        section: "fijo",
        amount: 20,
        date: "2026-12-16",
        accountId: 1,
      },
    ],
    categories: [],
    investments: [],
    investmentAccounts: [],
    investmentGoals: [],
    savings: [],
    propFirms: [],
  };
}

const model = fixture();
const state = compute(model, new Date(2026, 11, 16));
const snapshot = JSON.stringify(state);
const defaults = paycheckDefaults(state);
assert.equal(defaults.cash, "500");
assert.equal(defaults.payday, "2026-12-18");
assert.ok(planPaycheck(state, defaults).error);
const input = { ...defaults, net: "500", essentials: "50", weekly: "150", floor: "100" };
const plan = planPaycheck(state, input);
assert.equal(plan.due, 380);
assert.equal(plan.shortfall, 30);
assert.equal(plan.available, 0);
assert.equal(plan.horizons[0].gap, "2026-12-18");
assert.deepEqual(plan.horizons[0].gapDetail, { date: "2026-12-18", stage: "payments", before: 370, balance: 70, shortfall: 30, items: [{ name: "Renta", amount: 300 }] });
// The very first crossing is different from the deepest shortfall; do not
// attribute a weekly reserve or a pre-existing gap to a later payment.
const gapState = compute({...model, budgetLines:[], debts:[], txns:[]}, new Date(2026,11,16));
const gapInput = {...paycheckDefaults(gapState), cash:"100.01", floor:"100", net:"0", essentials:"0", extra:"0", weekly:"0.02"};
const weeklyGap = planPaycheck(gapState,gapInput);
assert.deepEqual(weeklyGap.horizons[0].gapDetail,{date:"2026-12-18",stage:"weekly",before:100.01,balance:99.99,shortfall:0.01,items:[{name:"Reserva semanal",amount:0.02}]});
assert.equal(weeklyGap.horizons[1].gapDetail.shortfall,0.01);
assert.ok(weeklyGap.horizons[1].low < weeklyGap.horizons[0].low);
const initialGap = planPaycheck(gapState,{...gapInput,essentials:"0.02"});
assert.deepEqual(initialGap.horizons[0].gapDetail,{date:"2026-12-16",stage:"initial",before:100.01,balance:99.99,shortfall:0.01,items:[{name:"Gastos por registrar",amount:0.02}]});
assert.equal(planPaycheck(gapState,{...gapInput,cash:"99.99",weekly:"0"}).horizons[0].gapDetail.items.length,0);
assert.equal(planPaycheck(gapState,{...gapInput,weekly:"0.01"}).horizons[0].gapDetail,null,"touching the floor is not a breach");
const twoPayments = planPaycheck(gapState,{...gapInput,weekly:"0",net:"500",extraOutflows:[{date:"2026-12-18",name:"A",amount:"0.01"},{date:"2026-12-18",name:"B",amount:"0.01"}]});
assert.deepEqual(twoPayments.horizons[0].gapDetail,{date:"2026-12-18",stage:"payments",before:100.01,balance:99.99,shortfall:0.01,items:[{name:"A",amount:0.01},{name:"B",amount:0.01}]});
assert.equal(twoPayments.timeline.find(t=>t.date==="2026-12-18").balance,599.99,"deposit restores closing balance, not first breach");
const laterGap = planPaycheck(gapState,{...gapInput,weekly:"0",extraOutflows:[{date:"2026-12-25",name:"Más tarde",amount:"0.02"}]});
assert.equal(laterGap.horizons[0].gapDetail,null);
assert.equal(laterGap.horizons[1].gapDetail.date,"2026-12-25");
assert.equal(plan.horizons[0].low, 70);
assert.equal(plan.horizons[0].balance, 420);
assert.deepEqual(plan.horizons.map((h) => h.days), [7, 30, 90, 365]);
// margin30 va en dólares, como todo lo demás: el saldo más bajo de 30 días menos
// el mínimo protegido. Es negativo si, y solo si, hay un cruce que enseñar.
assert.equal(plan.margin30, -30);
for (const floor of ["0", "0.01", "69.99", "70", "70.01", "100", "2500"]) for (const cash of ["500", "987.65", "9000"]) {
  const p = planPaycheck(state, { ...input, floor, cash });
  const { low, gap } = p.horizons[1];
  assert.equal(p.margin30, Math.round((low - Number(floor)) * 100) / 100, `saldo ${cash}, mínimo ${floor}`);
  assert.equal(p.margin30 < 0, Boolean(gap), `saldo ${cash}, mínimo ${floor}: aviso solo con cruce`);
}
assert.equal(plan.timeline.filter((e) => e.payday).length, 52);
assert.equal(planPaycheck(state, { ...input, cash: "600.25", extra: "20.15" }).available, 50.1);
assert.ok(planPaycheck(state, { ...input, payday: "2026-12-24" }).error);
assert.ok(planPaycheck(state, { ...input, weekly: "-1" }).error);
assert.equal(JSON.stringify(state), snapshot);
const friday = compute(
  { ...model, debts: [], txns: [], budgetLines: [{ ...model.budgetLines[0], dueDay: 31 }] },
  new Date(2027, 0, 29),
);
assert.equal(paycheckDefaults(friday).payday, "2027-02-05");
const bills = planPaycheck(friday, { ...input, payday: "2027-02-05" }).timeline.filter((row) => row.items.length);
assert.deepEqual(bills.slice(0, 3).map((row) => row.date), ["2027-01-31", "2027-02-28", "2027-03-31"]);
assert.equal(planPaycheck({ ...state, debts: { rows: [{ name: "Missing" }] } }, input).warnings.length, 1);

// P2 · same-name fixed bills — payment credited by due-date proximity, not earliest name.
const sameName = compute(
  {
    ...fixture(),
    settings: { ...fixture().settings, windowDays: 30 },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [{ id: 1, kind: "banco", openingBalance: 200, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [
      { id: 1, group: "fijo", name: "Internet", monthlyAmount: 40, dueDay: 5, sortOrder: 1 },
      { id: 2, group: "fijo", name: "Internet", monthlyAmount: 60, dueDay: 25, sortOrder: 2 },
    ],
    txns: [
      {
        id: 1,
        monthId: 1,
        week: 4,
        name: "Internet",
        section: "fijo",
        amount: 60,
        date: "2026-12-25",
        accountId: 1,
      },
    ],
  },
  new Date(2026, 11, 1),
);
const samePlan = planPaycheck(sameName, {
  ...paycheckDefaults(sameName),
  net: "500",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-04",
});
// Payday 12-04 is before the day-5 bill, so "due until payday" stays 0; assert calendar attribution.
assert.equal(samePlan.due, 0);
assert.equal(paycheckDefaults(sameName).cash, "200");
const day5 = samePlan.timeline.find((row) => row.date === "2026-12-05");
assert.equal(day5.items.find((i) => i.name === "Internet").amount, 40);
assert.ok(!samePlan.timeline.some((row) => row.date === "2026-12-25" && row.items.some((i) => i.name === "Internet")));
assert.equal(sameName.upcoming.rows.find((r) => r.dueDay === 5)?.status, "Pendiente");
assert.equal(sameName.upcoming.rows.find((r) => r.dueDay === 25)?.status, "Pagado ✓");

// P2 · two distinct future outflows reserve both cash amounts, without double counting rent.
const futureHit = compute(
  {
    ...fixture(),
    accounts: [{ id: 1, kind: "banco", openingBalance: 1000, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 500, dueDay: 20, sortOrder: 1 }],
    txns: [
      {
        id: 1,
        monthId: 1,
        week: 3,
        name: "Misc",
        section: "variable",
        amount: 500,
        date: "2026-12-20",
        accountId: 1,
      },
    ],
  },
  new Date(2026, 11, 16),
);
assert.equal(paycheckDefaults(futureHit).cash, "1000");
const futurePlan = planPaycheck(futureHit, {
  ...paycheckDefaults(futureHit),
  net: "0",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-18",
});
assert.equal(futurePlan.horizons[0].balance, 0);
assert.ok(futurePlan.warnings.some((w) => w.includes("movimientos futuros")));

// Control: future recorded fijo credits its calendar bill once and leaves cash on its recorded date.
const futureFijo = compute(
  {
    ...fixture(),
    accounts: [{ id: 1, kind: "banco", openingBalance: 1000, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 500, dueDay: 20, sortOrder: 1 }],
    txns: [
      {
        id: 1,
        monthId: 1,
        week: 3,
        name: "Renta",
        section: "fijo",
        amount: 500,
        date: "2026-12-20",
        accountId: 1,
      },
    ],
  },
  new Date(2026, 11, 16),
);
assert.equal(paycheckDefaults(futureFijo).cash, "1000");
const paidPlan = planPaycheck(futureFijo, {
  ...paycheckDefaults(futureFijo),
  net: "0",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-18",
});
assert.equal(paidPlan.due, 0);
assert.equal(paidPlan.timeline.find(row=>row.date==="2026-12-20")?.items[0]?.amount,500);
assert.equal(paidPlan.horizons[0].balance,500);

// P3 · exact duplicate fixed lines warn instead of silent-only merge.
const dups = compute(
  {
    ...fixture(),
    accounts: [{ id: 1, kind: "banco", openingBalance: 0, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [
      { id: 1, group: "fijo", name: "Gym", monthlyAmount: 30, dueDay: 10, sortOrder: 1 },
      { id: 2, group: "fijo", name: "Gym", monthlyAmount: 30, dueDay: 10, sortOrder: 2 },
    ],
    txns: [],
  },
  new Date(2026, 11, 16),
);
const dupPlan = planPaycheck(dups, {
  ...paycheckDefaults(dups),
  cash: "0",
  net: "100",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-18",
});
assert.ok(dupPlan.warnings.some((w) => w.includes("posible duplicado")));
// After the 16th, next Gym due is Jan 10 (merged $60).
assert.equal(dupPlan.timeline.find((row) => row.date === "2027-01-10").items[0].amount, 60);

function blankModel(over = {}) {
  return {
    household: { id: 1, name: "Demo" },
    settings: {
      monthChoice: "AUTO",
      extraPayment: null,
      strategy: "Avalancha",
      windowDays: 30,
      emergencyFund: null,
    },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [{ id: 1, kind: "banco", openingBalance: 1000, name: "Banco", sortOrder: 1 }],
    budgetLines: [],
    debts: [],
    debtPayments: [],
    manualPayments: [],
    txns: [],
    categories: [],
    investments: [],
    investmentAccounts: [],
    investmentGoals: [],
    savings: [],
    propFirms: [],
    ...over,
  };
}

// Alta 1 · future bank income is as-of-today cash; payday net adds once.
{
  const alta1 = compute(
    blankModel({
      txns: [
        {
          id: 1,
          monthId: 1,
          week: 3,
          name: "Cheque",
          section: "ingreso",
          amount: 500,
          date: "2026-12-18",
          accountId: 1,
        },
      ],
    }),
    new Date(2026, 11, 16),
  );
  const d = paycheckDefaults(alta1);
  assert.equal(d.cash, "1000");
  const p = planPaycheck(alta1, { ...d, net: "500", essentials: "0", weekly: "0", floor: "0" });
  assert.equal(p.available, 1000);
  assert.equal(p.horizons[0].balance, 1500);
  assert.equal(p.horizons[1].balance, 3000);
  assert.ok(p.warnings.some((w) => w.includes("ingresos futuros") || w.includes("movimientos futuros")));
}

// Alta 2 · payment without accountId does not zero the due for cash-available.
{
  const alta2 = compute(
    blankModel({
      budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 320, dueDay: 18, sortOrder: 1 }],
      txns: [{ id: 1, monthId: 1, week: 3, name: "Renta", section: "fijo", amount: 320, date: "2026-12-16" }],
    }),
    new Date(2026, 11, 16),
  );
  assert.equal(alta2.accounts.withoutAccount, 1);
  const d = paycheckDefaults(alta2);
  assert.equal(d.cash, "1000");
  const p = planPaycheck(alta2, { ...d, net: "500", essentials: "0", weekly: "0", floor: "0" });
  assert.equal(p.due, 320);
  assert.equal(p.available, 680);
  assert.ok(p.warnings.some((w) => w.includes("sin cuenta") || w.includes("líquida")));
}

// Alta 3 · same-name fijos: one payment covers one line; Cheque matches Próximos.
{
  const alta3 = compute(
    blankModel({
      budgetLines: [
        { id: 1, group: "fijo", name: "Seguro", monthlyAmount: 100, dueDay: 17, sortOrder: 1 },
        { id: 2, group: "fijo", name: "Seguro", monthlyAmount: 40, dueDay: 28, sortOrder: 2 },
      ],
      txns: [
        {
          id: 1,
          monthId: 1,
          week: 2,
          name: "Seguro",
          section: "fijo",
          amount: 40,
          date: "2026-12-10",
          accountId: 1,
        },
      ],
    }),
    new Date(2026, 11, 16),
  );
  const d = paycheckDefaults(alta3);
  assert.equal(d.cash, "960");
  const p = planPaycheck(alta3, { ...d, net: "0", essentials: "0", weekly: "0", floor: "0" });
  assert.equal(p.due, 60);
  assert.equal(p.available, 900);
  const dec17 = p.timeline.find((row) => row.date === "2026-12-17");
  const dec28 = p.timeline.find((row) => row.date === "2026-12-28");
  assert.equal(dec17.items.find((i) => i.name === "Seguro").amount, 60);
  assert.equal(dec28.items.find((i) => i.name === "Seguro").amount, 40);
  const prox = alta3.upcoming.rows.filter((r) => r.name === "Seguro");
  assert.equal(prox.find((r) => r.dueDay === 17)?.status, "Pago parcial");
  assert.equal(prox.find((r) => r.dueDay === 28)?.status, "Pendiente");
}

// Alta 3 · same-name debts: payment allocates once (not to both mins).
{
  const visa = compute(
    blankModel({
      debts: [
        { id: 1, name: "Visa", currentBalance: 500, minPayment: 50, dueDay: 17, apr: 0, sortOrder: 1 },
        { id: 2, name: "Visa", currentBalance: 800, minPayment: 80, dueDay: 18, apr: 0, sortOrder: 2 },
      ],
      txns: [
        {
          id: 1,
          monthId: 1,
          week: 2,
          name: "Visa",
          section: "deuda",
          amount: 50,
          date: "2026-12-10",
          accountId: 1,
        },
      ],
    }),
    new Date(2026, 11, 16),
  );
  const d = paycheckDefaults(visa);
  assert.equal(d.cash, "950");
  const p = planPaycheck(visa, { ...d, net: "0", essentials: "0", weekly: "0", floor: "0" });
  assert.equal(p.due, 80);
  assert.equal(p.available, 870);
  assert.equal(visa.debts.rows.find((r) => r.dueDay === 17)?.paymentStatus, "Pagado ✓");
  assert.equal(visa.debts.rows.find((r) => r.dueDay === 18)?.paymentStatus, "Pendiente");
}

// Alta 4 · next-month payment does not cut today's cash; credits that month's due only.
{
  const alta4 = compute(
    blankModel({
      months: [
        { id: 1, year: 2027, month: 2, kind: "plan", label: "Feb-2027", sortOrder: 1 },
        { id: 2, year: 2027, month: 3, kind: "plan", label: "Mar-2027", sortOrder: 2 },
      ],
      accounts: [{ id: 1, kind: "banco", openingBalance: 2000, name: "Banco", sortOrder: 1 }],
      budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 1000, dueDay: 31, sortOrder: 1 }],
      txns: [
        {
          id: 1,
          monthId: 2,
          week: 1,
          name: "Renta",
          section: "fijo",
          amount: 1000,
          date: "2027-03-01",
          accountId: 1,
        },
      ],
    }),
    new Date(2027, 1, 10),
  );
  const d = paycheckDefaults(alta4);
  assert.equal(d.cash, "2000");
  const p = planPaycheck(alta4, {
    ...d,
    net: "0",
    essentials: "0",
    weekly: "0",
    floor: "0",
    payday: "2027-02-12",
  });
  assert.equal(p.due, 0);
  assert.equal(p.available, 2000);
  assert.equal(p.timeline.find((row) => row.date === "2027-02-28")?.items[0]?.amount, 1000);
  assert.ok(!p.timeline.some((row) => row.date === "2027-03-31" && row.items.some((i) => i.name === "Renta")));
  assert.equal(alta4.upcoming.rows.find((r) => r.name === "Renta")?.status, "Pendiente");
}

// Media · past-due fijo after due day stays reserved / warned into Gastos por registrar.
{
  const media = compute(
    blankModel({
      months: [{ id: 1, year: 2027, month: 3, kind: "plan", label: "Mar-2027", sortOrder: 1 }],
      budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 1000, dueDay: 1, sortOrder: 1 }],
    }),
    new Date(2027, 2, 2),
  );
  const d = paycheckDefaults(media);
  const p = planPaycheck(media, {
    ...d,
    net: "0",
    essentials: "0",
    weekly: "0",
    floor: "0",
    payday: "2027-03-05",
  });
  assert.equal(p.due, 1000);
  assert.equal(p.available, 0);
  assert.ok(p.warnings.some((w) => w.includes("venció el") && w.includes("Gastos por registrar")));
}

// Confirm exact registered cash but withhold certainty for ambiguous
// immutable identity. Future-only uncertainty affects projection, not today.
{
 const m=fixture(),op="000000000000000000000000000000a1";
 m.accounts=[{id:1,kind:"banco",openingBalance:100,name:"Banco QA",sortOrder:1}];m.debts=[];m.budgetLines=[];
 m.txns=[1,2].map(id=>({id,creationId:op,monthId:1,week:2,date:"2026-12-15",section:"variable",name:"Cargo QA",amount:.01,accountId:1,sortOrder:id}));
 const now=new Date(2026,11,16,12),state=compute(m,now);
 assert.equal(paycheckDefaults(state).cash,"99.98");
 assert.equal(paycheckCashConfidence(state).provisional,true);
 assert.match(paycheckCashConfidence(state).reasons.join(" "),/identidad/i);
 const prestate=JSON.stringify(state);paycheckCashConfidence(state);assert.equal(JSON.stringify(state),prestate);
 m.txns[1].creationId="000000000000000000000000000000a2";
 assert.equal(paycheckCashConfidence(compute(m,now)).provisional,false);
 m.txns[1].creationId=op;m.txns.forEach(t=>t.date="2026-12-19");
 const future=compute(m,now),confidence=paycheckCashConfidence(future);
 assert.equal(paycheckDefaults(future).cash,"100");
 assert.equal(confidence.provisional,false);assert.equal(confidence.projectionProvisional,true);
 console.log("PASS paycheck evidence: current cash and future projection separate, exact cents unchanged");
 const noTxns={...future,ledger:[],plans:{rows:[{id:11,creationId:op,paid:true,section:"variable",dueDate:"2026-12-17"},{id:12,creationId:op,paid:false,section:"variable",amount:7.25,dueDate:"2026-12-20"}],pending:[{id:12,creationId:op,paid:false,section:"variable",amount:7.25,dueDate:"2026-12-20"}]}};
 const plans=paycheckCashConfidence(noTxns);assert.equal(plans.provisional,false);assert.equal(plans.projectionProvisional,true);
 assert.match(plans.projectionReasons.join(" "),/Identidades de previstos/);

}
const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
try {
  const Page = (await server.ssrLoadModule("/src/pages/Paycheck.jsx")).default;
  const html = renderToString(createElement(Page, { state }));
  assert.match(html, /Cheque/);
  assert.match(html, /2026-12-18/);
  assert.match(html, /Disponible hasta el cobro/);
} finally {
  await server.close();
}
console.log("ok  paycheck projection, Alta regressions, payment timing, scenarios, month ends and page rendering");

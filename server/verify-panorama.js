/**
 * Panorama hub KPIs + behavioral signals (UI compose only).
 * Does not touch seed goldens $745 / Jul-2029.
 */
import { compute } from "./finance.js";
import seed from "./seed-data.json" with { type: "json" };
import { seedToModel } from "../src/clientStore.js";
import {
  avalancheProgress,
  budgetPace,
  bufferHealth,
  habitSignal,
  panoramaKpis,
  panoramaSignals,
  paydayPressure,
  positiveFlowStreak,
} from "../src/panoramaSignals.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

function fixture() {
  return {
    household: { id: 1, name: "Demo" },
    settings: {
      monthChoice: "AUTO",
      extraPayment: null,
      strategy: "Avalancha",
      windowDays: 30,
      emergencyFund: 900,
    },
    months: [{ id: 1, year: 2026, month: 12, label: "Dic-2026", kind: "plan", sortOrder: 1 }],
    accounts: [
      { id: 1, name: "Banco", kind: "banco", openingBalance: 400, sortOrder: 1 },
    ],
    budgetLines: [
      { id: 1, name: "Comida", group: "variable", monthlyAmount: 200, sortOrder: 1 },
    ],
    debts: [
      {
        id: 1,
        name: "Tarjeta",
        currentBalance: 800,
        originalBalance: 1000,
        apr: 0.24,
        minPayment: 50,
        dueDay: 20,
        sortOrder: 1,
      },
    ],
    debtPayments: [],
    manualPayments: [],
    txns: [
      {
        id: 1,
        name: "Sueldo",
        date: "2026-12-05",
        section: "ingreso",
        amount: 1200,
        monthId: 1,
        week: 1,
        accountId: 1,
        sortOrder: 1,
      },
      {
        id: 2,
        name: "Comida",
        date: "2026-12-08",
        section: "variable",
        amount: 180,
        monthId: 1,
        week: 2,
        accountId: 1,
        sortOrder: 2,
      },
      {
        id: 3,
        name: "Tarjeta",
        date: "2026-12-10",
        section: "deuda",
        amount: 80,
        monthId: 1,
        week: 2,
        accountId: 1,
        sortOrder: 3,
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

const today = new Date(2026, 11, 16);
const state = compute(fixture(), today);

check("streak empty annual with data", positiveFlowStreak(state.annual.rows) >= 0, true);

const plan = budgetPace(state);
check("plan has id", plan.id, "plan");
// Límite 200; gastado 180 en Comida + 80 de deuda sin línea: igual que Hoy, −60.
check("plan left cuenta el gasto sin línea", plan.left, -60);

const payday = paydayPressure(state);
check("payday id", payday.id, "payday");
check("payday has cash", payday.cash != null, true);

const avalanche = avalancheProgress(state);
check("avalanche id", avalanche.id, "avalanche");
check("avalanche progress ~0.2", Math.round((avalanche.progress || 0) * 100), 20);

const buffer = bufferHealth(state);
check("buffer id", buffer.id, "buffer");
check("buffer has months", buffer.months != null, true);

const habit = habitSignal(state);
check("habit id", habit.id, "habit");

const kpis = panoramaKpis(state);
check("kpi count", kpis.length, 4);
check("kpi ids", kpis.map((k) => k.id), ["flow", "plan", "libre", "buffer"]);
check("libre shows freeLabel", typeof kpis.find((k) => k.id === "libre").value === "string", true);

// Pasado del plan: rojo. Con dinero todavía, adelantado al ritmo: sin rojo y con el porqué.
check("kpi plan pasado en rojo", [plan.level, kpis.find((k) => k.id === "plan").level], ["warn", "warn"]);
const conRitmo = (budgetSpent) => panoramaKpis({ ...state, budgetTotal: 2000, budgetSpent }).find((k) => k.id === "plan");
check("kpi plan adelantado no es rojo", conRitmo(1800).level, "caution");
check("kpi plan adelantado dice por qué", /^Queda, pero vas rápido: 90% gastado, \d+% del mes$/.test(conRitmo(1800).meta), true);
check("kpi plan en ritmo no avisa", [conRitmo(200).level, conRitmo(200).meta], ["ok", "Queda en plan"]);

const signals = panoramaSignals(state);
check("signals sparse", signals.length <= 4, true);
check("signals have status", signals.every((s) => s.status && s.href), true);

// Overspend path
const over = fixture();
over.txns.push({
  id: 4,
  name: "Comida",
  date: "2026-12-12",
  section: "variable",
  amount: 80,
  monthId: 1,
  week: 2,
  accountId: 1,
  sortOrder: 4,
});
const overState = compute(over, today);
const overHabit = habitSignal(overState);
check("overspend habit warn", overHabit.level, "warn");

// No emergency fund
const bareFund = fixture();
bareFund.settings.emergencyFund = null;
const bareState = compute(bareFund, today);
check("buffer caution without fund", bufferHealth(bareState).level, "caution");

const golden = compute(seedToModel(seed), today);
check("seed total paid unchanged", golden.debts.totalPaid, 745);
check("seed free unchanged", golden.simulator.freeLabel, "Jul-2029");

if (failures.length) {
  console.error("FAIL panorama\n" + failures.join("\n"));
  process.exit(1);
}
console.log("PASS panorama signals");

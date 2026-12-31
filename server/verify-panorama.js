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
  signalTone,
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
check("missing plan with no spending is neutral",budgetPace({}).level,"neutral");
check("missing plan with spending needs attention",budgetPace({budgetSpent:20}).level,"caution");
check("empty plan has no certified amount",panoramaKpis({}).find(k=>k.id==="plan").value,"—");
const noPlan=panoramaKpis({budgetSpent:20.01}).find(k=>k.id==="plan");
check("amount without a budget identified as recorded spending",[noPlan.value,noPlan.meta],["$20.01","Gastado · sin presupuesto"]);
check("empty habit is neutral",habitSignal({}).level,"neutral");
check("unknown signal tone is not green",signalTone("neutral"),"");
check("empty flow does not imply surplus",panoramaKpis({}).find(k=>k.id==="flow").level,"neutral");
// Límite 200; gastado 180 en Comida + 80 de deuda sin línea: igual que Hoy, −60.
check("plan left cuenta el gasto sin línea", plan.left, -60);

// A positive arithmetic remainder does not certify pace when the active
// budget's evidence is damaged. Hoy and Panorama should not disagree.
const paceModel=fixture();
paceModel.budgetLines=[{id:1,name:"Comida",group:"variable",monthlyAmount:100,sortOrder:1}];
paceModel.txns=[{id:1,name:"Comida",section:"variable",amount:10.01,date:"2026-12-08",monthId:1,week:2,accountId:1,sortOrder:1}];
const knownPace=budgetPace(compute(paceModel,today));
check("known pace verified",knownPace.level,"ok");
// «40% del plan» junto a «Quedan $X» se leía como si X fuera ese porcentaje: es lo usado.
check("known pace says the share is what was used",knownPace.status,"Quedan $90 · 10% usado");
for(const change of [
  m=>m.txns.push({id:2,name:"Comida",section:"variable",amount:"1e2",date:"2026-12-09",monthId:1,week:2,accountId:1,sortOrder:2}),
  m=>m.txns[0].date="2026-12-00",
  m=>m.txns[0].date="2026-11-30",
  m=>m.budgetLines[0].monthlyAmount="100",
  m=>m.budgetLines.push({...m.budgetLines[0],id:"1",monthlyAmount:20}),
]){
 const broken=structuredClone(paceModel);change(broken);
 const s=compute(broken,today), signal=budgetPace(s), card=panoramaKpis(s).find(k=>k.id==="plan");
 check("incomplete budget pace cautious",signal.level,"caution");
 check("incomplete pace not certified",signal.value,"—");
 check("incomplete card no false fast-rate override",card.meta,"Presupuesto por confirmar");
 check("incomplete card caution",card.level,"caution");
}
const misplaced=structuredClone(paceModel);
misplaced.months.push({id:2,year:2026,month:11,label:"Nov-2026",kind:"plan",sortOrder:2});
misplaced.txns.push({id:2,name:"Comida",section:"variable",amount:10.01,date:"2026-12-09",monthId:2,week:2,accountId:1,sortOrder:2});
check("expense of current month in another book is not certified",budgetPace(compute(misplaced,today)).level,"caution");
const doubtfulHabit=compute(paceModel,today);
doubtfulHabit.budget.variable.lines[0].monthlyAmount="1e2";
doubtfulHabit.budget.variable.lines[0].status="⚠ Te pasaste";
check("habit refuses to certify malformed overspend",habitSignal(doubtfulHabit).meta,"Presupuesto por confirmar");



const payday = paydayPressure(state);
check("payday id", payday.id, "payday");
check("payday has cash", payday.cash != null, true);
const cleanPressure = {
  today: "2026-12-24", upcoming: { count7: 0, sum7: 0, rows: [], windowDays: 30 },
  accounts: { rows: [{ id: 1, kind: "banco", balance: 100, openingBalance: 100 }], withoutAccount: 0 },
  debts: { rows: [] }, budget: { fijo: { lines: [] } }, ledger: [],
};
check("complete seven-day signal stays scoped", paydayPressure(cleanPressure).label, "Pagos registrados · 7 días");
check("known zero obligations stay ok", paydayPressure(cleanPressure).level, "ok");
const unknownCash = paydayPressure({...cleanPressure, accounts:{ rows: [], withoutAccount: 1 }});
check("unknown cash without obligations is caution", unknownCash.level, "caution");
check("unknown cash is explained", unknownCash.status.includes("Sin saldo líquido registrado"), true);
check("movement without account is caution", paydayPressure({...cleanPressure, accounts:{...cleanPressure.accounts, withoutAccount:1}}).level, "caution");
check("unknown opening balance is caution", paydayPressure({...cleanPressure, accounts:{rows:[{id:1,kind:"banco",balance:100,openingBalance:null}]}}).level, "caution");
const unknownAmount = {...cleanPressure, upcoming:{count7:1,sum7:0,rows:[{days:1,remaining:null}]}};
check("unknown due amount is caution", paydayPressure(unknownAmount).level, "caution");
check("unknown due amount is not labeled zero", paydayPressure(unknownAmount).value, "—");
check("moved fixed installment with pending contractual date is caution", paydayPressure({...cleanPressure,budget:{fijo:{lines:[{name:"QA",monthlyAmount:60,dueDay:20,spent:0,nextDue:"2027-01-20",plan:{parts:[{date:"2027-01-03",amount:60}]}}]}}}).level, "caution");
check("incomplete obligation amounts/terms are caution", paydayPressure({...cleanPressure, debts:{rows:[{currentBalance:100,minPayment:null}]}}).level, "caution");
check("short window without independent horizon is caution", paydayPressure({...cleanPressure,upcoming:{...cleanPressure.upcoming,windowDays:3}}).level, "caution");
check("independent rows allow complete short filter", paydayPressure({...cleanPressure,upcoming:{...cleanPressure.upcoming,windowDays:3,horizonRows:[]}}).level,"ok");
check("hidden future amount remains unknown", paydayPressure({...cleanPressure,upcoming:{count7:1,sum7:0,windowDays:3,rows:[],horizonRows:[{days:5,remaining:null}]}}).value,"—");
check("actual shortfall remains warn with incomplete data", paydayPressure({...cleanPressure,upcoming:{count7:1,sum7:120,rows:[{days:1,remaining:120}]}},{incomplete:true}).level,"warn");
check("negative cash even with zero obligations is warn", paydayPressure({...cleanPressure,accounts:{rows:[{id:1,kind:"banco",balance:-5,openingBalance:-5}]}}).level,"warn");
check("live plan incompleteness prevents green", paydayPressure(cleanPressure,{incomplete:true}).level,"caution");


const avalanche = avalancheProgress(state);
check("avalanche id", avalanche.id, "avalanche");
check("empty debt inventory cannot imply paid off", avalancheProgress({...state,debts:{rows:[],totalOriginal:0,totalBalance:0}}).value,"—");
check("empty debt inventory is caution", avalancheProgress({...state,debts:{rows:[],totalOriginal:0,totalBalance:0}}).level,"caution");
check("unknown balance cannot imply paid off", avalancheProgress({...state,debts:{rows:[{currentBalance:null}],totalOriginal:0,totalBalance:0}}).progress,null);
check("explicit zero balance is 100%", avalancheProgress({...state,debts:{rows:[{currentBalance:0}],totalOriginal:0,totalBalance:0}}).progress,1);
// Original $1,000, saldo guardado $800 y pago de $80 ya anotado: se debe $720 (bloque 2, total tras el pago).
check("avalanche progress ~0.28", Math.round((avalanche.progress || 0) * 100), 28);

const buffer = bufferHealth(state);
check("buffer id", buffer.id, "buffer");
// El fixture solo tiene diciembre, el mes en curso: sin un mes cerrado no hay
// gasto medio de un mes completo, así que los meses del colchón quedan por
// calcular (PF-AUDIT-030). Antes esta línea exigía una cifra sacada de los
// días que van del mes.
check("buffer months wait for a closed month", buffer.months, null);
check("buffer says when it is computed", buffer.status, "Se calcula al cerrar el primer mes");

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
check("plan adelanto conserva margen conocido positivo",conRitmo(1800).positiveRemaining,true);
check("plan en cero confirmado",conRitmo(2000).value,"$0");
check("plan exacto al centavo",conRitmo(1999.99).value,"$0.01");
check("kpi plan en ritmo no avisa", [conRitmo(200).level, conRitmo(200).meta], ["ok", "Queda en plan"]);

const flujoExacto=fixture();
flujoExacto.txns=[{id:1,name:"Ingreso QA",section:"ingreso",amount:0.01,date:"2026-12-08",monthId:1,week:2,accountId:1,sortOrder:1}];
const verFlujo=()=>panoramaKpis(compute(flujoExacto,today)).find(k=>k.id==="flow");
check("flujo centavo no es desconocido",verFlujo().value,"$0.01");
flujoExacto.txns[0].amount=0;
check("flujo cero anotado",verFlujo().value,"$0");
flujoExacto.txns[0].amount=null;
check("flujo importe desconocido",verFlujo().value,"—");
check("flujo incompleto no implica equilibrio",verFlujo().level,"caution");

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

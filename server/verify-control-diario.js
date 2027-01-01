import { previewCategorySpend } from "../src/simple/gastoCategoryPreview.js";
/**
 * Control diario (src/simple/controlDiario.js): veredicto «¿puedo gastar
 * esto?», sobrante y ajustes. Escenarios: normal, mes apretado, primer
 * día, sin límites y día de renta (fijo grande hoy no salta el %).
 */
import assert from "node:assert/strict";
import { gastoCashProjection, gastoCashRisk } from "../src/simple/gastoLiquidity.js";
import { presupuestoRitmo, estadoRitmoHoy, ritmoDisponible } from "../src/simple/hoyResumen.js";
import {
  cargarPrefsControl, diasVentanaSemana, guardarPrefsControl,
  normalizarPrefsControl, sobranteHoy, veredictoGasto,
} from "../src/simple/controlDiario.js";

const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); }
  catch (error) { checks.push(`FAIL ${name}: ${error.message}`); process.exitCode = 1; }
}

function estado({ today = "2026-12-20", budgetTotal = 3100, txns = [], budget = {}, goals = [] } = {}) {
  const [year, month] = today.split("-").map(Number);
  const suma = (section) => txns.filter((t) => t.section === section).reduce((s, t) => s + t.amount, 0);
  return {
    today, budgetTotal, budget,
    ledger: [{
      month: { kind: "plan", year, month },
      fijo: suma("fijo"), deuda: suma("deuda"), ahorro: suma("ahorro"), variable: suma("variable"),
      transactions: txns.map((t,i)=>Object.hasOwn(t,"id")?t:{...t,id:i+1}),
    }],
    investments: { goals: { rows: goals } },
  };
}

check("defaults visibles y reversibles", () => {
  assert.deepEqual(normalizarPrefsControl(null), { sobrante: "repartir", semana: "proximos7", tono: "suave" });
  assert.deepEqual(normalizarPrefsControl({ sobrante: "x", semana: "lunes-domingo", tono: "directo" }),
    { sobrante: "repartir", semana: "lunes-domingo", tono: "directo" });
  const memoria = new Map();
  const storage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, v) };
  guardarPrefsControl({ sobrante: "meta" }, storage);
  assert.equal(cargarPrefsControl(storage).sobrante, "meta");
});

check("normal: cabe y barras hoy/semana/mes", () => {
  // 20 dic: quedan 12 días. Sin gasto previo, día = 3100/12 ≈ 258.33.
  const v = veredictoGasto(estado(), 50);
  assert.equal(v.nivel, "bien");
  assert.equal(v.quedaHoy, 258.33);
  assert.equal(v.despuesHoy, 208.33);
  assert.deepEqual(v.barras.map((b) => b.id), ["hoy", "semana", "mes"]);
  assert.equal(v.alternativa, null);
});

check("Gasto rápido: riesgo de saldo de esa cuenta sin contar entradas futuras", () => {
  const s=estado({today:"2026-12-20",txns:[
    {id:1,section:"variable",amount:40.02,date:"2026-12-22",accountId:1},
    {id:2,section:"ingreso",amount:100,date:"2026-12-21",accountId:1},
    {id:3,section:"variable",amount:90,date:"2026-12-22",accountId:2},
    {id:4,section:"variable",amount:100,date:"2027-01-03",accountId:1},
  ]});
  s.accounts={rows:[{id:1,name:"Débito QA",kind:"banco",balanceToday:100.01,openingBalance:100.01},
    {id:2,name:"Reserva QA",kind:"banco",balanceToday:200,openingBalance:200},
    {id:3,name:"Crédito QA",kind:"tarjeta",balanceToday:0,openingBalance:0}]};
  // Pending could describe the same future booked debit: never count both in
  // the conservative recorded-only stress, and never credit a planned income.
  s.plans={pending:[{id:9,section:"variable",amount:40.02,dueDate:"2026-12-22",accountId:1},
    {id:10,section:"ingreso",amount:500,dueDate:"2026-12-21",accountId:1}]};
  const before=JSON.stringify(s);
  const p=gastoCashProjection(s,"1");
  assert.equal(gastoCashRisk(p,59.99),null,"zero is not a deficit");
  assert.deepEqual(gastoCashRisk(p,60),{kind:"deficit",account:"Débito QA",date:"2026-12-22",missing:0.01,existing:false});
  assert.deepEqual(gastoCashRisk(p,100.02),{kind:"deficit",account:"Débito QA",date:"2026-12-20",missing:0.01,existing:false});
  assert.equal(gastoCashRisk(gastoCashProjection(s,"2"),60),null,"never use another account's debit or credit");
  assert.equal(gastoCashProjection(s,"3"),null,"card purchase is not a cash debit");
  assert.equal(gastoCashProjection(s,""),null);assert.equal(gastoCashProjection(s,"99"),null);
  assert.equal(JSON.stringify(s),before);
  const unknown=structuredClone(s);unknown.accounts.rows[0].balanceToday=null;
  assert.deepEqual(gastoCashRisk(gastoCashProjection(unknown,"1"),60),{kind:"unknown",account:"Débito QA"});
  const invalid=structuredClone(s);invalid.ledger[0].transactions[0].amount=40.005;
  assert.deepEqual(gastoCashRisk(gastoCashProjection(invalid,"1"),60),{kind:"unknown",account:"Débito QA"});
  assert.equal(gastoCashRisk(gastoCashProjection(s,"2"),60),null);
  assert.equal(gastoCashRisk(p,60.005),null,"no subcent hypothesis");
  const orphan=structuredClone(s);orphan.ledger[0].transactions.push({id:99,section:"transferencia",date:"2026-12-21",accountId:1,transferGroupId:8,transferLeg:"in",amount:200});
  assert.deepEqual(gastoCashRisk(gastoCashProjection(orphan,"1"),60),{kind:"unknown",account:"Débito QA"});
  assert.equal(gastoCashRisk(gastoCashProjection(orphan,"2"),60),null,"unverified transfer does not contaminate a known unrelated account");
  const existing=structuredClone(s);existing.accounts.rows[0].balanceToday=20;
  assert.deepEqual(gastoCashRisk(gastoCashProjection(existing,"1"),1),{kind:"deficit",account:"Débito QA",date:"2026-12-22",missing:21.02,existing:true});
});

check("mes apretado: pasado con alternativa de mañana", () => {
  const txns = [{ section: "variable", amount: 2900, date: "2026-12-10", name: "x" }];
  const v = veredictoGasto(estado({ txns }), 100);
  assert.equal(v.nivel, "pasado");
  assert.ok(v.alternativa && v.alternativa.manana >= 0);
  const directo = veredictoGasto(estado({ txns }), 100, { tono: "directo" });
  assert.match(directo.titulo, /límite diario/i);
  assert.doesNotMatch(directo.titulo,/gástalo|nada más|te pasas/i);
});

check("la estimación es presupuesto, no una orden de gastar",()=>{
  for(const tono of ["suave","directo"]){
    const v=veredictoGasto(estado(),1,{tono});
    assert.match(v.titulo,/presupuesto/i);
    assert.doesNotMatch(v.titulo,/gástalo|sí\.|sí,/i);
  }
});

check("el tope de categoría conserva su alcance y centavos",()=>{
// A proposed expense must use its own category and actual book month; it
// cannot be approved merely because the aggregate daily budget has room.
const capRows=[{categoria:"Comida",seccion:"variable",dia:{queda:56},semana:{queda:80},mes:{queda:56}},
 {categoria:"Comida",seccion:"fijo",dia:{queda:1000}}];
const capContext={today:"2026-12-31",activeMonth:{year:2026,month:12}};
const caps=amount=>previewCategorySpend(capRows,"variable","Comida",amount,capContext);
assert.deepEqual(caps(75).map(r=>[r.periodo,r.restante,r.estado]),[["dia",-19,"supera"],["semana",5,"dentro"],["mes",-19,"supera"]]);
assert.deepEqual(caps(32).map(r=>r.restante),[24,48,24]);
const evidenced=[{categoria:"Comida",seccion:"variable",mes:{tope:240,gastado:184,queda:56}}];
assert.deepEqual(previewCategorySpend(evidenced,"variable","Comida",75,capContext),[{periodo:"mes",estado:"supera",restante:-19,evidence:{limite:240,registrado:184}}]);

assert.equal(caps(56.01)[0].restante,-.01);
assert.deepEqual(previewCategorySpend(capRows,"variable","No existe",75,capContext),[]);
assert.deepEqual(previewCategorySpend(capRows,"fijo","Comida",75,capContext),[],"fixed already-reserved spending is never judged as variable");
assert.deepEqual(previewCategorySpend(capRows,"variable","Comida",75,{...capContext,activeMonth:{year:2027,month:1}}).map(r=>r.periodo),["dia","semana"]);
const partialCaps=structuredClone(capRows);partialCaps[0].mes.spendProvisional=true;
assert.deepEqual(previewCategorySpend(partialCaps,"variable","Comida",75,capContext).at(-1),{periodo:"mes",estado:"por-confirmar",restante:null});
assert.deepEqual(previewCategorySpend(capRows,"variable","Comida",0.005,capContext),[]);


});

check("primer día del mes", () => {
  const v = veredictoGasto(estado({ today: "2026-12-01" }), 100);
  assert.equal(v.quedaHoy, 100); // 3100/31
  assert.equal(v.nivel, "apretado"); // justo el día completo
});

check("Hoy y Gasto rápido comparten el umbral visible y nunca inventan exceso mensual", () => {
  const near80=estado({today:"2026-12-01",budgetTotal:6200});
  const before=veredictoGasto(near80,159);
  const view=estadoRitmoHoy(presupuestoRitmo(ritmoDisponible(near80),31),159);
  assert.equal(view.pct,80);
  assert.equal(before.nivel,view.nivel);
  assert.equal(before.nivel,"apretado");
  assert.equal(veredictoGasto(near80,158.99).nivel,"bien");
  const tiny=estado({today:"2026-12-01",budgetTotal:.01});
  const r=presupuestoRitmo(ritmoDisponible(tiny),31);
  const zero=estadoRitmoHoy(r,0);
  assert.equal(r.exceso,0);assert.equal(zero.etiqueta,"Sin margen hoy");
  assert.equal(zero.nivel,"apretado");assert.equal(zero.pct,null);
  assert.equal(veredictoGasto(tiny,0).nivel,zero.nivel);
  assert.equal(veredictoGasto(tiny,.01).nivel,"pasado");
});

check("sin límites no inventa cifras", () => {
  const v = veredictoGasto(estado({ budgetTotal: 0 }), 50);
  assert.equal(v.sinLimites, true);
  assert.match(v.texto, /límites/);
  assert.equal(sobranteHoy(estado({ budgetTotal: 0 })), null);
});

check("día de renta: fijo grande hoy no salta el % del día", () => {
  const txns = [
    { section: "fijo", amount: 1500, date: "2026-12-20", name: "Renta" },
    { section: "variable", amount: 20, date: "2026-12-20", name: "Café" },
  ];
  const budget = { fijo: { amount: 1500 } };
  const v = veredictoGasto(estado({ txns, budget }), 10);
  // La renta ya estaba apartada: el día no se encoge por pagarla hoy.
  assert.equal(v.nivel, "bien");
  assert.ok(v.barras[0].pct < 80, `pct hoy ${v.barras[0].pct}`);
});

check("semana lunes-domingo acorta la ventana", () => {
  // 20 dic 2026 es domingo: ventana lun-dom = 1 día; próximos 7 = 7.
  assert.equal(diasVentanaSemana("2026-12-20", "lunes-domingo", 12), 1);
  assert.equal(diasVentanaSemana("2026-12-20", "proximos7", 12), 7);
  const v = veredictoGasto(estado(), 10, { semana: "lunes-domingo" });
  assert.match(v.barras[1].etiqueta, /lun/);
});

check("ventana de siete días redondea una sola vez, igual que Hoy", () => {
  const v = veredictoGasto(estado({ today: "2026-12-01", budgetTotal: 100 }), 0);
  const ritmo = presupuestoRitmo({ budget: 100, left: 100 }, 31);
  assert.equal(ritmo.porDia, 3.23);
  assert.equal(ritmo.porSemana, 22.58);
  assert.equal(v.quedaSemana, ritmo.porSemana);
});

check("reparto en mitades de centavo sin error binario", () => {
  assert.equal(presupuestoRitmo({ budget: 100, left: .21 }, 6).porDia, .04);
  for (let amount=1; amount<=99; amount++) for(let dias=1; dias<=31; dias++){
    const ratio = ventana => Math.floor((2 * amount * Math.min(dias, ventana) + dias) / (2*dias));
    const r = presupuestoRitmo({ budget: 100, left: amount/100 }, dias);
    assert.equal(Math.round(r.porDia*100),ratio(1));
    assert.equal(Math.round(r.porSemana*100),ratio(7));
  }
});

check("semana calendario no vuelve a descontar gastos de ayer", () => {
  const txns = [
    { section: "variable", amount: 10, date: "2026-12-21", name: "Comida" },
    { section: "variable", amount: 20, date: "2026-12-22", name: "Comida" },
  ];
  const v = veredictoGasto(estado({ today: "2026-12-22", budgetTotal: 310, txns }), 1,
    { semana: "lunes-domingo" });
  // Quedan seis días de semana, $30/día; ya se gastaron $20 de hoy.
  assert.equal(v.quedaHoy, 10);
  assert.equal(v.quedaSemana, 160);
  assert.equal(v.despuesSemana, 159);
  // La barra conserva los $10 de ayer como parte ya gastada (31/190).
  assert.equal(v.barras[1].pct, 16);
});

check("semana calendario cruza mes sin restar gastos del mes anterior", () => {
  const state = estado({ today: "2026-12-01", budgetTotal: 310,
    txns: [{ section: "variable", amount: 2, date: "2026-12-01", name: "Café" }] });
  state.ledger.push({
    month: { kind: "plan", year: 2026, month: 11 },
    variable: 10, transactions: [{ id: 2, section: "variable", amount: 10, date: "2026-11-30", name: "Comida" }],
  });
  const v = veredictoGasto(state, 1, { semana: "lunes-domingo" });
  assert.equal(v.quedaHoy, 8);
  assert.equal(v.quedaSemana, 58);
  assert.equal(v.despuesSemana, 57);
  assert.equal(v.quedaMes, 308);
  assert.equal(v.barras[1].pct, 19); // $13 de $70 (10 anteriores y 60 disponibles al amanecer).
});


check("semana calendario: un gasto anterior incierto no certifica porcentaje ni cambia el disponible", () => {
  const current = estado({today:"2026-12-01",budgetTotal:310,txns:[{id:1,section:"variable",amount:2,date:"2026-12-01",name:"Café"}]});
  const previous={month:{kind:"plan",year:2026,month:11},variable:10,transactions:[{id:2,section:"variable",amount:10,date:"2026-11-30",name:"Comida"}]};
  current.ledger.push(previous);
  const prefs={semana:"lunes-domingo"};
  const known=veredictoGasto(current,1,prefs);
  assert.equal(known.barras[1].pct,19);
  for(const broken of [
    {id:3,section:"variable",amount:100,date:"2026-11-31",name:"Fecha imposible"},
    {id:3,section:"variable",amount:100,date:null,name:"Sin fecha"},
    {id:3,section:"variable",amount:"1e2",date:"2026-11-30",name:"Importe legado"},
    {id:3,section:"variable",amount:.001,date:"2026-11-30",name:"Subcentavo"},
    {id:"2",section:"variable",amount:10,date:"2026-11-30",name:"Identidad"},
  ]){
    const partial=structuredClone(current);
    partial.ledger[1].transactions.push(broken);
    const v=veredictoGasto(partial,1,prefs);
    assert.deepEqual([v.quedaHoy,v.quedaSemana,v.despuesSemana,v.quedaMes],[8,58,57,308]);
    assert.equal(v.barras[1].pct,null,"el porcentaje semanal no es verificable");
    assert.equal(v.barras[1].provisional,true);
    assert.equal(v.semanaIncompleta,true);
    assert.equal(veredictoGasto(partial,1,{semana:"proximos7"}).semanaIncompleta,false,"la ventana futura no incluye el mes anterior");
  }
  const unrelated=structuredClone(current);
  unrelated.ledger.push({month:{kind:"plan",year:2026,month:10},transactions:[{id:91,section:"variable",amount:100,date:null,name:"Mes ajeno"}]});
  assert.equal(veredictoGasto(unrelated,1,prefs).barras[1].pct,19);
});
check("AUD031 calendario sin mes previo verificable no certifica el porcentaje",()=>{
  const state=estado({today:"2026-12-01",budgetTotal:310,txns:[{id:1,section:"variable",amount:2,date:"2026-12-01",name:"Café"}]});
  const prefs={semana:"lunes-domingo"};
  const unknown=veredictoGasto(state,1,prefs);
  assert.equal(unknown.semanaIncompleta,true,"no existe el mes del lunes anterior; no se puede afirmar cero gasto");
  assert.equal(unknown.barras[1].pct,null);
  assert.deepEqual([unknown.quedaHoy,unknown.quedaSemana,unknown.despuesSemana],[8,58,57]);
  state.ledger.push({month:{kind:"history",year:2026,month:11},transactions:[{id:2,section:"variable",amount:10,date:"2026-11-30",name:"Comida"}]});
  assert.equal(veredictoGasto(state,1,prefs).semanaIncompleta,true,"historial sin plan no prueba cobertura de semana");
  state.ledger[1].month.kind="plan";
  assert.equal(veredictoGasto(state,1,prefs).semanaIncompleta,false);
  assert.equal(veredictoGasto(state,1,prefs).barras[1].pct,19);
  assert.equal(veredictoGasto(state,1,{semana:"proximos7"}).semanaIncompleta,false);
});
check("domingo: quedan exactamente los mismos centavos en día y semana", () => {
  const txns = [
    { section: "variable", amount: 10, date: "2026-12-19", name: "Comida" },
    { section: "variable", amount: 2.01, date: "2026-12-20", name: "Café" },
  ];
  const v = veredictoGasto(estado({ today: "2026-12-20", budgetTotal: 100, txns }), 1.01,
    { semana: "lunes-domingo" });
  assert.equal(v.quedaSemana, v.quedaHoy);
  assert.equal(v.despuesSemana, v.despuesHoy);
});

check("un importe sin confirmar no inventa una reserva ni autoriza gasto", () => {
  const base = estado({today:"2026-12-22",budgetTotal:100.02,txns:[
    {section:"variable",name:"Comida",amount:5.04,date:"2026-12-21"},
  ],budget:{fijo:{amount:0,lines:[{name:"Renta",monthlyAmount:"80.01",week:null}]},
    variable:{amount:100.02,lines:[{name:"Comida",monthlyAmount:100.02,week:null}]}}});
  const data = ritmoDisponible(base);
  assert.equal(data.reservado,0,"el motor no suma ese importe textual a su presupuesto");
  assert.equal(data.left,94.98);
  assert.equal(data.porConfirmar,1);
  const verdict=veredictoGasto(base,.01,{tono:"directo"});
  assert.equal(verdict.nivel,null);
  assert.match(verdict.titulo,/por confirmar/i);
  assert.equal(sobranteHoy(base),null);
  base.budget.fijo.lines[0].monthlyAmount=0;
  assert.equal(ritmoDisponible(base).porConfirmar,0,"cero explícito es conocido");
  assert.equal(veredictoGasto(base,.01).nivel,"bien");
  base.ledger[0].transactions.push({id:2,section:"variable",name:"Gasto por revisar",amount:"7.25",date:"2026-12-22"});
  assert.equal(ritmoDisponible(base).porConfirmar,1);
  assert.equal(veredictoGasto(base,.01).nivel,null);
  base.ledger[0].transactions[1].amount=7.25;
  base.ledger[0].variable=12.29;
  assert.equal(ritmoDisponible(base).porConfirmar,0);
  assert.equal(veredictoGasto(base,.01).nivel,"bien");
  base.ledger[0].transactions.push(
    {section:"variable",name:"",amount:"",date:"2026-12-22"},
    {section:"variable",name:"Transferencia",amount:null,transferGroupId:99,date:"2026-12-22"},
  );
  assert.equal(ritmoDisponible(base).porConfirmar,0,"fila vacía y transferencias no son gastos pendientes");
  base.ledger[0].transactions.push({id:5,section:"variable",name:"Pendiente",amount:null,date:"2026-12-22"});
  assert.equal(ritmoDisponible(base).porConfirmar,1,"un gasto nombrado sin importe no es cero");
});
check("una fecha incierta no autoriza gasto ni libera el ritmo diario", () => {
  for (const [date, label] of [[null,"sin fecha"],["2026-12-00","imposible"],["2026-11-30","mes distinto"]]) {
    const s=estado({today:"2026-12-22",budgetTotal:100.02,txns:[
      {name:"Comida",section:"variable",amount:5.04,date},
    ]});
    const datos=ritmoDisponible(s);
    assert.equal(datos.left,94.98,label+" conserva importe conocido");
    assert.equal(datos.porConfirmar,1,label);
    assert.equal(datos.fechasPorConfirmar,1,label);
    assert.equal(veredictoGasto(s,.01).nivel,null,label);
    assert.match(veredictoGasto(s,.01).texto,/fechas/,label);
    assert.equal(sobranteHoy(s),null,label);
    s.ledger[0].transactions[0].date="2026-12-21";
    assert.equal(ritmoDisponible(s).porConfirmar,0,label+" corregido");
    assert.equal(veredictoGasto(s,.01).nivel,"bien");
  }
  // Una fila vacía u otro mes sin relación no impide un ritmo confirmado.
  const s=estado({today:"2026-12-22",budgetTotal:100.02});
  s.ledger[0].transactions=[{section:"variable",amount:null,date:null}];
  s.ledger.push({month:{kind:"plan",year:2026,month:11},transactions:[
    {name:"Comida",section:"variable",amount:40,date:null},
    {name:"Comida",section:"variable",amount:90,date:"2026-12-22"}
  ]});
  assert.equal(ritmoDisponible(s).gastadoHoy,90);
  assert.equal(ritmoDisponible(s).left,100.02);
  assert.equal(veredictoGasto(s,.01).nivel,null,"el gasto de hoy en el mes incorrecto no suma al amanecer");
  s.ledger[1].transactions.pop();
  assert.equal(ritmoDisponible(s).porConfirmar,0,"un registro de otro mes sin fecha no cambia el mensual actual");
});

check("una identidad ambigua no autoriza gasto ni inventa un ritmo",() => {
  const op="000000000000000000000000000000a1";
  const s=estado({today:"2026-12-22",budgetTotal:100.02,txns:[
   {id:1,creationId:op,name:"Comida QA",section:"variable",amount:5.03,date:"2026-12-21"},
   {id:2,creationId:op,name:"Comida QA",section:"variable",amount:.01,date:"2026-12-22"},
  ]});
  assert.equal(ritmoDisponible(s).left,94.98);
  assert.equal(ritmoDisponible(s).porConfirmar,2);
  assert.equal(veredictoGasto(s,.01).nivel,null);
  assert.match(veredictoGasto(s,.01).texto,/identidades/);
  assert.equal(sobranteHoy(s),null);
  s.ledger[0].transactions[1].creationId="000000000000000000000000000000a2";
  assert.equal(ritmoDisponible(s).porConfirmar,0);
  assert.equal(veredictoGasto(s,.01).nivel,"bien");
});
check("sobrante: repartir y meta", () => {
  const goals = [{ name: "Fondo", targetAmount: 1000, scopeValue: 680 }];
  const repartir = sobranteHoy(estado({ goals }), {});
  assert.equal(repartir.destino, "repartir");
  assert.ok(repartir.sobrante > 0 && repartir.extraPorDia > 0);
  const meta = sobranteHoy(estado({ goals }), { sobrante: "meta" });
  assert.equal(meta.meta.nombre, "Fondo");
  assert.equal(meta.meta.pct, 68);
});

console.log(checks.join("\n"));
console.log(`verify-control-diario: ${checks.filter((c) => c.startsWith("ok")).length}/${checks.length} ok`);

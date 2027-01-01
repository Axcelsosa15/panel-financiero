import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCalendarEvents, buildAccountEdges, calendarRange, filterCalendarEvents, findPotentialOverlaps, groupByDate, monthBounds, periodSummary, projectAccounts, shiftMonth, validDate } from "../src/financialMap.js";
import { buildDataLinks } from "../src/dataLinks.js";
import { activeNavLabel } from "../src/navGroups.js";
import { compute } from "./finance.js";
const today = "2026-12-17", horizon = "2026-12-31";
const make = (id, date, section, amount, accountId, extra={}) => ({id,date,section,amount,accountId,name:"Txn "+id,...extra});
const out = make(3,"2026-12-16","transferencia",40,1,{transferGroupId:5,transferLeg:"out",time:"12:30:00"});
const inn = make(4,"2026-12-16","transferencia",40,2,{transferGroupId:5,transferLeg:"in"});
const state = {today,ledger:[{month:{id:1},transactions:[
  make(1,today,"ingreso",100,1,{time:"08:00:00"}),make(2,today,"variable",20,2),
  out,inn,make(5,"2026-12-21","variable",70,1),
  make(6,"2026-12-20","variable",12,2),
  make(7,null,"variable",10,null),
  make(8,"2026-12-16","transferencia",5,1,{transferGroupId:6,transferLeg:"out"}),
  make(9,"2026-12-11","variable",-5,1)
]}],accounts:{rows:[{id:1,name:"Banco",kind:"banco",balance:985},{id:2,name:"Tarjeta",kind:"tarjeta",balance:192},{id:3,name:"Ahorro",kind:"otro",balance:200}]},
transfers:[{groupId:5,amount:40,date:out.date,fromAccountId:1,toAccountId:2,fromName:"Banco",toName:"Tarjeta",outId:3,inId:4},{groupId:6,amount:5,date:out.date,fromAccountId:1,outId:8,inId:null}],
plans:{pending:[
  {id:1,name:"Nómina",section:"ingreso",amount:100,dueDate:"2026-12-18",dueTime:"09:00:00",accountId:1},
  {id:2,name:"Internet",section:"fijo",amount:30,dueDate:"2026-12-24",accountId:1},
  {id:3,name:"Gasolina",section:"variable",amount:20,dueDate:"2026-12-24",accountId:2},
  {id:4,name:"Sin cuenta",section:"variable",amount:10,dueDate:"2026-12-25"},
  {id:5,name:"Vencido",section:"variable",amount:800,dueDate:"2026-12-01",accountId:1},
  {id:6,name:"Confirmado",section:"ingreso",amount:200,dueDate:today,paidTxnId:1,accountId:1},
  {id:7,name:"Sin fecha",section:"variable",amount:900,accountId:1},
  {id:8,name:"Monto desconocido",section:"variable",amount:null,dueDate:"2026-12-25",accountId:1}
]},upcoming:{windowDays:30,rows:[
  {key:"a",name:"Internet",source:"fijo",remaining:30,date:"2026-12-24",status:"Pendiente"},
  {key:"b",name:"Cuota",source:"deuda",remaining:0,date:"2026-12-22",status:"Pagado ✓"},
  {key:"c",name:"Parcial",source:"deuda",remaining:15,date:"2026-12-23"},
]}};
// Paridad con el calendario gregoriano ISO anterior (incluye un ciclo
// completo de 400 años, años 0000/0099 y el extremo 9999).
let dateCases=0;
for(const year of [...Array.from({length:400},(_,index)=>2000+index),0,1,99,100,9999]){
 for(let mo=0;mo<=13;mo++)for(let day=0;day<=32;day++){
  const iso=`${String(year).padStart(4,"0")}-${String(mo).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
  const reference=new Date(iso+"T00:00:00Z");
  const expected=Number.isFinite(+reference)&&reference.toISOString().slice(0,10)===iso;
  assert.equal(validDate(iso),expected,iso);dateCases++;
 }
}
for(const invalid of [null,undefined,123,"2026-2-01","2026-02-1","2026-02-01T00:00:00Z"," 2026-02-01","2026-02-01 ","10000-01-01"])assert.equal(validDate(invalid),false);
console.log(`PASS ${dateCases} validaciones de fecha civil equivalentes a Date ISO`);
assert.equal(validDate("2026-02-29"),false);
assert.equal(validDate("2028-02-29"),true);
assert.equal(shiftMonth("2026-01-31",1),"2026-02-28");
assert.equal(monthBounds("2028-02-01").to,"2028-02-29");
assert.deepEqual(calendarRange(today,"week").days,["2026-12-14","2026-12-15","2026-12-16","2026-12-17","2026-12-18","2026-12-19","2026-12-20"]);
assert.equal(calendarRange(today).days.length,42);
const events=buildCalendarEvents(state);
assert.equal(events.filter(e=>e.kind==="transfer").length,2);
assert.equal(events.find(e=>e.kind==="transfer").time,"12:30:00");
assert.equal(events.some(e=>e.id==="plan:6"),false);
assert.equal(events.some(e=>e.id==="due:b"),false);
assert.equal(groupByDate(events).get(today).length,2);
assert.equal(filterCalendarEvents(events,{account:"2",kind:"transfer"}).length,1);
assert.equal(filterCalendarEvents(events,{account:"none",kind:"due"}).length,2);
assert.equal(filterCalendarEvents(events,{query:"NÓMINA"}).length,1);
const totals=periodSummary(events,"2026-12-01",horizon);
assert.deepEqual([totals.actualIncome,totals.actualOut,totals.bookedOut,totals.plannedIncome,totals.plannedOut,totals.due,totals.transfer,totals.unknown],[100,15,82,100,860,45,40,2]);
assert.deepEqual(buildAccountEdges(events,null,null,today),[{id:"1>2",from:"1",to:"2",count:1,latest:"2026-12-16",amount:40}]);
assert.equal(buildAccountEdges(events,"2026-12-17",horizon,today).length,0);
// Legacy malformed groups must remain visible but never acquire a verified edge
// merely because the summary exposes one apparently matching pair.
const invalidCases = [
  [out,inn,{...out,id:10}],
  [out,{...inn,id:out.id}],
  [out,{...inn,accountId:1}],
  [out,{...inn,accountId:999}],
  [{...out,date:"2026-02-30"},{...inn,date:"2026-02-30"}],
  [{...out,amount:1.005},{...inn,amount:1.005}],
  [{...out,amount:0},{...inn,amount:0}],
  [out,{...inn,amount:39.99}],
  [out,{...inn,date:"2026-12-15"}],
  [out,{...inn,transferLeg:"out"}],
  [out,{...inn,id:null}],
  [{...out,section:"variable"},inn],
  [out,{...inn,section:"ingreso"}],
  [{...out,section:"fijo"},{...inn,section:"ingreso"}],
];
for (const legs of invalidCases) {
  const bad = {...state, ledger:[{month:{id:1},transactions:legs}],transfers:[state.transfers[0]]};
  const before = JSON.stringify(bad);
  const ev = buildCalendarEvents(bad).find(e=>e.kind==="transfer");
  assert.equal(ev.complete,false,JSON.stringify(legs));
  assert.equal(ev.unassigned,true);
  assert.equal(ev.amount,null,"no afirmar un monto de transferencia sin conciliar");
  assert.equal(ev.legs.length,legs.length,"conservar todas las patas como evidencia");
  assert.deepEqual(buildAccountEdges([ev],null,null,today),[]);
  assert.equal(JSON.stringify(bad),before);
}
const missingSummary = {...state,transfers:[],ledger:[{month:{id:1},transactions:[out,inn]}]};
assert.equal(buildCalendarEvents(missingSummary).find(e=>e.kind==="transfer").complete,true,"libro autoritativo, no resumen derivado");
const orphan = {...state,transfers:[],ledger:[{month:{id:1},transactions:[{...out,transferGroupId:null}]}]};
const orphanEvent = buildCalendarEvents(orphan).find(e=>e.kind==="transfer");
assert.equal(orphanEvent.complete,false,"una pata sin grupo sigue visible");
assert.equal(orphanEvent.amount,null);
assert.equal(orphanEvent.legs.length,1);

assert.equal(findPotentialOverlaps(events).length,1);
const result=projectAccounts(state,horizon);
assert.deepEqual(result.accounts.map(a=>[a.id,a.current,a.projected]),[["1",1055,1055],["2",180,212],["3",200,200]]);
assert.equal(result.currentLiquid,1255);
assert.equal(result.projectedLiquid,1255);
assert.equal(result.unassignedPlans,2);
assert.equal(result.undatedLedger,1);
// An impossible legacy date was treated as future by compute's recorded
// convention but rejected in the Mapa reconstruction. Use the authoritative
// current balance, and don't claim the forecast is confirmed.
const legacyModel = {
  household:{id:1,name:"QA"}, settings:{monthChoice:"AUTO",strategy:"Avalancha"},
  months:[{id:1,year:2026,month:12,kind:"plan",label:"Diciembre",sortOrder:1}],
  accounts:[{id:1,name:"Banco",kind:"banco",openingBalance:100,sortOrder:1}],
  budgetLines:[],debts:[],debtPayments:[],manualPayments:[],categories:[],investments:[],
  investmentAccounts:[],investmentGoals:[],savings:[],plans:[],
  txns:[
    make(1,"2026-12-32","variable",12.34,1,{monthId:1,week:4,sortOrder:1}),
    make(2,"2026-12-29","variable",5,1,{monthId:1,week:4,sortOrder:2})
  ]
};
const badDate = compute(legacyModel,new Date(2026,11,25));
const snapshotBefore = JSON.stringify(badDate);
const projection = projectAccounts(badDate,"2027-01-31");
assert.equal(projection.currentLiquid,badDate.accounts.totalLiquidToday);
assert.equal(projection.currentLiquid,100);
assert.equal(projection.accounts[0].booked,-5,"sólo el gasto con fecha válida");
assert.equal(projection.projectedLiquid,95);
assert.equal(projection.accounts[0].provisional,true);
assert.equal(projection.provisional,true);
assert.equal(projection.invalidDatedLedger,1);
assert.equal(JSON.stringify(badDate),snapshotBefore);
const noAuthority = structuredClone(badDate);
delete noAuthority.accounts.rows[0].balanceToday;
const incomplete = projectAccounts(noAuthority,"2027-01-31");
assert.equal(incomplete.currentLiquid,null,"sin saldo autoritativo ni fecha válida no se puede reconstruir");
assert.equal(incomplete.projectedLiquid,null);
assert.equal(incomplete.provisional,true);
const unknownToday = structuredClone(badDate);
unknownToday.accounts.rows[0].balanceToday = null;
assert.equal(projectAccounts(unknownToday,"2027-01-31").currentLiquid,null,"null explícito no debe volver a saldo previsto");
const validAuthority = {...state,accounts:{rows:[{id:1,name:"Banco",kind:"banco",balance:985,balanceToday:1055}]},ledger:state.ledger};
assert.equal(projectAccounts(validAuthority,horizon).currentLiquid,1055);
const unknownOpening = structuredClone(validAuthority);
unknownOpening.accounts.rows[0].openingBalance = null;
assert.equal(projectAccounts(unknownOpening,horizon).currentLiquid,null,"saldo calculado sobre saldo inicial desconocido no es saldo confirmado");
unknownOpening.accounts.rows[0].openingBalance = 0;
assert.equal(projectAccounts(unknownOpening,horizon).currentLiquid,1055,"cero inicial confirmado es válido");

assert.equal(activeNavLabel("/mapa-financiero"),"Mapa financiero");
assert.ok(buildDataLinks("/cuentas",state).some(l=>l.href==="#/mapa-financiero"));
const fmCss = readFileSync(new URL("../src/pages/financialMap.css", import.meta.url), "utf8");
assert.match(fmCss, /\.fm-control \{[^}]*font-size:\.8rem/, "las etiquetas del mapa deben leerse (0.8rem)");
assert.match(fmCss, /\.fm-page \.fm-period-nav button,[\s\S]*?min-height:\s*44px/, "los botones de período del mapa deben poder tocarse (44px)");
assert.match(fmCss, /\.fm-control \.edit, \.fm-page \.edit \{[^}]*min-height:44px/, "los filtros del mapa deben poder tocarse (44px)");
assert.match(fmCss, /\.simple \.s-legacy \.fm-page button\.fm-day:not\(\.ghost\)[\s\S]*?border-radius: 6px/, "en el modo simple el calendario debe seguir en celdas, no en pastillas");
assert.match(fmCss, /\.fm-page \.fm-segment button:not\(\[class\]\)[\s\S]*?color: var\(--text-secondary\)/, "Semana y Matriz deben leerse sobre el fondo claro");
console.log("PASS financial map: calendar, planned vs actual, transfer deduplication, card math, risk flags, links, no ledger mutations");

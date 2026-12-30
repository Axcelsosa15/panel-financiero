# Scripts de reproducción (a)

Rutas a la copia de `/tmp` cambiadas por rutas relativas a la raíz del repo (`../../../..` desde `docs/audit/sprint1/fuentes/scripts-a/`). Para correr uno, cópialo a esa carpeta con su nombre.

## h.mjs

```js
export const R="../../../../";
const {compute}=await import(R+"server/finance.js");
const {initialData}=await import(R+"server/initial.js");
const {seedToModel}=await import(R+"src/clientStore.js");
export {compute};
export function base(start){const m=seedToModel(initialData(start));m.debts=[];m.budgetLines=[];m.txns=[];return m;}
let id=1;
export function tx(m,monthIdx,section,name,amount,date,extra={}){const month=m.months[monthIdx];const d=Number(date.slice(8));const week=d<=7?1:d<=14?2:d<=21?3:4;const t={id:id++,monthId:month.id,week,section,name,amount,date,sortOrder:id,...extra};m.txns.push(t);return t;}
```

## p1-promedios.mjs

```js
import {base,tx,compute,R} from "./h.mjs";
const {trendTotals}=await import(R+"src/movimientosStats.js");
// Meses: Sep, Oct, Nov cerrados; Dic en curso (hoy 16-dic)
const m=base(new Date(2026,8,1));
for(const i of [0,1,2]){const y=2026,mo=9+i;const mm=String(mo).padStart(2,"0");
  tx(m,i,"ingreso","Sueldo",2000,`${y}-${mm}-05`);tx(m,i,"fijo","Renta",1000,`${y}-${mm}-06`);}
// Diciembre parcial: renta pagada, sueldo aún no
tx(m,3,"fijo","Renta",1000,"2026-12-06");
const s=compute(m,new Date(2026,11,16));
const t=trendTotals(s.annual.rows);
console.log("Detalle (trendTotals): meses",t.months,"promedio flujo",t.average.flow,"ingreso",t.average.ingreso);
console.log("Anual (annual.average): meses",s.annual.average.months,"promedio flujo",s.annual.average.flow,"ingreso",s.annual.average.ingreso);
console.log("Esperado (meses cerrados Sep-Nov): flujo 1000, ingreso 2000");
```

## p10-patrimonio.mjs

```js
import {base,tx,compute,R} from "./h.mjs";
const {historialPatrimonio}=await import(R+"src/patrimonioMensual.js");
const m=base(new Date(2026,9,1)); // Oct
m.accounts=[{id:1,name:"Banco",kind:"banco",openingBalance:1000,sortOrder:1}];
tx(m,0,"variable","Comida",100,"2026-10-05",{accountId:1});
const t=tx(m,1,"variable","Cine",50,"2026-11-10",{accountId:1});
m.settings={...m.settings,patrimonioMensual:{mes:"2026-12",meses:{"2026-10":{deudas:0,inversiones:null,ahorro:null,provisional:false},"2026-11":{deudas:0,inversiones:null,ahorro:null,provisional:false}}}};
const s=compute(m,new Date(2026,11,16));
console.log(historialPatrimonio({...s,settings:m.settings}).map(p=>[p.clave,p.liquido,p.neto,p.provisional]));
// mover el gasto de nov a una fecha inválida/vacía
t.date=null; const s2=compute(m,new Date(2026,11,16));
console.log("con gasto sin fecha:",historialPatrimonio({...s2,settings:m.settings}).map(p=>[p.clave,p.liquido,p.provisional]));
```

## p11-alcanza.mjs

```js
import {base,tx,compute,R} from "./h.mjs";
const {presupuestoPorCuenta}=await import(R+"src/simple/topes.js");
const m=base(new Date(2026,11,1));
m.accounts=[{id:1,name:"Banco",kind:"banco",openingBalance:500,sortOrder:1}];
m.budgetLines=[{id:1,group:"fijo",name:"Renta",week:null,monthlyAmount:1000,sortOrder:1,dueDay:28}];
m.settings={...m.settings,topes:[{categoria:"Renta",seccion:"fijo",dia:null,semana:null,cuentaId:1}]};
// Renta anotada con fecha futura (28-dic), aún no sale del banco
tx(m,0,"fijo","Renta",1000,"2026-12-28",{accountId:1,paid:1});
const s=compute(m,new Date(2026,11,16));
const acc=s.accounts.rows[0];console.log("Banco: balanceToday",acc.balanceToday,"previsto",acc.balance);
console.log(presupuestoPorCuenta(s).map(r=>({nombre:r.nombre,saldo:r.saldo,limite:r.limite,gastado:r.gastado,queda:r.queda,alcanza:r.alcanza,prov:r.saldoProvisional})));
console.log("Esperado: saldo hoy $500 no cubre la renta de $1,000 que aún no sale → alcanza=false");
console.log("settings.topes en state:",JSON.stringify(s.settings?.topes));
const s2={...s,settings:{...s.settings,topes:m.settings.topes}};
console.log(presupuestoPorCuenta(s2).map(r=>({nombre:r.nombre,saldo:r.saldo,limite:r.limite,gastado:r.gastado,queda:r.queda,alcanza:r.alcanza,prov:r.saldoProvisional})));
```

## p12-quincenal.mjs

```js
import {R} from "./h.mjs";
const {financialStages}=await import(R+"src/etapas.js");
const {resumenMetas}=await import(R+"src/simple/metasResumen.js");
const starts=["2026-11-20","2026-11-27","2026-12-04","2026-12-11"];
const txns=[];let id=1;
starts.forEach((s,i)=>{ if(i%2===0) txns.push({id:id++,section:"ingreso",name:"Sueldo",amount:1600,date:s}); txns.push({id:id++,section:"variable",name:"Comida",amount:400,date:s});});
const state={today:"2026-12-18",settings:{emergencyFund:5200},ledger:[{month:{id:1,year:2026,month:12,kind:"plan"},transactions:txns}],debts:{rows:[]},accounts:{rows:[]}};
const st=financialStages(state,null);
console.log("cobro quincenal: semanas con ingreso",st.recorded,"/4 · gasto semanal",st.weeklySpend,"· semanas de fondo",st.reserveWeeks);
for(const s of st.stages) for(const c of s.criteria) if(/Fondo|semanas/.test(c.label)) console.log(" ",s.name,"·",c.label,"→",c.result,"·",c.detail);
const f=resumenMetas(state,"2026-12-18").fondo;console.log("Resumen de metas · fondo: objetivo",f.target,"días",f.days,"progreso",f.progress);
console.log("Esperado: gasto semanal registrado = 400 (4 semanas completas de gasto), fondo 5200 = 13 semanas");
```

## p13-topes-grupo.mjs

```js
import {base,tx,compute,R} from "./h.mjs";
const {topesHoy}=await import(R+"src/simple/topes.js");
const m=base(new Date(2026,11,1));
m.budgetLines=[{id:1,group:"fijo",name:"Luz",week:null,monthlyAmount:100,sortOrder:1}];
m.settings={...m.settings,topes:[{categoria:"Luz",seccion:"fijo",dia:20,semana:50,cuentaId:null}]};
tx(m,0,"variable","Luz",30,"2026-12-16"); // anotado como variable, sin línea variable «Luz»
const s=compute(m,new Date(2026,11,16));
console.log("Presupuesto línea fijo Luz gastado:",s.budget.fijo.lines[0].spent);
const row=topesHoy({...s,settings:m.settings}).find(r=>r.categoria==="Luz");
console.log("Topes Luz · mes",row.mes.gastado,"/",row.mes.tope,"| día",row.dia.gastado,"/",row.dia.tope,"over",row.dia.over,"| semana",row.semana.gastado,"/",row.semana.tope);
```

## p2-recurrente-cadencia.mjs

```js
import {base,R} from "./h.mjs";
const rec=await import(R+"server/recurring.js");
const m=base(new Date(2026,11,1)); // Dic-2026 primer mes
m.recurring=rec.addRecurring([],{kind:"recurring",cadence:"weekly",name:"Gasolina",amount:40,section:"variable",category:"Gasolina",startDate:"2026-12-01"});
m.recurringDrafts=[];
const dec=m.months[0];
console.log("semanal propone:",rec.proposeDrafts(m,dec.id));
// La persona cambia la regla a mensual (updateRecurring permite cambiar cadence)
m.recurring=rec.updateRecurring(m.recurring,m.recurring[0].id,{cadence:"monthly"});
console.log("mensual propone:",rec.proposeDrafts(m,dec.id));
const pend=rec.pendingDraftsForMonth(m,dec.id);
console.log("pendientes en Dic para una regla MENSUAL:",pend.length,pend.map(d=>d.date).join(", "),"total $",pend.reduce((s,d)=>s+d.amount,0));
console.log("ocurrencias reales de la regla en Dic:",rec.occurrencesInMonth(rec.normalizeRecurring(m.recurring[0]),2026,12));
// Cambio de monto: los borradores pendientes conservan el monto viejo
const m2=base(new Date(2026,11,1));
m2.recurring=rec.addRecurring([],{kind:"recurring",cadence:"monthly",name:"Renta",amount:900,section:"fijo",category:"Renta",startDate:"2026-12-28"});m2.recurringDrafts=[];
rec.proposeDrafts(m2,m2.months[0].id);
m2.recurring=rec.updateRecurring(m2.recurring,m2.recurring[0].id,{amount:950});
rec.proposeDrafts(m2,m2.months[0].id);
console.log("regla ahora $",m2.recurring[0].amount,"→ borrador pendiente de Dic: $",rec.pendingDraftsForMonth(m2,m2.months[0].id).map(d=>d.amount));
```

## p3-diario.mjs

```js
import {base,tx,compute,R} from "./h.mjs";
const {ritmoDisponible,presupuestoRitmo,estadoRitmoHoy}=await import(R+"src/simple/hoyResumen.js");
const {diasRestantesMes}=await import(R+"src/simple/controlDiario.js");
const m=base(new Date(2026,11,1));
m.budgetLines=[{id:1,group:"variable",name:"Comida",week:null,monthlyAmount:3100,sortOrder:1}];
tx(m,0,"variable","Comida",1000,"2026-12-10");
const hoy=new Date(2026,11,16);
const before=compute(m,hoy);
tx(m,0,"variable","Comida",100,"2026-12-16"); // gasto de hoy
const s=compute(m,hoy);
console.log("today en state:",s.today);
const d=ritmoDisponible(s);const dias=diasRestantesMes(s.today);
const r=presupuestoRitmo({budget:d.budget,left:d.left},dias,d.gastadoHoy,7);
console.log("Hoy · por día:",r.porDia,"(dias",dias,")");
console.log("Detalle · Presupuesto diario del plan (antes del gasto de hoy):",before.kpis.dailyBudget,"remaining",before.kpis.remaining);
console.log("Detalle · Presupuesto diario del plan (después):",s.kpis.dailyBudget);
console.log("Esperado misma regla que Hoy: (3100-1000)/16 =",(3100-1000)/16);
```

## p4-meta-principal.mjs

```js
import {R} from "./h.mjs";
const {metaPrincipal}=await import(R+"src/ritmoSnapshot.js");
const {resumenMetas}=await import(R+"src/simple/metasResumen.js");
const state={today:"2026-12-16",investments:{rows:[{id:1,investmentAccountId:1,currentValue:900},{id:2,investmentAccountId:2,currentValue:500}],goals:{rows:[
 {id:1,name:"Carro (pausada)",targetAmount:1000,scopeValue:900,progressPct:0.9,remaining:100,investmentAccountId:1,paused:true},
 {id:2,name:"Fondo hijo",targetAmount:1000,scopeValue:500,progressPct:0.5,remaining:500,investmentAccountId:2},
]}}};
console.log("metaPrincipal (widget / sobrante «meta»):",metaPrincipal(state));
const r=resumenMetas(state,"2026-12-16");
console.log("Resumen de metas:",r.metas.rows.map(g=>({name:g.name,paused:g.paused,weekly:g.weeklyRecommended})),"pausadas:",r.metas.pausedCount);
// Valoración por confirmar (valor de inversión no exacto): Resumen la marca provisional
const st2={today:"2026-12-16",investments:{rows:[{id:1,investmentAccountId:1,currentValue:400},{id:2,investmentAccountId:1,currentValue:"100.5x"}],goals:{rows:[
 {id:3,name:"Viaje",targetAmount:1000,scopeValue:400,progressPct:0.4,remaining:600,investmentAccountId:1}]}}};
const r2=resumenMetas(st2,"2026-12-16").metas.rows[0];
console.log("Resumen: scopeIncomplete",r2.scopeIncomplete,"progress",r2.progress,"| metaPrincipal:",metaPrincipal(st2));
const st3={today:"2026-12-16",investments:{rows:[{id:1,investmentAccountId:1,currentValue:996}],goals:{rows:[
 {id:4,name:"Laptop",targetAmount:1000,scopeValue:996,progressPct:0.996,remaining:4,investmentAccountId:1}]}}};
console.log("Laptop 996/1000 → Resumen done:",resumenMetas(st3,"2026-12-16").metas.rows[0].done,"| metaPrincipal:",metaPrincipal(st3));
```

## p5-subs-fuzz.mjs

```js
import {R} from "./h.mjs";
const {subscriptionForecast}=await import(R+"server/subscriptionSchedule.js");
const {shiftDay,shiftMonth}=await import(R+"src/financialMap.js");
let bad=0,n=0;
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const iso=(y,m,d)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
for(let k=0;k<4000;k++){
  const unit=["week","month","year"][rnd(0,2)];const count=rnd(1,unit==="week"?6:unit==="month"?12:3);
  const ay=rnd(2023,2027),am=rnd(1,12),ad=rnd(1,new Date(Date.UTC(ay,am,0)).getUTCDate());
  const anchor=iso(ay,am,ad);
  const from=shiftDay(anchor,rnd(-400,1200)),to=shiftDay(from,rnd(1,800));
  const c={creationId:"a".repeat(32),currency:"USD",anchorDate:anchor,intervalUnit:unit,intervalCount:count,calendarPolicy:"last-day",terms:[{effectiveFrom:anchor,amountMinor:999}],pauses:[]};
  const got=subscriptionForecast(c,{from,to}).occurrences.map(o=>o.date);
  const exp=[];for(let i=0;i<2000;i++){const on=unit==="week"?shiftDay(anchor,i*count*7):shiftMonth(anchor,i*count*(unit==="year"?12:1));if(on>=to)break;if(on>=from)exp.push(on);}
  n++; if(JSON.stringify(got)!==JSON.stringify(exp)){bad++; if(bad<4)console.log({anchor,unit,count,from,to,got,exp});}
}
console.log("casos",n,"diferencias",bad);
```

## p6-recurring-fuzz.mjs

```js
import {R} from "./h.mjs";
const {occurrencesInMonth}=await import(R+"server/recurring.js");
const {shiftDay}=await import(R+"src/financialMap.js");
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const iso=(y,m,d)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
let bad=0;
for(let k=0;k<3000;k++){
  const cad=["weekly","biweekly"][rnd(0,1)],step=cad==="weekly"?7:14;
  const sy=rnd(2024,2027),sm=rnd(1,12),sd=rnd(1,28);const start=iso(sy,sm,sd);
  const y=rnd(2024,2028),m=rnd(1,12);
  const got=occurrencesInMonth({kind:"recurring",cadence:cad,startDate:start,active:true},y,m);
  const exp=[];for(let i=0;i<400;i++){const d=shiftDay(start,i*step);if(d.slice(0,7)===iso(y,m,1).slice(0,7))exp.push(d);}
  if(JSON.stringify(got)!==JSON.stringify(exp)){bad++;if(bad<3)console.log(start,cad,y,m,got,exp);}
}
console.log("TZ",process.env.TZ,"diferencias",bad);
```

## p7-umbral.mjs

```js
import {base,tx,compute,R} from "./h.mjs";
const {categoryBars}=await import(R+"src/simple/simpleModel.js");
const {nivelBarra}=await import(R+"src/simple/topes.js");
const {statusText}=await import(R+"src/format.js");
const m=base(new Date(2026,11,1));
m.budgetLines=[{id:1,group:"variable",name:"Comida",week:null,monthlyAmount:100,sortOrder:1},{id:2,group:"fijo",name:"Luz",week:null,monthlyAmount:100,sortOrder:2}];
tx(m,0,"variable","Comida",85,"2026-12-05");tx(m,0,"fijo","Luz",95,"2026-12-05");
const s=compute(m,new Date(2026,11,16));
for(const g of ["variable","fijo"]){const l=s.budget[g].lines[0];const bar=categoryBars(s,"all").find(b=>b.id===l.id);
 console.log(g,l.name,"gastado",l.spent,"de",l.monthlyAmount,"→ Presupuesto:",JSON.stringify(statusText(l.status)),"| Organizar/Topes:",nivelBarra(bar));}
```

## p8-fondo13.mjs

```js
import {R} from "./h.mjs";
const {financialStages}=await import(R+"src/etapas.js");
const {resumenMetas}=await import(R+"src/simple/metasResumen.js");
let fails=0,tot=0,ej=null;
for(let k=30000;k<100000;k++){tot++;const w=(4*k)/400;const r=Math.round(13*k)/100;if(r/w<13){fails++;if(!ej&&k>=50000)ej=k;}}
console.log(`semanas de gasto $300-$1000: ${fails}/${tot} casos con reserva EXACTA de 13 semanas dan <13`);
// Reproducir con la función real: hoy vie 2026-12-18; 4 semanas vie-jue cerradas: 11-20..12-17
const k=ej; const weekly=k/100; const reserve=Math.round(13*k)/100;
const starts=["2026-11-20","2026-11-27","2026-12-04","2026-12-11"];
const txns=[];let id=1;
for(const s of starts){txns.push({id:id++,section:"ingreso",name:"Sueldo",amount:2000,date:s});txns.push({id:id++,section:"variable",name:"Comida",amount:weekly,date:s});}
const state={today:"2026-12-18",settings:{emergencyFund:reserve},ledger:[{month:{id:1,year:2026,month:12,kind:"plan"},transactions:txns}],debts:{rows:[]},accounts:{rows:[]}};
const st=financialStages(state,null);
const crit=st.stages.find(s=>s.name==="Protección").criteria[0];
console.log("gasto semanal",st.weeklySpend,"reserva",reserve,"= 13 ×",weekly,"→ reserveWeeks",st.reserveWeeks,"criterio:",crit.result,"·",crit.detail);
const f=resumenMetas(state,"2026-12-18").fondo;
console.log("Resumen de metas: objetivo",f.target,"falta",f.missing,"progreso",f.progress);
```

## p9-semanas.mjs

```js
import {R} from "./h.mjs";
const {semanaDe}=await import(R+"src/simple/topes.js");
const {closedWeeks}=await import(R+"src/etapas.js");
const {weekRange,isoDate,weekOf}=await import(R+"server/financePrimitives.js");
const hoy="2026-12-16";
const w=weekOf(new Date(2026,11,16),2026,12),r=weekRange(2026,12,w);
console.log("Presupuesto/Movimientos (unidad base): semana",w,isoDate(r.from),"→",isoDate(r.to));
console.log("Topes de la semana (Hoy):",semanaDe(hoy));
const cw=closedWeeks({today:hoy,ledger:[]});
console.log("Etapas (4 semanas cerradas):",cw.map(x=>x.start+"→"+x.end).join(" | "));
console.log("Semana 4 de feb-2027 (22→fin):",isoDate(weekRange(2027,2,4).from),isoDate(weekRange(2027,2,4).to),"= 7 días; dic: ",isoDate(weekRange(2026,12,4).from),isoDate(weekRange(2026,12,4).to),"= 10 días");
```

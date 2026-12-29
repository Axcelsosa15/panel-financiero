import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
export const day=new Date("2026-12-15T12:00:00-05:00");
export function syntheticCards(){
 const m=seedToModel(initialData(day));
 m.household.name="Hogar sintético QA";
 const id=m.months.find(x=>x.year===2026&&x.month===12&&x.kind==="plan").id;
 m.settings.emergencyFund=200.01;m.settings.paycheck={net:600.03,hourlyNet:0,essentials:45.05,weekly:120.01,floor:30.00};
 m.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:1000.03,sortOrder:1},{id:2,kind:"tarjeta",name:"Tarjeta QA",openingBalance:49.02,sortOrder:2}];
 m.debts=[{id:1,name:"Préstamo ficticio",currentBalance:345.67,originalBalance:400.01,minPayment:45.02,apr:.15,dueDay:16,sortOrder:1}];
 m.budgetLines=[{id:1,name:"Cobro QA",group:"ingreso",monthlyAmount:600.03,sortOrder:1},{id:2,name:"Internet QA",group:"fijo",monthlyAmount:35.12,dueDay:17,sortOrder:2},{id:3,name:"Gasolina QA",group:"variable",monthlyAmount:100.03,sortOrder:3}];
 m.categories=[{id:1,name:"Cobro QA",group:"ingreso",sortOrder:1},{id:2,name:"Internet QA",group:"fijo",sortOrder:2},{id:3,name:"Gasolina QA",group:"variable",sortOrder:3}];
 m.txns=[{id:1,monthId:id,week:3,section:"ingreso",name:"Cobro QA",date:"2026-12-15",amount:600.03,accountId:1,sortOrder:1},{id:2,monthId:id,week:3,section:"variable",name:"Gasolina QA",date:"2026-12-15",amount:10.01,accountId:1,sortOrder:2},{id:3,monthId:id,week:3,section:"fijo",name:"Internet QA",date:"2026-12-16",amount:5.07,accountId:1,sortOrder:3},{id:4,monthId:id,week:3,section:"ahorro",name:"Fondo QA",date:"2026-12-15",amount:12.05,accountId:1,sortOrder:4}];
 m.plans=[{id:1,name:"Compra QA",section:"variable",amount:55.02,saved:20.01,dueDate:"2026-12-20",sortOrder:1}];m.journal=[];
 return {m,id};
}

import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
export const today=new Date(2026,11,24,12);
export function fixture(rows,debts,budget){
 const m=seedToModel(initialData(today));
 m.accounts=Array.from({length:60},(_,i)=>({id:i+1,name:"Cuenta QA "+i,kind:i%5===0?"tarjeta":"banco",openingBalance:5000+i/100,sortOrder:i}));
 m.debts=Array.from({length:debts},(_,i)=>({id:i+1,name:"Deuda QA "+i,currentBalance:500+i,originalBalance:1200+i,apr:.12,minPayment:30+i/100,dueDay:i%28+1,sortOrder:i}));
 m.budgetLines=Array.from({length:budget},(_,i)=>({id:i+1,name:"Gasto QA "+i,group:i%2===0?"fijo":"variable",monthlyAmount:300+i/100,dueDay:i%28+1,week:i%3?null:i%4+1,sortOrder:i}));
 m.txns=Array.from({length:rows},(_,i)=>{const mo=m.months[Math.floor(i/120)%m.months.length],debt=i%4===0;return {id:i+1,monthId:mo.id,week:1+i%4,section:debt?"deuda":i%2===0?"fijo":"variable",name:debt?"Deuda QA "+(i%Math.max(debts,1)):"Gasto QA "+(i%Math.max(budget,1)),date:`${mo.year}-${String(mo.month).padStart(2,"0")}-${String(i%28+1).padStart(2,"0")}`,amount:(i%99999+1)/100,accountId:i%11===0?null:i%60+1,sortOrder:i+1};});
 return m;
}

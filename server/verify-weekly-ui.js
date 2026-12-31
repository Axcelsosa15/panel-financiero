import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {seedToModel,clientApi} from '../src/clientStore.js';
import {initialData} from './initial.js';
import {compute} from './finance.js';
import {validatePlan,revisePart} from './installments.js';
import {writeModel} from '../src/storageSafety.js';
import assert from 'node:assert/strict';
const now=new Date(2026,11,17),m=seedToModel(initialData(now));
m.accounts=[{id:1,kind:'banco',name:'Banco',openingBalance:1000}];
m.txns=[1,2].map(id=>({id,monthId:m.months[0].id,date:'2026-12-17',name:'Test',section:'variable',amount:25,week:3,accountId:null}));
const plan=validatePlan({repeat:true,parts:[{date:"2026-12-20",amount:50}]},50);
m.budgetLines=[{id:1,group:'fijo',name:'Test Fijo',monthlyAmount:50,dueDay:23,plan}];
globalThis.localStorage={getItem(k){return this[k]??null},setItem(k,v){this[k]=v}};
writeModel(m);
await clientApi.changeCycle("fijo",1,plan,revisePart(plan,0,{date:"2026-12-21"},50),"2026-12");
const state=compute(clientApi.exportModel(),now);
state.settings=m.settings;state.household=m.household;state.cycleHistory=clientApi.exportModel().cycleHistory;
assert.equal(state.upcoming.rows[0].date,"2026-12-21");
const server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:"custom"});
try{
for(const [page,match] of Object.entries({Resumen:"Pares similares",Detalle:"Editar #1",Proximos:"Solo esta cuota",Mes:"Vencimientos de",Semana:"Vencimientos de",Paycheck:"Plan semanal",Ajustes:"Vistas guardadas"})){
 const C=(await server.ssrLoadModule('/src/pages/'+page+'.jsx')).default;
 const html=renderToString(createElement(C,{state,route:'/mes/'+m.months[0].id+'/semana/3',anchor:"duplicados",uiPrefs:{},save:()=>{}}));
 assert.ok(html.replace(/<[^>]*>/g,"").includes(match),page);
 if(page==="Paycheck"){
   const numberInputs=html.match(/<input\b[^>]*type="number"[^>]*>/g)||[];
   assert.equal(numberInputs.length,8,"all eight numeric plan fields are rendered");
   for(const field of numberInputs)assert.match(field,/inputMode="decimal"/i,"numeric input requests decimal keyboard");
   for(const field of html.match(/<input\b[^>]*type="date"[^>]*>/g)||[])assert.doesNotMatch(field,/inputMode="decimal"/i,"date picker remains native");
 }
 console.log(page,"OK");
}
const {Purchase,Weekly}=await server.ssrLoadModule("/src/Weekly.jsx");
const {paycheckDefaults,planPaycheck}=await import("../src/paycheck.js");
const input={...paycheckDefaults(state),net:"500",weekly:"100",essentials:"30"};
const props={input,plan:planPaycheck(state,input),today:state.today};
const purchase=renderToString(createElement(Purchase,props));
assert.match(purchase,/Simular una compra/);
assert.match(purchase,/<input\b(?=[^>]*type="number")(?=[^>]*inputMode="decimal")(?=[^>]*step="\.01")[^>]*>/i,"purchase requests decimal keyboard while preserving cents");
assert.match(renderToString(createElement(Weekly,props)),/Test Fijo/);
}finally{await server.close()}

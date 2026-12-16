import assert from "node:assert/strict";
import { simulate, orderDebts } from "./finance.js";
import { compareDebts } from "../src/debtScenarios.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

const today="2026-12-16";
const rows = Array.from({length:24},(_,i)=>({id:i+1,name:"Demo "+i,currentBalance:100+i,apr:i/100,minPayment:10}));
const before = JSON.stringify(rows);
const sim = simulate({debts:rows,strategy:"Avalancha",extra:0,start:new Date(2027,0,1)});
assert.equal(sim.count,24);
assert.equal(sim.omitted,0);
assert.equal(sim.budget,240);
assert.equal(sim.chart[0].strategy,2676);
assert.deepEqual(orderDebts(rows,"Híbrida").slice(0,2).map(d=>d.id),[1,24]);
const plan=compareDebts(rows,today,125);
assert.deepEqual(plan.options.map(o=>o.target),["Demo 23","Demo 0","Demo 0"]);
assert.deepEqual(plan.options[2].allocations,[{name:"Demo 0",amount:100},{name:"Demo 23",amount:25}]);
for(const option of plan.options) {
  assert.equal(option.allocations.reduce((s,r)=>s+r.amount,0),125);
  assert.ok(option.savings>0);
  assert.ok(option.months>0);
}
assert.equal(JSON.stringify(rows),before);
assert.equal(compareDebts(rows,today,2677).limit,2676);
assert.equal(compareDebts(rows,today,2676).options[0].months,0);
assert.equal(compareDebts(rows,today,0).options[1].savings,0);
assert.equal(compareDebts([rows[0]],today,0).options[0].interest,0);
assert.equal(compareDebts([rows[0]],today,50).options[0].months,5);
assert.equal(compareDebts([{...rows[0],apr:null}],today,0).missing.length,1);
assert.equal(compareDebts([{...rows[0],apr:1.5,minPayment:1}],today,0).options[0].interest,null);
const tiny=[{...rows[0],currentBalance:0.49},{...rows[1],currentBalance:0.48,apr:0}];
assert.equal(compareDebts(tiny,today,0.50).options[1].allocations[1].amount,0.02);
assert.equal(orderDebts(tiny,"Bola de nieve")[0].id,2);
const state={today,accounts:{rows:[]},debts:{rows:[]},budget:{fijo:{lines:[]}}};
const input={...paycheckDefaults(state),cash:"100",net:"500",essentials:"50",weekly:"100"};
const regular=planPaycheck(state,input);
const ot=planPaycheck(state,{...input,hours:"4.5",hourlyNet:"20.50"});
assert.equal(ot.overtime,92.25);
assert.equal(ot.nextDeposit,592.25);
assert.equal(ot.timeline[1].deposit,500);
assert.equal(ot.available,regular.available);
for(const [i,h] of ot.horizons.entries()) assert.equal(h.balance-regular.horizons[i].balance,92.25);
assert.ok(planPaycheck(state,{...input,hours:"2"}).error);
const server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:"custom"});
try {
  const View=(await server.ssrLoadModule("/src/DebtComparison.jsx")).default;
  const html=renderToString(createElement(View,{state:{today,debts:{rows}},payment:125,margin:-30}));
  for(const label of ["Avalancha","Bola de nieve","Híbrida","24 deudas","faltarían","Reparto de hoy"]) assert.ok(html.replaceAll("<!-- -->","").includes(label));
} finally {await server.close();}
console.log("ok  24 balances, one-time payment, strategy allocation, overtime and comparison rendering");

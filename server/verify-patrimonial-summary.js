import assert from "node:assert/strict";
import {patrimonialSummary,patrimonialHistory} from "../src/master/patrimonialSummary.js";
import {resumenPatrimonio} from "../src/simple/patrimonioResumen.js";
const base={balance:{liquid:0,investments:0,savings:0,debts:0,netWorth:0},accounts:{rows:[]},debts:{rows:[],incomplete:0},investments:{rows:[]},savings:{rows:[]}};
assert.equal(patrimonialSummary(base).net,null);
const unknown={...base,accounts:{rows:[{id:1,name:"Banco QA",kind:"banco",openingBalance:null,balance:0},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:200,balance:200}],withoutAccount:3},investments:{rows:[{currentValue:null}]},savings:{rows:[{balance:null}]},debts:{rows:[{currentBalance:null}],incomplete:1}};
const provisional=patrimonialSummary(unknown);
assert.equal(provisional.net,null);assert.equal(provisional.assets,null);assert.equal(provisional.debt,null);assert.equal(provisional.liquid,null);assert.equal(provisional.warnings.length,6);
const trueZero={...base,accounts:{rows:[{id:1,name:"Banco QA",kind:"banco",openingBalance:0,balance:0}]}};
assert.equal(patrimonialSummary(trueZero).net,0);assert.equal(patrimonialSummary(trueZero).warnings.length,0);
const mixed={...unknown,accounts:{rows:[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,balance:850},{id:2,name:"Efectivo QA",kind:"otro",openingBalance:null,balance:-50}]},balance:{liquid:800,investments:300,savings:100,debts:1500,netWorth:-300},investments:{rows:[{currentValue:300}]},savings:{rows:[{balance:100}]},debts:{rows:[{currentBalance:1500}],incomplete:0}};
const result=patrimonialSummary(mixed);
assert.equal(result.net,-300);assert.equal(result.assets,1200);assert.equal(result.liquid,800);assert.equal(result.debt,1500);assert.equal(result.warnings.length,1);
const chart={activeMonth:{label:"Diciembre"},dashboard:{ingreso:0,flow:0},annual:{rows:[{label:"Enero",hasData:true,ingreso:950,flow:327.41},{label:"Diciembre",hasData:false,ingreso:0,flow:0}]}};
assert.equal(patrimonialHistory(chart,"3").only.label,"Enero");assert.equal(patrimonialHistory(chart,"3").only.flow,327.41);assert.equal(patrimonialHistory(chart,"3").only.ingreso,950);
assert.equal(patrimonialHistory({},"3").only,null);
console.log("PASS patrimonio: unknown vs zero, missing assets, card reconciliation, negative net, actual recorded month");
const historical={months:{history:[{id:1,year:2025,month:12},{id:2,year:2026,month:1}],plan:[{id:3,year:2026,month:1},{id:4,year:2026,month:2}]},annual:{history:[{monthId:2,label:"Ene 2026",ingreso:100,flow:50,spent:50},{monthId:1,label:"Dic 2025",ingreso:120,flow:60,spent:60}],rows:[{monthId:4,label:"Feb 2026",hasData:true,ingreso:300,flow:120},{monthId:3,label:"Ene 2026",hasData:true,ingreso:150,flow:75}]}};
assert.deepEqual(patrimonialHistory(historical,"3").visible.map(r=>r.flow),[60,75,120],"chronology and no duplicate month");

assert.deepEqual(resumenPatrimonio(base).slice(0,4).map(c=>c.value),[null,null,null,null],"empty full state cannot claim four zero balances");
assert.equal(resumenPatrimonio(trueZero)[0].value,0);
assert.equal(resumenPatrimonio(unknown)[0].warn,true);
assert.equal(resumenPatrimonio(mixed)[0].value,-300);
assert.match(resumenPatrimonio(mixed)[0].note,/Provisional/);
console.log("PASS shared net worth display across full and daily layouts");

// The account trace's identity and classification reasons must also taint
// the aggregate net; numerical equality is not evidence of completeness.
const ambiguous={...base,today:"2026-12-28",balance:{...base.balance,liquid:1375.51,netWorth:1375.51},accounts:{rows:[{id:1,name:"Banco QA",kind:"banco",openingBalance:1375.51,balance:1375.51}]},ledger:[{transactions:[{id:3,accountId:"01",section:"variable",amount:0.01,date:"2026-12-28"}]}]};
const aliasSummary=patrimonialSummary(ambiguous);
assert.equal(aliasSummary.net,1375.51);
assert.equal(aliasSummary.saldoProvisional,true);
assert.ok(aliasSummary.warnings.some(w=>w[1]==="cuentas con evidencia de identidad o clasificación por confirmar"),"incomplete account evidence must reach aggregate warnings");
assert.match(resumenPatrimonio(ambiguous)[0].note,/Provisional/);

const clean={...ambiguous,ledger:[{transactions:[{id:3,accountId:1,section:"variable",amount:0.01,date:"2026-12-28"}]}]};
assert.equal(patrimonialSummary(clean).warnings.length,0);
const malformed={...clean,ledger:[{transactions:[{id:3,accountId:1,section:"unknown",amount:0.01,date:"2026-12-28"}]}]};
assert.equal(patrimonialSummary(malformed).net,1375.51);
assert.match(resumenPatrimonio(malformed)[0].note,/Provisional/);
const futureOnly={...ambiguous,ledger:[{transactions:[{id:3,accountId:"01",section:"variable",amount:0.01,date:"2027-01-01"}]}]};
assert.equal(patrimonialSummary(futureOnly).warnings.length,0,"future-only alias does not change today's verified cash");
console.log("PASS aggregate confidence follows account identity/classification without modifying net cents");
const duplicateNames={...base,today:"2026-12-28",balance:{...base.balance,liquid:1375.51,netWorth:1375.51},accounts:{rows:[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,balance:1000},{id:2,name:"Banco QA",kind:"banco",openingBalance:375.51,balance:375.51}]}};
assert.equal(patrimonialSummary(duplicateNames).net,1375.51);
assert.equal(patrimonialSummary(duplicateNames).warnings.find(w=>w[1]==="cuentas con evidencia de identidad o clasificación por confirmar")?.[0],2);
assert.match(resumenPatrimonio(duplicateNames)[0].note,/Provisional/);

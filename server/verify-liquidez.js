import assert from "node:assert/strict";
import { gastoCashProjection, gastoCashRisk } from "../src/simple/gastoLiquidity.js";
import { daysFrom, relativeDay, cushionNeeded, stepDay, dayChange, riskDays } from "../src/liquidezStats.js";

assert.equal(daysFrom("2026-12-17", "2026-12-20"), 3);
assert.equal(daysFrom("2026-12-31", "2027-01-01"), 1, "crosses the year");
assert.equal(daysFrom("", "2026-12-20"), null);
assert.equal(relativeDay("2026-12-17", "2026-12-17"), "hoy");
assert.equal(relativeDay("2026-12-17", "2026-12-18"), "mañana");
assert.equal(relativeDay("2026-12-17", "2026-12-16"), "ayer");
assert.equal(relativeDay("2026-12-17", "2026-12-27"), "en 10 días");
assert.equal(relativeDay("2026-12-17", "2026-12-10"), "hace 7 días");

const timeline = { minimum: -60.5, minimumDate: "2026-12-19", firstAccountDeficit: { date: "2026-12-17", accounts: [{ id: 1, name: "Checking", minimum: -20 }, { id: 2, name: "Otra", minimum: 0 }] } };
assert.deepEqual(cushionNeeded(timeline), { total: 60.5, date: "2026-12-19", accounts: [{ id: 1, name: "Checking", need: 20 }], accountDate: "2026-12-17" });
assert.deepEqual(cushionNeeded({ minimum: 40, minimumDate: "2026-12-18" }), { total: 0, date: null, accounts: [], accountDate: null });

const rows = [{ date: "a", opening: 100, closing: 80.1, minimum: 50, risks: [] }, { date: "b", opening: 80.1, closing: -5, minimum: -10, risks: [] }, { date: "c", opening: -5, closing: 10, minimum: 5, risks: [{ id: 1 }] }];
assert.equal(stepDay(rows, "a", -1), null);
assert.equal(stepDay(rows, "a", 1), "b");
assert.equal(stepDay(rows, "c", -1), "b");
assert.equal(stepDay(rows, "z", 1), null);
assert.equal(dayChange(rows[0]), -19.9);
assert.equal(dayChange(rows[1]), -85.1);
assert.equal(riskDays(rows), 2);
assert.equal(cushionNeeded({minimum:null}).total,null);
assert.equal(dayChange({opening:null,closing:null}),null);
assert.equal(dayChange({opening:0,closing:-0.01}),-0.01);
// Gasto rápido must never show a known available cash forecast from rounded
// legacy balances or an identity that can be counted twice. Scope uncertainty
// to the chosen account and keep unrelated balances/useful upper bounds.
const cashState={
  today:"2026-12-20",accounts:{rows:[
    {id:1,name:"Débito QA",kind:"banco",openingBalance:100.01,balanceToday:100.01},
    {id:2,name:"Reserva QA",kind:"banco",openingBalance:200,balanceToday:200},
    {id:3,name:"Crédito QA",kind:"tarjeta",openingBalance:0,balanceToday:0}
  ]},ledger:[{month:{id:1,kind:"plan",year:2026,month:12},transactions:[
    {id:1,date:"2026-12-22",accountId:1,section:"variable",amount:40.02},
    {id:2,date:"2026-12-22",accountId:2,section:"variable",amount:10}
  ]}]
};
const uncertainFailures=[];
const expectUnknown=(update,label)=>{
  const s=structuredClone(cashState);update(s);
  const before=JSON.stringify(s);
  const risk=gastoCashRisk(gastoCashProjection(s,"1"),1);
  try { assert.deepEqual(risk,{kind:"unknown",account:"Débito QA"},label); }
  catch(error) { uncertainFailures.push(error.message); }
  assert.equal(JSON.stringify(s),before,"no model writes");
};
{
  const p=gastoCashProjection(cashState,"1");
  assert.equal(gastoCashRisk(p,59.99),null);
  assert.deepEqual(gastoCashRisk(p,60),{kind:"deficit",account:"Débito QA",date:"2026-12-22",missing:0.01,existing:false});
}
for(const amount of ["100.01",100.005,Infinity,null])
  expectUnknown(s=>{s.accounts.rows[0].openingBalance=amount;},"unknown opening: "+amount);
for(const amount of ["100.01",100.005])
  expectUnknown(s=>{s.accounts.rows[0].balanceToday=amount;},"unknown current balance: "+amount);
expectUnknown(s=>s.accounts.rows.push({...s.accounts.rows[0]}),"multiple matches");
expectUnknown(s=>s.accounts.rows.push({...s.accounts.rows[0],id:"01"}),"numeric alias contaminates account identity");
expectUnknown(s=>{s.ledger[0].transactions[0].accountId="01";},"numeric alias account reference is not a verified debit");
expectUnknown(s=>{s.ledger[0].transactions[0].amount=100000001;},"legacy amount exceeds accepted maximum");
expectUnknown(s=>{s.accounts.rows[0].id="1";},"legacy account identity");
expectUnknown(s=>{s.ledger[0].transactions[0].accountId="1";},"typed account mismatch");
expectUnknown(s=>{s.ledger[0].transactions[0].id=2;},"duplicate transaction in another account");
expectUnknown(s=>{s.ledger[0].transactions[0].id=0;},"invalid identity");
expectUnknown(s=>{s.ledger[0].transactions[0].amount=-40.02;},"negative legacy expenditure");
expectUnknown(s=>{s.ledger[0].transactions[0].date="2027-02-30";s.ledger[0].transactions[0].amount=null;},"invalid date beyond lexical horizon");
assert.deepEqual(uncertainFailures,[],"uncertain account evidence");
const unrelated=structuredClone(cashState);
unrelated.accounts.rows[1].openingBalance="200";
unrelated.ledger[0].transactions[1].amount=10.005;
assert.equal(gastoCashRisk(gastoCashProjection(unrelated,"1"),59.99),null,"do not import unrelated uncertainty");
assert.equal(gastoCashProjection(cashState,"3"),null,"credit card is not cash");
assert.equal(gastoCashProjection(cashState,"99"),null,"missing selection is not a claim");
console.log("PASS liquidez");

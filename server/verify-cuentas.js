import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountActivity, accountTotals, parseAmount, accountAmount, transferIssue, transferMonthForDate, transfersTotal } from "../src/cuentasStats.js";

const state = { ledger: [{ month: { id: 1 }, transactions: [
  { accountId: 1, section: "variable", date: "2026-12-02" },
  { accountId: 1, section: "ingreso", date: "2026-12-10" },
  { accountId: 1, section: "transferencia", transferGroupId: 7, date: "2026-12-05" },
  { accountId: 2, section: "transferencia", transferGroupId: 7, date: "2026-12-05" },
  { accountId: null, section: "variable" },
] }] };
const activity = accountActivity(state);
assert.deepEqual(activity(1), { txns: 2, transfers: 1, lastDate: "2026-12-10" });
assert.deepEqual(activity(2), { txns: 0, transfers: 1, lastDate: "2026-12-05" });
assert.deepEqual(activity(9), { txns: 0, transfers: 0, lastDate: null });

const totals = accountTotals([
  { kind: "banco", balance: 500, openingBalance: 300 },
  { kind: "efectivo", balance: 40, openingBalance: null },
  { kind: "tarjeta", balance: 220, openingBalance: 100 },
]);
assert.deepEqual(totals, { liquid: 540, liquidOpening: 300, cards: 220, cardCount: 1 });

assert.equal(parseAmount("$1,250.50"), 1250.5);
assert.equal(parseAmount("12,5"), 12.5);
assert.equal(parseAmount(""), null);
assert.ok(Number.isNaN(parseAmount("abc")));
assert.ok(Number.isNaN(parseAmount("1.250")), "ambiguous dot grouping is never accepted as a 1.25 transfer");
assert.ok(Number.isNaN(parseAmount("0x10")));
assert.ok(Number.isNaN(parseAmount("1e3")));
assert.ok(Number.isNaN(parseAmount("20.123")));
assert.ok(Number.isNaN(parseAmount("100000000.01")));
assert.equal(parseAmount("-$25.50"),-25.50);
assert.equal(parseAmount("1,234"),1234);
assert.match(accountAmount("1.250").error,/no queda claro/);
// Never concatenate pasted fields, arbitrary whitespace or stray symbols
// into a different amount. Conventional 3-digit space groups remain valid.
for (const malformed of ["$1 2.34","12 34","2\n5","1  234.50","1 .25","$","+","1, 234"]) {
  assert.ok(Number.isNaN(parseAmount(malformed)),`no convertir silenciosamente ${JSON.stringify(malformed)}`);
}
assert.equal(parseAmount(" $1 234.56 "),1234.56);
assert.equal(parseAmount("1\u202f234,56"),1234.56);
assert.equal(parseAmount("-$1\u00a0234.56"),-1234.56);
assert.equal(parseAmount("  "),null);

const available=[{id:1,year:2026,month:12},{id:2,year:2027,month:1}];
assert.equal(transferMonthForDate(available,"2027-01-07",1).id,2);
assert.equal(transferMonthForDate(available,"2027-03-07",1),null);
const candidate={accountCount:2,fromId:"1",toId:"2",amount:"20",months:available,monthId:"1",date:"2027-01-07"};
assert.match(transferIssue(candidate),/mes de la transferencia debe coincidir/);
assert.equal(transferIssue({...candidate,monthId:"2"}),"");
assert.match(transferIssue({...candidate,date:"2027-03-07"}),/No hay un mes creado/);


assert.match(transferIssue({ accountCount: 1 }), /al menos 2/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "" }), /Elige/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "1", amount: "5" }), /distintas/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "2", amount: "0" }), /mayor que cero/);
assert.equal(transferIssue({ accountCount: 2, fromId: "1", toId: "2", amount: "25" }), "");
assert.equal(transfersTotal([{ amount: 10 }, { amount: "5.5" }, { amount: null }]), 15.5);

const css = readFileSync(new URL("../src/pages/patrimonio.css", import.meta.url), "utf8");
const simpleCss = readFileSync(new URL("../src/simple/patrimonio.css", import.meta.url), "utf8");
assert.match(css, /main\.tower\.cuentas-tower \.tower-eyebrow,[\s\S]*?font-size: \.8rem/, "la migaja de Cuentas debe leerse (0.8rem)");
assert.match(css, /main\.tower\.cuentas-tower \.edit,[\s\S]*?min-height:\s*44px/, "los campos de Cuentas deben poder tocarse (44px)");
assert.match(css, /main\.tower\.cuentas-tower button\.ghost\.cta-swap \{[\s\S]*?min-height:\s*44px/, "invertir origen y destino debe poder tocarse (44px)");
assert.match(css, /main\.tower\.cuentas-tower a\.traffic-chip,[\s\S]*?min-height:\s*44px/, "el aviso de movimientos sin cuenta debe poder tocarse (44px)");
assert.match(css, /main\.tower\.propfirms-tower button\.traffic-chip:hover[\s\S]*?background: transparent/, "el hover de un filtro de Fondeo no debe tapar el texto");
assert.match(css, /button\.traffic-chip\[aria-pressed="true"\][\s\S]*?color: #fff/, "en el modo simple el filtro activo de Fondeo debe distinguirse");
assert.match(css, /main\.tower\.balance-tower \.ops-meta a,[\s\S]*?min-height:\s*44px/, "los enlaces de Balance deben poder tocarse (44px)");
assert.match(css, /main\.tower\.propfirms-tower button\.traffic-chip,[\s\S]*?min-height:\s*44px/, "los filtros de Fondeo deben poder tocarse (44px)");
assert.match(css, /main\.tower\.cuentas-tower \.table-wrap th,[\s\S]*?font-size: \.8rem/, "los encabezados de Cuentas deben leerse (0.8rem)");
assert.match(simpleCss, /\.s-patrimonio-head \.s-stat small \.s-link \{[\s\S]*?min-height:\s*44px/, "los enlaces de las cifras de Patrimonio deben poder tocarse (44px)");

console.log("PASS cuentas");

// A retained typed ID alias makes the UI select indistinguishable accounts;
// coercing the chosen option to Number would move money from the wrong one.
const accounts=[{id:1},{id:"01"},{id:2},{id:2},{id:3},{id:4},{id:"5"},{id:0}];
const transfer={accountCount:accounts.length,accounts,fromId:"1",toId:"3",amount:"7.25"};
assert.match(transferIssue(transfer),/identidad.*origen/i);
assert.match(transferIssue({...transfer,fromId:"3",toId:"2"}),/identidad.*destino/i);
assert.match(transferIssue({...transfer,fromId:"5"}),/identidad.*origen/i);
assert.match(transferIssue({...transfer,fromId:"0"}),/identidad.*origen/i);
assert.equal(transferIssue({...transfer,fromId:"3",toId:"4"}),"","unrelated valid accounts remain usable");

// The server sees every leg, including one whose month is missing from the
// projected ledger; a history row cannot present a safe delete for that group.
{
 const {buildTransfers}=await import("./financeBalances.js");
 const a=[{id:1,name:"Banco"},{id:2,name:"Efectivo"}];
 const leg=(id,group,side,accountId,other={})=>({id,transferGroupId:group,transferLeg:side,section:"transferencia",accountId,amount:7.25,date:"2026-12-24",monthId:1,...other});
 const rows=[leg(1,1,"out",1),leg(2,1,"in",2),leg(3,1,"out",1,{monthId:999}),
  leg(4,2,"out",1),leg(5,2,"in",2),leg(6,null,"out",1,{transfer_group_id:2}),
  leg(7,3,"out",1),leg(8,3,"in",2),
  leg(9,4,"out",1,{date:null}),leg(10,4,"in",2,{date:null}),
  leg(11,5,"out",1,{transfer_group_id:6}),leg(12,5,"in",2),leg(13,6,"out",1),leg(14,6,"in",2),
  leg(15,null,"in",2)];
 const before=JSON.stringify(rows),history=buildTransfers(rows,a);
 assert.equal(history.length,6);assert.equal(transfersTotal(history),7.25);
 for(const group of [1,2,5]){
  const row=history.find(t=>t.groupId===group);assert.equal(row.deletable,false);assert.equal(row.amount,null);
 }
 assert.ok(history.some(t=>t.key.startsWith("orphan:")&&!t.deletable&&t.amount===null));
 assert.equal(history.some(t=>t.groupId===6),false,"related contradictory groups are not duplicated");
 const undated=history.find(t=>t.groupId===4);assert.equal(undated.deletable,true);assert.equal(undated.complete,false);
 assert.deepEqual(history.filter(t=>t.complete).map(t=>t.groupId),[3]);
 assert.equal(JSON.stringify(rows),before);
 assert.equal(transfersTotal([{amount:0.10},{amount:0.20}]),0.30);
 const aliased=[leg(1,7,"out",1),leg(2,7,"in",2),leg(3,"07","out",1)];
 const ambiguous=buildTransfers(aliased,a);
 assert.equal(ambiguous.length,1,"canonical aliases belong to one review group");
 assert.equal(ambiguous[0].deletable,false);assert.equal(ambiguous[0].amount,null);
 assert.equal(transfersTotal(ambiguous),0);
 const cross=buildTransfers([leg(1,7,"out",1,{transfer_group_id:"08"}),leg(2,7,"in",2),leg(3,8,"out",1),leg(4,8,"in",2)],a);
 assert.equal(cross.length,1,"contradictory alias joins both groups without certifying either");
 assert.ok(cross.every(t=>!t.deletable&&t.amount===null));
}
const legacyActivity=accountActivity({ledger:[{transactions:[{accountId:1,section:"variable",date:"2026-12-24"},{accountId:1,section:"variable",transfer_group_id:77,date:"2026-12-40"}]}]});
assert.deepEqual(legacyActivity(1),{txns:1,transfers:1,lastDate:"2026-12-24"});

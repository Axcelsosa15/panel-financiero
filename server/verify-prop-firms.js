/** Fondeo: por firma, tasa de aprobación de las terminadas y pagos que no cuentan. */
import assert from "node:assert/strict";
import "./verify-cuentas.js"; // Cuentas: actividad, totales y transferencias (va aquí para no tocar package.json).
import { byFirm, daysSince, passRate, propAmountCents, propCashEvidence, propDateState, unpaidPayouts, burnedWithRecordedPayout } from "../src/propFirmsStats.js";

const rows = [
  { id: 1, firmName: "Lucid", cost: 100, status: "quemada" },
  { id: 2, firmName: "lucid ", cost: 100, status: "pagada", payoutAmount: 500 },
  { id: 3, firmName: "Alpha", cost: "80", status: "aprobada", payoutAmount: 300 },
  { id: 4, firmName: "Alpha", cost: 80, status: "activa" },
  { id: 5, firmName: "", cost: null, status: "activa" },
];
assert.equal(passRate(rows), 2 / 3, "activas no cuentan en la tasa");
assert.equal(passRate([{ status: "activa" }]), null);
assert.deepEqual(unpaidPayouts(rows).map((row) => row.id), [3]);
const firms = byFirm(rows);
assert.equal(firms[0].name, "Lucid");
assert.equal(firms[0].count, 2, "mismo nombre con otra mayúscula o espacio es la misma firma");
assert.equal(firms[0].net, 300);
assert.equal(firms[0].rate, 0.5);
assert.equal(firms[1].name, "Alpha");
assert.equal(firms[1].payouts, 0, "pago de una aprobada no cuenta hasta marcarla pagada");
assert.equal(firms[1].activa, 1);
assert.equal(firms[2].name, "Sin nombre");
assert.equal(firms[2].rate, null);
assert.equal(daysSince("2026-12-01", "2026-12-17"), 16);
assert.equal(daysSince(null, "2026-12-17"), null);
// PF-AUDIT-007: an evaluation can retain a recorded historical payout even
// when its final state is burned. A payout date alone is not enough.
{
 const today="2026-12-15", before=[
  {id:1,firmName:"Lucid QA",cost:150,status:"pagada",payoutAmount:1200,payoutDate:"2026-11-20"},
  {id:2,firmName:"Lucid QA",cost:150,status:"quemada"},
 ];
 const burned=before.map(row=>({...row,status:"quemada"})),copy=structuredClone(burned);
 assert.equal(propCashEvidence(before,today).net,900);
 assert.equal(propCashEvidence(burned,today).payouts,1200);
 assert.equal(propCashEvidence(burned,today).net,900);
 assert.equal(passRate(burned,today),.5);
 assert.deepEqual(unpaidPayouts(burned,today),[]);
 const firm=byFirm(burned,today)[0];
 assert.deepEqual([firm.net,firm.passed,firm.quemada,firm.finished,firm.rate],[900,1,2,2,.5]);
 assert.deepEqual(burned,copy,"history is not modified");
 const datedBurned={...burned[0]};
 for (const [date,amount,count,approved,provisional] of [
   ["2026-12-15",.01,.01,1,false],["2026-12-14","12.34",12.34,1,false],
   ["2026-12-16",1200,0,0,true],[null,1200,0,0,true],["2026-02-30",1200,0,0,true],
   ["2026-12-14",null,0,0,true],["2026-12-14",1.005,0,0,true],["2026-12-14",0,0,0,false],
 ]) {
   const r={...datedBurned,payoutDate:date,payoutAmount:amount};
   assert.equal(burnedWithRecordedPayout(r,today),approved===1);
   const evidence=propCashEvidence([r],today);
   assert.equal(evidence.payouts,count);assert.equal(evidence.provisional,provisional);
   assert.equal(passRate([r],today),approved);
   if (provisional) assert.equal(evidence.payoutsKnown,false,"unknown is not zero");
 }
 assert.equal(propCashEvidence([datedBurned]).payouts,0,"without a civil cutoff do not infer receipt");
 for (const status of ["aprobada","activa"]) {
   const r={...datedBurned,status};
   assert.equal(propCashEvidence([r],today).payouts,0);
   assert.deepEqual(unpaidPayouts([r],today),[r]);
 }

}
// Zero is evidence; omitted/malformed legacy values are not.
const uncertain = [
  {id: 21, firmName: "QA", cost: null, status: "pagada", payoutAmount: null},
  {id: 22, firmName: "QA", cost: 0, status: "pagada", payoutAmount: 0},
  {id: 23, firmName: "QA", cost: 10.01, status: "pagada", payoutAmount: 15.03},
  {id: 24, firmName: "QA", cost: 1.005, status: "activa", payoutAmount: "1e3"},
];
const evidence = {spent:10.01,payouts:15.03,net:5.02,missingCosts:2,missingPayouts:1,costDates:0,payoutDates:0,provisional:true,spentKnown:true,payoutsKnown:true,netKnown:true};
assert.deepEqual(propCashEvidence(uncertain), evidence);
assert.deepEqual(Object.fromEntries(Object.keys(evidence).map(key=>[key,byFirm(uncertain)[0][key]])), evidence);
assert.equal(unpaidPayouts(uncertain).length,0);
for(const invalid of [null, "", "0x10", "1e3", "1.005", false, -1, Infinity]) assert.equal(propAmountCents(invalid),null);
assert.equal(propAmountCents("0"),0);
assert.equal(propAmountCents(0.01),1);
const complete = propCashEvidence([{cost:0,status:"pagada",payoutAmount:0}]);
assert.equal(complete.provisional,false);
assert.equal(complete.net,0);
const unknown=propCashEvidence([{cost:null,status:"pagada",payoutAmount:null}]);
assert.deepEqual([unknown.spentKnown,unknown.payoutsKnown,unknown.netKnown],[false,false,false]);
const dated = [
 {firmName:"Real",cost:10.01,purchaseDate:"2026-12-20",status:"pagada",payoutAmount:15.03,payoutDate:"2026-12-24"},
 {firmName:"Future",cost:100.01,purchaseDate:"2026-12-25",status:"pagada",payoutAmount:250.02,payoutDate:"2026-12-30"},
 {firmName:"Invalid",cost:2.01,purchaseDate:"2026-02-30",status:"pagada",payoutAmount:9.03,payoutDate:"2026-12-40"},
 {firmName:"Legacy",cost:0,purchaseDate:null,status:"pagada",payoutAmount:0,payoutDate:null},
];
const datedEvidence=propCashEvidence(dated,"2026-12-24");
assert.deepEqual([datedEvidence.spent,datedEvidence.payouts,datedEvidence.net,datedEvidence.costDates,datedEvidence.payoutDates],[10.01,15.03,5.02,2,2]);
assert.equal(datedEvidence.provisional,true);
const futureFirm=byFirm(dated,"2026-12-24").find(row=>row.name==="Future");
assert.deepEqual([futureFirm.spentKnown,futureFirm.payoutsKnown,futureFirm.netKnown],[false,false,false]);
assert.equal(daysSince("2026-02-30","2026-03-04"),null);
assert.equal(daysSince("2026-12-25","2026-12-24"),null);
assert.equal(propDateState("2026-12-25","2026-12-24"),"future");
assert.equal(daysSince("2024-02-29","2024-03-01"),1);
assert.equal(daysSince("2026-12-24","2026-12-24"),0);
const next=propCashEvidence(dated,"2026-12-30");
assert.deepEqual([next.spent,next.payouts,next.net,next.costDates,next.payoutDates],[110.02,265.05,155.03,1,1]);

console.log("PASS prop-firms");

// Keep the backend rule independent from which UI control changes the status.
// Both stores are exercised with an empty synthetic household and a civil day
// in a timezone deliberately different from UTC.
import {mkdtemp,mkdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {initialData} from "./initial.js";
import {seedToModel,clientApi} from "../src/clientStore.js";
import {openDb,replaceModel} from "./db.js";
import {compute} from "./finance.js";
import {pagosFondeo} from "../src/simple/senales.js";

const zone="Pacific/Kiritimati";
process.env.TZ=zone;
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const fixture=()=>seedToModel(initialData(new Date(2026,11,25)));
const historical="2026-11-30";
async function assertPaidDates(create,patch,read,reject){
 async function make(name,fields={}){
  await create({firmName:name,cost:10.01,status:"activa",...fields});
  return (await read()).propEvals.find(r=>r.firmName===name).id;
 }
 const row=async id=>(await read()).propEvals.find(r=>r.id===id);
 const empty=await make("QA sin fecha",{payoutAmount:25.01});
 const beforeDay=today();
 await patch(empty,{status:"pagada"});
 const afterDay=today(),paid=await row(empty);
 assert.equal(paid.status,"pagada");
 assert.ok([beforeDay,afterDay].includes(paid.payoutDate),"Pagada guarda la fecha civil local");
 assert.equal(paid.payoutAmount,25.01);
 await patch(empty,{status:"pagada",notes:"edición posterior"});
 assert.equal((await row(empty)).payoutDate,paid.payoutDate,"repetir estado no cambia fecha");
 // The real transition leaves the recorded payout and date intact. The
 // computed net, signal and approval survive the final status change.
 const beforeBurn=compute(await read(),today());
 await patch(empty,{status:"quemada"});
 assert.equal((await row(empty)).status,"quemada");
 assert.equal((await row(empty)).payoutDate,paid.payoutDate);
 assert.equal((await row(empty)).payoutAmount,25.01);
 const rawBurned=await read(), beforeDerived=structuredClone(rawBurned);
 const afterBurn=compute(rawBurned,today());
 for (const field of ["payouts","net","passed","finished"]) assert.equal(afterBurn.propFirms[field],beforeBurn.propFirms[field],field+" survives burning");
 assert.equal(afterBurn.propFirms.quemada,beforeBurn.propFirms.quemada+1);
 assert.equal(afterBurn.propFirms.pagada,beforeBurn.propFirms.pagada-1);
 assert.equal(pagosFondeo(afterBurn).total,pagosFondeo(beforeBurn).total);
 assert.equal(unpaidPayouts(afterBurn.propFirms.rows,today()).some(r=>r.id===empty),false);
 assert.deepEqual(rawBurned,beforeDerived);
 assert.deepEqual(await read(),beforeDerived,"no derived writes");
 const existing=await make("QA fecha histórica",{payoutDate:historical});
 await patch(existing,{status:"pagada"});
 assert.equal((await row(existing)).payoutDate,historical,"fecha anotada previamente no cambia");
 const explicit=await make("QA fecha suministrada");
 await patch(explicit,{status:"pagada",payoutDate:"2026-12-01T23:30:00-05:00"});
 assert.equal((await row(explicit)).payoutDate,"2026-12-01","conserva la fecha explícita normalizada");
 const blank=await make("QA fecha vacía");
 const blankBefore=today();
 await patch(blank,{status:"pagada",payoutDate:""});
 assert.ok([blankBefore,today()].includes((await row(blank)).payoutDate),"una fecha vacía se completa en transición");
 const keep=await make("QA conservar histórica",{payoutDate:historical});
 await patch(keep,{status:"pagada",payoutDate:null});
 assert.equal((await row(keep)).payoutDate,historical,"un vacío acompañando el estado no borra una fecha existente");
 const other=await make("QA aún no pagada");
 await patch(other,{status:"aprobada",notes:"aprobada"});
 assert.equal((await row(other)).payoutDate,null);
 await patch(other,{status:"quemada"});
 assert.equal((await row(other)).payoutDate,null);
 const legacy=await make("QA pagada histórica",{status:"pagada"});
 await patch(legacy,{notes:"no reescribir historia"});
 assert.equal((await row(legacy)).payoutDate,null,"una edición ajena no atribuye fechas históricas");
 const snapshot=await read();
 await reject(other,{status:"pagada",payoutDate:"2026-02-30",notes:"NO guardar"},/Fecha no válida/);
 assert.deepEqual(await read(),snapshot,"fecha inválida no guarda estado, notas ni otra alteración");
 await reject(other,{status:"NO",payoutDate:historical},/Estado no válido/);
 assert.deepEqual(await read(),snapshot);
}
const memory=new Map();
globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)};
await clientApi.importModel(fixture(),{replace:true});
await assertPaidDates(
 body=>clientApi.createPropEval(body),
 (id,body)=>clientApi.patchPropEval(id,body),
 async()=>clientApi.exportModel(),
 (id,body,pattern)=>assert.rejects(async()=>clientApi.patchPropEval(id,body),pattern),
);
console.log("PASS Pages fecha de pago y transición de Fondeo");

const temp=await mkdtemp(join(tmpdir(),"pf-prop-paid-")),dbPath=join(temp,"qa.db"),backups=join(temp,"backups");
const listener=createServer();await new Promise(r=>listener.listen(0,"127.0.0.1",r));const port=listener.address().port;await new Promise(r=>listener.close(r));
let child;
try{
 await mkdir(backups);
 const db=openDb(dbPath);try{replaceModel(db,fixture());}finally{db.close();}
 child=spawn(process.execPath,[fileURLToPath(new URL("./index.js",import.meta.url))],{env:{...process.env,TZ:zone,DB_PATH:dbPath,PANEL_BACKUPS_DIR:backups,PORT:String(port)},stdio:["ignore","pipe","pipe"]});
 const call=async(method,route,body)=>{const r=await fetch("http://127.0.0.1:"+port+route,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 let ready=false;let childErr="";child.stderr.on("data",d=>{childErr+=d;});
 const limiteArranque=Date.now()+60000;
 while(Date.now()<limiteArranque){
  try{
   if((await call("GET","/api/export.json")).status===200){ready=true;break;}
  }catch{
   // The isolated server can still be starting.
  }
  await new Promise(r=>setTimeout(r,250));
 }
 assert.ok(ready,"servidor SQLite temporal disponible"+(childErr?"\n--- stderr del servidor ---\n"+childErr.slice(-2000):""));
 await assertPaidDates(
  async body=>assert.equal((await call("POST","/api/prop-evals",body)).status,200),
  async(id,body)=>assert.equal((await call("PATCH","/api/prop-evals/"+id,body)).status,200),
  async()=> (await call("GET","/api/export.json")).data,
  async(id,body,pattern)=>{const r=await call("PATCH","/api/prop-evals/"+id,body);assert.equal(r.status,400);assert.match(r.data.error||r.data.message,pattern);},
 );
 console.log("PASS HTTP/SQLite fecha de pago y transición de Fondeo");
}finally{if(child&&child.exitCode==null){child.kill();await new Promise(r=>child.once("exit",r));}await rm(temp,{recursive:true,force:true});}

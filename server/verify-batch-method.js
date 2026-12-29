import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {initialData} from "./initial.js";
import {clientApi,seedToModel} from "../src/clientStore.js";
import {methodSignature,applyBatchMethod,protectedMethodIds,appendNote,batchCategoryContext,canBatchCategory} from "../src/batchMethod.js";
import {pairKey} from "./reconciliationReviews.js";
import {normalizeImportModel} from "./importModel.js";
import {openDb,replaceModel} from "./db.js";
import {compute} from "./finance.js";

const today=new Date(2026,11,24,12);
function fixture() {
 const m=seedToModel(initialData(today));
 m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
 m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Otro banco QA",kind:"banco",openingBalance:200,sortOrder:2}];
 const row=(id,extra={})=>({id,monthId:1,week:4,name:"Compra "+id,section:"variable",amount:id+0.25,date:"2026-12-22",accountId:1,sortOrder:id,method:id===1?"Crédito":null,...extra});
 m.txns=[row(1,{notes:"Primera línea\nNota original con espacios  "}),row(2),row(3),row(4,{name:"Igual",amount:5}),row(5,{name:"Igual",amount:5}),row(6,{date:null,amount:null}),row(7,{section:"transferencia",amount:10,transferGroupId:1,transferLeg:"out"}),row(8,{section:"transferencia",amount:10,accountId:2,transferGroupId:1,transferLeg:"in"})];
 m.categories=[
   {id:101,name:"Comida QA",group:"variable",sortOrder:1},{id:102,name:"Transporte QA",group:"variable",sortOrder:2},
   {id:103,name:"Acreedor QA",group:"variable",sortOrder:3},{id:104,name:"Pago suelto QA",group:"variable",sortOrder:4},
   {id:105,name:"Cruce QA",group:"variable",sortOrder:5},{id:106,name:"Fijo QA",group:"fijo",sortOrder:6},
   {id:107,name:"Igual",group:"variable",sortOrder:7}];
 m.debts=[{id:11,name:"acreedor qa",currentBalance:800,minPayment:40,apr:.12,dueDay:25,sortOrder:1}];
 m.manualPayments=[{id:1,debtName:"Pago suelto QA",amount:20,date:"2026-12-22",sortOrder:1}];
 m.budgetLines=[{id:1,name:"Comida QA",group:"variable",monthlyAmount:500,sortOrder:1},
   {id:2,name:"Transporte QA",group:"variable",monthlyAmount:100,sortOrder:2},
   {id:3,name:"Cruce QA",group:"fijo",monthlyAmount:20,dueDay:25,sortOrder:3}];
 m.txns.push(row(9,{name:null,notes:"Compra sin categoría"}),row(10,{name:"Transporte QA",notes:"Combustible"}),
   row(11,{name:"Texto libre"}),row(12,{name:"Fijo QA",section:"fijo"}),row(13,{name:null,paid:1}),
   row(14,{name:"Acreedor QA"}),row(15,{name:"Pago suelto QA"}),row(16,{name:null}));
 m.plans=[{id:1,name:"Confirmado QA",amount:16.25,section:"variable",dueDate:"2026-12-22",accountId:1,saved:0,
   paidTxnId:16,paidDate:"2026-12-22",sortOrder:1}];
 m.settings.reconciliationReviews={"aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa":{action:"exclude",ids:[4,5],key:pairKey(m.txns[3],m.txns[4]),keepId:4,excludeId:5,reason:"Duplicado",at:today.toISOString()}};
 return normalizeImportModel(m);
}
const entries=(m,ids,method)=>ids.map(id=>({id,method,signature:methodSignature(m.txns.find(t=>t.id===id))}));
const cash=m=>compute(m,today).accounts.rows.map(a=>a.balance);
const key="panel-financiero-model-v1",store=new Map();
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
async function verify(get,apply,patch,label) {
 const before=await get();
 assert.deepEqual([...protectedMethodIds(before.settings)],[4,5]);
 const complete=entries(before,[1,2],"ACH"),snapshot=JSON.stringify(before);
 const bad=[[],null,[complete[0],complete[0]],[{...complete[0],amount:999}], [complete[0],{...complete[1],method:[]}],
 [complete[0],{...complete[1],method:undefined}], [complete[0],{...complete[1],signature:"stale"}],
 entries(before,[1,4],"ACH"),entries(before,[1,6],"ACH"),entries(before,[1,7],"ACH"),entries(before,[1], "Crédito")];
 for(const e of bad){await assert.rejects(async()=>apply(e));assert.equal(JSON.stringify(await get()),snapshot);}
 const res=await apply(complete),after=await get();
 assert.deepEqual(after.txns,before.txns.map(row=>[1,2].includes(row.id)?{...row,method:"ACH"}:row));
 assert.deepEqual(cash(after),cash(before));
 assert.deepEqual(after.settings.reconciliationReviews,before.settings.reconciliationReviews);
 await patch(3,{notes:"edición aparte"});
 const unrelated=await get();
 await apply(res.inverse);
 const undone=await get();
 assert.deepEqual(undone.txns,unrelated.txns.map(row=>[1,2].includes(row.id)?{...row,method:before.txns.find(t=>t.id===row.id).method}:row));
 const again=await apply(entries(undone,[1,2],"Débito"));
 await patch(2,{notes:"cambio concurrente"});
 const stale=await get();
 await assert.rejects(async()=>apply(again.inverse),/cambió/);
 assert.deepEqual(await get(),stale);
 await apply(entries(stale,[1,2],null));assert.deepEqual((await get()).txns.slice(0,2).map(t=>t.method),[null,null]);
 console.log("PASS",label,bad.length,"atomic rejects; protected review, exact balances, inverse, unrelated edits, stale inverse and clear");
 const original=await get();
 const noteEntries=(m,ids,append)=>ids.map(id=>({id,append,signature:methodSignature(m.txns.find(t=>t.id===id))}));
 const notes=noteEntries(original,[1,2],"Comprobante verificado");
 const invalidNotes=[[],null,[notes[0],notes[0]], [{...notes[0],method:"ACH"}],
   [notes[0],{...notes[1],append:[]}], [notes[0],{...notes[1],append:" "}],
   [notes[0],{...notes[1],append:"x".repeat(501)}], [notes[0],{...notes[1],signature:"stale"}],
   noteEntries(original,[1,4],"texto"),noteEntries(original,[1,6],"texto"),noteEntries(original,[1,7],"texto"),
   [{...notes[0],notes:"Intento sobrescribir"}]];
 for(const e of invalidNotes){await assert.rejects(async()=>apply(e,"append-note"));assert.deepEqual(await get(),original);}
 await assert.rejects(async()=>apply(notes,"arbitrary"));assert.deepEqual(await get(),original);
 const saveNote=await apply(notes,"append-note"),written=await get();
 assert.deepEqual(written.txns,original.txns.map(row=>[1,2].includes(row.id)?{...row,notes:appendNote(row.notes,notes[0].append)}:row));
 assert.deepEqual(cash(written),cash(original));assert.deepEqual(written.settings.reconciliationReviews,original.settings.reconciliationReviews);
 const invalidInverse=saveNote.inverse.map((entry,i)=>i===1?{...entry,notes:"Modificación inválida"}:entry);
 await assert.rejects(async()=>apply(invalidInverse,"undo-note"),/no coincide/);assert.deepEqual(await get(),written);
 await patch(3,{notes:"Aparte sin perder"});
 const beforeUndo=await get();await apply(saveNote.inverse,"undo-note");
 const restored=await get();assert.deepEqual(restored.txns,beforeUndo.txns.map(row=>[1,2].includes(row.id)?{...row,notes:original.txns.find(t=>t.id===row.id).notes}:row));
 const againNote=await apply(noteEntries(restored,[1,2],"Segunda"),"append-note");
 await patch(2,{notes:"Cambio simultáneo"});
 const staleNote=await get();await assert.rejects(async()=>apply(againNote.inverse,"undo-note"),/cambió/);assert.deepEqual(await get(),staleNote);
 await patch(1,{notes:"x".repeat(5900)});const huge=await get();
 await assert.rejects(async()=>apply(noteEntries(huge,[1,2],"y".repeat(200)),"append-note"),/6000/);assert.deepEqual(await get(),huge);
 console.log("PASS",label,invalidNotes.length+3,"note rejects; literal multiline prior notes, append-only, atomic protected group, exact undo, stale/forged undo, length bound");
 const startCategory=await get(),context=batchCategoryContext(startCategory);
 assert.deepEqual(context.names,["Comida QA","Transporte QA","Igual"]);
 const computed=compute(startCategory,today);
 assert.deepEqual(batchCategoryContext({...computed,manualPayments:startCategory.manualPayments}).names,context.names);
 assert.deepEqual(startCategory.txns.filter(t=>canBatchCategory(t,protectedMethodIds(startCategory.settings),context)).map(t=>t.id),[9,10]);
 const categoryEntries=(m,ids,category)=>ids.map(id=>({id,category,signature:methodSignature(m.txns.find(t=>t.id===id))}));
 const group=categoryEntries(startCategory,[9,10],"Comida QA");
 const badCategory=[[],[group[0],group[0]],[{...group[0],amount:100}], [group[0],{...group[1],category:"No existe"}],
    [group[0],{...group[1],category:null}], [group[0],{...group[1],category:[]}], [group[0],{...group[1],signature:"stale"}],
    ...["Acreedor QA","Pago suelto QA","Cruce QA","Fijo QA"].map(name=>categoryEntries(startCategory,[9,10],name)),
    ...[4,6,7,11,12,13,14,15,16].map(id=>categoryEntries(startCategory,[9,id],"Comida QA")),
    categoryEntries(startCategory,[10],"Transporte QA")];
 for(const e of badCategory){await assert.rejects(async()=>apply(e,"category"));assert.deepEqual(await get(),startCategory);}
 const catSave=await apply(group,"category"),catAfter=await get();
 assert.deepEqual(catAfter.txns,startCategory.txns.map(t=>[9,10].includes(t.id)?{...t,name:"Comida QA"}:t));
 const financial=compute(catAfter,today);assert.deepEqual(cash(catAfter),cash(startCategory));
 assert.deepEqual(financial.dashboard,computed.dashboard);assert.equal(financial.budgetSpent,computed.budgetSpent);
 assert.equal(financial.budget.variable.lines.find(l=>l.name==="Comida QA").spent,19.50);
 assert.equal(financial.budget.variable.lines.find(l=>l.name==="Transporte QA").spent,0);
 assert.equal(computed.budget.variable.lines.find(l=>l.name==="Transporte QA").spent,10.25);
 assert.deepEqual(catAfter.settings.reconciliationReviews,startCategory.settings.reconciliationReviews);
 const forged=catSave.inverse.map((e,i)=>i===1?{...e,assigned:"Transporte QA"}:e);
 await assert.rejects(async()=>apply(forged,"undo-category"),/categoría cambió/);assert.deepEqual(await get(),catAfter);
 await patch(3,{method:"Otro dato"});const beforeCatUndo=await get();await apply(catSave.inverse,"undo-category");
 const restoredCat=await get();assert.deepEqual(restoredCat.txns,beforeCatUndo.txns.map(t=>[9,10].includes(t.id)?{...t,name:startCategory.txns.find(r=>r.id===t.id).name}:t));
 const againCat=await apply(categoryEntries(restoredCat,[9,10],"Comida QA"),"category");
 await patch(10,{notes:"Cambio posterior"});const staleCat=await get();
 await assert.rejects(async()=>apply(againCat.inverse,"undo-category"),/cambió/);assert.deepEqual(await get(),staleCat);
 console.log("PASS",label,badCategory.length+2,"category rejects; valid/blank sources, overlap guards, exact budget changes, unchanged dashboard/cash, safe undo");
}
async function testPreviousUndo(get,remove,apply,state,label) {
 const deleted=await remove(3);assert.ok(deleted.undo,"prior destructive gesture offers undo");
 const model=await get();
 const entry=entries(model,[1],"Nuevo método QA");
 const saved=await apply(entry,"method");
 assert.equal(saved.undo,null,"metadata write must not return obsolete global destructive undo");
 assert.equal((await state()).undo,null);
 assert.equal((await get()).txns.some(row=>row.id===3),false,"deleted row is not restored");
 console.log("PASS",label,"batch response does not expose stale global undo");
}
// Bank linking can change only provenance, not financial fields. Both a
// previously reviewed group and its stored inverse must fail atomically.
const bank={ref:"b1:abc:1",text:"Compra CSV"};
assert.notEqual(methodSignature({}),methodSignature({bank:{}}),"even malformed provenance must alter an old signature");
for(const [mode,change,undoMode] of [
 ["method",{method:"ACH"},"method"],
 ["append-note",{append:"Anotación QA"},"undo-note"],
 ["category",{category:"Comida QA"},"undo-category"]
]){
 const model=fixture(),ids=[9,10];
 const entriesFor=()=>ids.map(id=>({id,signature:methodSignature(model.txns.find(t=>t.id===id)),...change}));
 const priorPreview=entriesFor();
 model.txns.find(t=>t.id===9).bank={...bank};
 const linked=structuredClone(model);
 assert.throws(()=>applyBatchMethod(model,priorPreview,undefined,mode),/cambió/);
 assert.deepEqual(model,linked,"bank-only change rejects the whole obsolete preview");
 const inverse=applyBatchMethod(model,entriesFor(),undefined,mode);
 assert.deepEqual(model.txns.find(t=>t.id===9).bank,bank,"fresh edit preserves bank provenance");
 applyBatchMethod(model,inverse,undefined,undoMode);
 assert.deepEqual(model,linked,"scoped undo restores only edited fields");
 const laterInverse=applyBatchMethod(model,entriesFor(),undefined,mode);
 model.txns.find(t=>t.id===10).bank={ref:"b1:def:1",text:"Otro CSV"};
 const changed=structuredClone(model);
 assert.throws(()=>applyBatchMethod(model,laterInverse,undefined,undoMode),/cambió/);
 assert.deepEqual(model,changed,"bank-only change rejects obsolete group undo");
}
console.log("PASS bank provenance: three modes, stale preview/inverse atomic rejection, exact field-only edit and undo");

// Imported legacy legs can carry the snake_case group even when their
// section says variable. They're transfers in the finance engine and must
// not be relabeled or edited as ordinary spending, even with a fresh preview.
for(const [mode,undoMode,change] of [["method","method",{method:"ACH"}],["append-note","undo-note",{append:"Comprobante"}],["category","undo-category",{category:"Comida QA"}]]){
 const model=fixture(), ids=[9,10];
 const entriesFor=()=>ids.map(id=>({id,signature:methodSignature(model.txns.find(t=>t.id===id)),...change}));
 const beforeAlias=entriesFor();
 model.txns.find(t=>t.id===10).transfer_group_id=88;
 const batch=entriesFor();
 const before=structuredClone(model);
 assert.throws(()=>applyBatchMethod(model,batch,undefined,mode),/protegido/);
 assert.deepEqual(model,before,"no partial write to the regular row");
 assert.throws(()=>applyBatchMethod(model,beforeAlias,undefined,mode),/protegido/);
 assert.deepEqual(model,before,"alias added after preview also rejects the whole batch");
 const ordinary=fixture();
 const saved=applyBatchMethod(ordinary,ids.map(id=>({id,signature:methodSignature(ordinary.txns.find(t=>t.id===id)),...change})),undefined,mode);
 ordinary.txns.find(t=>t.id===10).transfer_group_id=88;
 const changed=structuredClone(ordinary);
 assert.throws(()=>applyBatchMethod(ordinary,saved,undefined,undoMode),/protegido/);
 assert.deepEqual(ordinary,changed,"old inverse must not change a newly identified transfer");
 store.set(key,JSON.stringify(before));
 await assert.rejects(async()=>clientApi.batchMethod(batch,mode),/protegido/);
 assert.deepEqual(JSON.parse(store.get(key)),before,"Pages rejected atomically");
}
console.log("PASS legacy transfer group protected by all three batch modes");

await clientApi.importModel(fixture(),{replace:true});
await verify(async()=>JSON.parse(store.get(key)),(e,mode)=>clientApi.batchMethod(e,mode),(id,body)=>clientApi.patchTxn(id,body),"Pages");
await testPreviousUndo(async()=>JSON.parse(store.get(key)),id=>clientApi.deleteTxn(id),(e,mode)=>clientApi.batchMethod(e,mode),()=>clientApi.state(),"Pages");
// Real Pages CSV linkage is a separate destructive action. It must not be
// accidentally rolled back by an older group inverse (or vice versa).
const RealDate=Date,fixed=today.getTime();
globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[fixed]));}static now(){return fixed;}};
try {
 await clientApi.importModel(fixture(),{replace:true});
 const get=()=>clientApi.exportModel(), ids=[9,10];
 const bankRow={fecha:"2026-12-22",centavos:-925,ref:"b1:abc123:1",texto:"CSV QA",accion:"enlazar:9",antes:null};
 const body={accountId:1,rows:[bankRow]};
 const before=get(),oldPreview=entries(before,ids,"ACH");
 const importResult=await clientApi.importBank(body);
 const banked=get(),provenance={ref:bankRow.ref,text:bankRow.texto};
 assert.equal(importResult.importado.enlazados,1);
 assert.deepEqual(banked.txns,before.txns.map(t=>t.id===9?{...t,bank:provenance}:t));
 await assert.rejects(async()=>clientApi.batchMethod(oldPreview,"method"),/cambió/);
 assert.deepEqual(get(),banked,"rejected stale group leaves actual bank import unchanged");
 assert.equal((await clientApi.state()).undo.alta,true,"rejected group retains whole-import undo");
 const saved=await clientApi.batchMethod(entries(banked,ids,"ACH"),"method");
 assert.equal(saved.undo,null,"fresh group invalidates global import snapshot instead of restoring unrelated data");
 await clientApi.batchMethod(saved.inverse,"method");
 assert.deepEqual(get().txns,banked.txns,"scoped undo retains bank provenance");
 const category=ids.map(id=>({id,category:"Comida QA",signature:methodSignature(get().txns.find(t=>t.id===id))}));
 const categorized=await clientApi.batchMethod(category,"category");
 assert.deepEqual(get().txns.find(t=>t.id===9).bank,provenance);
 await clientApi.batchMethod(categorized.inverse,"undo-category");
 assert.deepEqual(get().txns,banked.txns);
 await assert.rejects(async()=>clientApi.importBank(body),/cambió/,"same CSV ref is still deduplicated after edits");
 await clientApi.importModel(fixture(),{replace:true});
 const group=await clientApi.batchMethod(entries(get(),ids,"ACH"),"method"),withGroup=get();
 await clientApi.importBank(body);const withBoth=get();
 await assert.rejects(async()=>clientApi.batchMethod(group.inverse,"method"),/cambió/);
 assert.deepEqual(get(),withBoth);assert.equal((await clientApi.state()).undo.alta,true);
 await clientApi.undo();assert.deepEqual(get().txns,withGroup.txns);
 await clientApi.batchMethod(group.inverse,"method");
 assert.deepEqual(get().txns,fixture().txns,"scope can undo only after explicit bank import rollback");
 console.log("PASS Pages actual CSV import + batch edit in both orders; provenance, dedupe and scoped/global undo isolated");
} finally {globalThis.Date=RealDate;}
const tmp=await mkdtemp(join(tmpdir(),"pf-batch-method-")),dbPath=join(tmp,"qa.db");
const listener=createServer();await new Promise(r=>listener.listen(0,"127.0.0.1",r));const port=listener.address().port;await new Promise(r=>listener.close(r));
let server;
try {
 const db=openDb(dbPath);try{replaceModel(db,fixture());}finally{db.close();}
 server=spawn(process.execPath,["server/index.js"],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:join(tmp,"backups"),PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:"pipe"});
 let serverErr="";server.stderr.on("data",d=>{serverErr+=d;});
 const call=async(method,path,body)=>{const r=await fetch("http://127.0.0.1:"+port+path,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error);return data;};
 const get=()=>call("GET","/api/export.json");
 // Espera con plazo real (60 s) y aserción: en máquinas lentas el arranque
 // supera los ~5 s del bucle anterior y el fallo era un ECONNREFUSED sin contexto.
 let listo=false;const limiteArranque=Date.now()+60000;
 while(Date.now()<limiteArranque){try{await get();listo=true;break;}catch{}await new Promise(r=>setTimeout(r,250));}
 assert.ok(listo,"el servidor de prueba no arrancó en 60 s"+(serverErr?"\n--- stderr del servidor ---\n"+serverErr.slice(-2000):""));
 await verify(get,(entries,mode)=>call("POST","/api/txns/batch-method",{entries,mode}),(id,body)=>call("PATCH","/api/txns/"+id,body),"HTTP/SQLite");
 await testPreviousUndo(get,id=>call("DELETE","/api/txns/"+id),(entries,mode)=>call("POST","/api/txns/batch-method",{entries,mode}),()=>call("GET","/api/state"),"HTTP/SQLite");
}finally{if(server&&server.exitCode===null){server.kill();await new Promise(r=>server.once("exit",r));}await rm(tmp,{recursive:true,force:true});}

// A duplicate ID elsewhere (including textual aliases) cannot authorize
// mutation of the last row that happened to win the lookup.
for(const duplicateId of [1,"1","01"]){
 const m=fixture();
 const selected=entries(m,[1,2],"ACH");
 m.txns.push({...m.txns[0],id:duplicateId});
 const old=JSON.stringify(m);
 assert.throws(()=>applyBatchMethod(m,selected),/grupo cambió/);
 assert.equal(JSON.stringify(m),old);
}
for(const extra of [{transfer_leg:"in"},{transferLeg:"out"}]){
 const m=fixture();Object.assign(m.txns[0],extra);
 const selected=entries(m,[1,2],"ACH"),old=JSON.stringify(m);
 assert.throws(()=>applyBatchMethod(m,selected),/grupo cambió/);
 assert.equal(JSON.stringify(m),old);
}
console.log("PASS method/note/category batch refuses ambiguous identities and orphan transfer legs");
const invalidCategory=fixture();
invalidCategory.txns.find(t=>t.id===9).amount=1.005;
const invalidCategoryRow=invalidCategory.txns.find(t=>t.id===9);
const beforeInvalidCategory=JSON.stringify(invalidCategory);
assert.throws(()=>applyBatchMethod(invalidCategory,[{id:9,signature:methodSignature(invalidCategoryRow),category:"Comida QA"}],undefined,"category"),/grupo cambió/);
assert.equal(JSON.stringify(invalidCategory),beforeInvalidCategory);
console.log("PASS bulk category cannot recategorize an amount that is not exact cents");

{
 const m=fixture(),shared="a".repeat(32);m.txns[0].creationId=shared;
 m.txns.push({...m.txns[0],id:900,creationId:shared.toUpperCase()});
 const before=JSON.stringify(m),selected=entries(m,[1,2],"ACH");
 assert.throws(()=>applyBatchMethod(m,selected),/grupo cambió/,"immutable duplicate blocks the entire edit");
 assert.equal(JSON.stringify(m),before);
}

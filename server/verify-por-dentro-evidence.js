import assert from "node:assert/strict";
import { estadoSincronizacion, estadoCopias, estadoNotificaciones, estadoRespaldo, estadoDe, estadoCierre, POR_DENTRO } from "../src/herramientas/porDentro.js";
import { leerCopiasPorDentro, leerPushPorDentro, tieneDatosPorDentro } from "../src/herramientas/porDentroContext.js";
import { HISTORY_KEY } from "../src/backupHistory.js";
import { STORAGE_KEY } from "../src/storageSafety.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientModel.js";
import { BORRAR_KEY } from "../src/copiasDb.js";
const now = new Date("2026-12-26T12:00:00");
const sync = {state:"ok", pending:false};
assert.equal(estadoSincronizacion({...sync,lastSync:new Date(now-1000).toISOString()},now).nivel,"ok");
for(const lastSync of [null,"2026-02-30T00:00:00.000Z", new Date(+now+1000).toISOString(), new Date(now-86400001).toISOString()]) assert.equal(estadoSincronizacion({...sync,lastSync},now).nivel,"warn");
assert.equal(estadoRespaldo({hasData:null,now}).nivel,"warn");
const values = new Map();
const storage = {getItem:key=>values.get(key)??null, setItem:()=>{throw Error("writes forbidden")}, removeItem:()=>{throw Error("writes forbidden")}};
const model = {household:{name:"Mi hogar"},settings:{},debts:[{id:1}]};
values.set(STORAGE_KEY,JSON.stringify(model));
assert.equal(tieneDatosPorDentro({},{storage}),true);
const seed=seedToModel(initialData(now));
values.set(STORAGE_KEY,JSON.stringify(seed));
assert.equal(tieneDatosPorDentro({}, {storage}),false);
for(const fixture of [
  {...seed,debts:[{id:5,name:"Deuda ficticia"}]},
  {...seed,savings:[{id:1,name:"Ahorro ficticio"}]},
  {...seed,settings:{...seed.settings,cierrePorDia:[21,21,22,21,21,21,23]}},
  {...seed,settings:{...seed.settings,paycheck:{net:100}}},
  {...seed,household:{...seed.household,name:"Hogar ficticio"}},
  {...seed,categories:[...seed.categories,{id:99,group:"variable",name:"Personalizada"}]},
]){
  values.set(STORAGE_KEY,JSON.stringify(fixture));
  assert.equal(tieneDatosPorDentro({}, {storage}),true);
  assert.equal(estadoRespaldo({hasData:true,lastDownload:null,now}).nivel,"warn");
}
values.set(STORAGE_KEY,"bad");
assert.equal(tieneDatosPorDentro({},{storage}),null);
values.set(HISTORY_KEY,JSON.stringify({copies:[{day:"2026-12-25",model}]}));
const result=await leerCopiasPorDentro({storage,hasDb:()=>true,listDb:async()=>[{day:"2026-12-25"},{day:"2026-12-24"}]});
assert.match(estadoCopias(result,now).texto,/^2 copias/);
assert.equal(estadoCopias([{day:"2026-02-30"},{day:"2026-12-27"}],now).nivel,"warn");
assert.equal((await leerCopiasPorDentro({storage,hasDb:()=>true,listDb:async()=>{ throw Error("offline"); }})).incomplete,true);
values.set(HISTORY_KEY,JSON.stringify({copies:[{day:"2026-12-25",model:seed},null]}));
const partial=await leerCopiasPorDentro({storage,hasDb:()=>true,listDb:async()=>[{day:"2026-12-25"},{day:"2026-12-24"}]});
assert.equal(estadoCopias(partial,now).nivel,"warn");
assert.match(estadoCopias(partial,now).texto,/^2 copias/);
const invalidDate=estadoCopias([{day:"2026-02-30"},{day:"2026-12-27"},null,{day:"2026-12-25"}],now);
assert.match(invalidDate.texto,/^1 copia/);
assert.equal(invalidDate.nivel,"warn");
const interrupted=await leerCopiasPorDentro({storage,hasDb:()=>true,listDb:async()=>{values.set(BORRAR_KEY,"1");return [{day:"2026-12-25"}];}});
assert.deepEqual(interrupted,{copies:[],incomplete:true});
values.delete(BORRAR_KEY);
values.set(BORRAR_KEY,"1");
assert.deepEqual(await leerCopiasPorDentro({storage}),{copies:[],incomplete:true});
const base={soportado:true,permiso:"granted",instalado:true,esIOS:true};
for(const subscription of [null,{}]) {
  const push=await leerPushPorDentro({readPush:()=>base,readOwner:()=>"mock",readSubscription:async()=>subscription});
  assert.equal(push.suscrito,Boolean(subscription)); assert.equal(estadoNotificaciones(push).nivel,subscription?"info":"warn");
}
assert.equal((await leerPushPorDentro({readPush:()=>base,readOwner:()=>"mock",readSubscription:()=>new Promise(()=>{}),timeoutMs:5})).suscrito,null);
assert.equal((await leerPushPorDentro({readPush:()=>base,readOwner:()=>"mock",readSubscription:async()=>{throw Error("unreadable");}})).suscrito,null);
assert.equal(tieneDatosPorDentro({}, {client:false}),null);
assert.equal(tieneDatosPorDentro({debts:{rows:[{}]}},{client:false}),true);
assert.equal(estadoCopias([],now,true).nivel,"warn");
assert.equal(estadoCopias([],now,false).nivel,"info");
let skipCalls=0;
for(const push of [{...base,permiso:"denied"},{...base,instalado:false},{...base,soportado:false}]){
  await leerPushPorDentro({readPush:()=>push,readOwner:()=>"mock",readSubscription:async()=>{skipCalls++;return {}}});
}
await leerPushPorDentro({readPush:()=>base,readOwner:()=>null,readSubscription:async()=>{skipCalls++;return {}}});
assert.equal(skipCalls,0);
let owner="first";
const changedOwner=await leerPushPorDentro({readPush:()=>base,readOwner:()=>owner,readSubscription:async()=>{owner="second";return {};}});
assert.equal(changedOwner.suscrito,null);
assert.equal(estadoCierre({today:"2026-12-25",now,journal:{week:[{date:"2026-12-25",closed:true}]}}),null);
assert.match(estadoCierre({today:"2026-12-26",now,journal:{week:[]}}).texto,/sin confirmar/);
const cierre=POR_DENTRO.find(e=>e.id==="cierre");
assert.equal(estadoDe(cierre,{today:"2026-12-26",now:new Date("2026-12-26T02:00:00"),journal:{week:[{date:"2026-12-25",closed:true}]}}).texto,"Ayer: cerrado");
console.log("PASS evidencia Por dentro (solo datos sintéticos)");

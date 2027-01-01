import {createServer} from "vite";
import {createElement} from "react";
import {renderToString} from "react-dom/server";
import assert from "node:assert/strict";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {compute} from "./finance.js";
const now=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(now)),month=m.months[0].id;
m.txns=[["ingreso",500.01],["fijo",100.02],["variable",50.03],["deuda",200.04],["ahorro",40.05]].map(([section,amount],i)=>({id:i+1,monthId:month,week:4,section,name:"QA "+section,amount,date:"2026-12-24",sortOrder:i}));
const state=compute(m,now);const row=state.annual.rows.find(r=>r.monthId===month);assert.equal(row.spent,350.09);assert.equal(row.flow,109.87);
const server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:"custom"});
try{
 const {default:Anual}=await server.ssrLoadModule("/src/pages/Anual.jsx");
 const html=renderToString(createElement(Anual,{state}));
 const desc=html.match(/<desc[^>]*>([^<]*Gastos:[^<]*)<\/desc>/)?.[1];assert.ok(desc,"real annual LineChart accessible description");
 const spend=desc.slice(desc.indexOf("Gastos:"),desc.indexOf("Flujo neto:"));
 assert.match(spend,/\$350\.09/,"chart matches spent incl debt; savings excluded");
 assert.doesNotMatch(spend,/\$150\.05|\$390\.14/);
 assert.match(desc.slice(desc.indexOf("Flujo neto:")),/\$109\.87/);
 console.log("PASS actual annual chart description matches exact ledger spend and flow");
}finally{await server.close();}

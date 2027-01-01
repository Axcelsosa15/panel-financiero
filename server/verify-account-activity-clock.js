import {createServer} from "vite";
import {createElement} from "react";
import {renderToString} from "react-dom/server";
import assert from "node:assert/strict";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {compute} from "./finance.js";
const now=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(now)),month=m.months[0].id;
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
m.txns=["00:00","12:00","14:30"].map((time,i)=>({id:i+1,monthId:month,week:4,section:"variable",name:"Gasto QA "+i,amount:5+i,date:"2026-12-24",time,accountId:1,sortOrder:i}));
const state=compute(m,now),server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:"custom"});
try {
 const {default:Details}=await server.ssrLoadModule("/src/pages/AccountActivityDetails.jsx");
 const html=renderToString(createElement(Details,{state,accounts:state.accounts.rows}));
 for(const time of ["12:00 AM","12:00 PM","2:30 PM"])assert.match(html,new RegExp(time));
 assert.doesNotMatch(html,/<small>14:30<\/small>/);
 console.log("PASS account activity morning, noon and afternoon AM/PM, date preserved");
}finally{await server.close();}

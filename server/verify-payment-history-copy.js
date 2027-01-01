import {createServer} from "vite";
import {createElement} from "react";
import {renderToString} from "react-dom/server";
import assert from "node:assert/strict";
process.env.VITE_CLIENT_STORE="1";
const server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:"custom"});
try{
 const {default:CycleLog}=await server.ssrLoadModule("/src/CycleLog.jsx");
 const html=renderToString(createElement(CycleLog,{state:{cycleHistory:[],debts:{rows:[]},budget:{fijo:{lines:[]}}},save:()=>{}}));
 assert.match(html,/Ajustes de pagos/);
 assert.match(html,/30 últimos ajustes/);
 assert.match(html,/Se sincronizan si usas la nube/);
 assert.match(html,/Restaurar un respaldo reemplaza el historial/);
 assert.doesNotMatch(html,/solo en este navegador/);
 console.log("PASS accurate concise payment adjustment history");
}finally{await server.close();}

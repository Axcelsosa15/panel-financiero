// Optional Patrimonial presentation only. Canonical IDs and old hashes stay valid.
import { simpleRoute, allSimplePaths } from "../simple/routes.js";
export const IMMERSIVE_PREFIX="/inmersiva";
export const IMMERSIVE_HOME=IMMERSIVE_PREFIX+"/hoy";
export const IMMERSIVE_PURCHASE=IMMERSIVE_PREFIX+"/compra";
export const NATIVE_PATHS=allSimplePaths().filter(path=>!simpleRoute(path)?.legacy);
export function immersiveRoute(route){
  if(route===IMMERSIVE_PURCHASE)return {kind:"purchase",label:"Simular compra",group:"plan",parent:"/cheque"};
  if(typeof route!=="string"||!route.startsWith(IMMERSIVE_PREFIX+"/"))return null;
  const path=route.slice(IMMERSIVE_PREFIX.length);
  if(!NATIVE_PATHS.includes(path))return null;
  const current=simpleRoute(path);
  if(!current)return null;
  const group=current.flow?.id||"herramientas";
  const parent={hoy:"/hoy",plan:"/presupuesto",deudas:"/deudas",metas:"/etapas",herramientas:"/ajustes"}[group]||"/panorama";
  return {kind:path==="/hoy"?"home":"native",path,current,group,parent,label:path==="/hoy"?"Hoy":current.tab?.label||"Más"};
}
export function immersiveHref(href){
  if(typeof href!=="string"||!href.startsWith("#/"))return href;
  const [path,...rest]=href.slice(1).split("#");
  if(immersiveRoute(path))return href;
  const current=simpleRoute(path);
  if(!current)return href; // canonical classic path, unknown link, or external
  const dest=current.legacy||IMMERSIVE_PREFIX+(path==="/"?"/hoy":path);
  return "#"+dest+(rest.length?"#"+rest.join("#"):"");
}
export function immersiveNavDestination(href){
  return href==="/hoy"?IMMERSIVE_HOME:href;
}

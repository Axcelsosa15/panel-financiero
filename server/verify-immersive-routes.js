import assert from "node:assert/strict";
import {allSimplePaths,simpleRoute} from "../src/simple/routes.js";
import {immersiveRoute,immersiveHref,IMMERSIVE_HOME,IMMERSIVE_PREFIX,IMMERSIVE_PURCHASE,NATIVE_PATHS,immersiveNavDestination} from "../src/master/immersiveRoutes.js";
import {FLAT_LINKS,activeNavLabel,linkIsActive} from "../src/navGroups.js";
import {buildCommandItems,dataCommandItem} from "../src/commandItems.js";
for(const route of allSimplePaths()){
  const mapped=immersiveHref("#"+route+"#plan-42");
  const alias=IMMERSIVE_PREFIX+route;
  if(simpleRoute(route).legacy){assert.equal(mapped,"#"+simpleRoute(route).legacy+"#plan-42");}
  else{assert.equal(mapped,"#"+alias+"#plan-42");assert(immersiveRoute(alias));}
  assert.equal(immersiveHref(mapped),mapped);
}
for(const [p] of FLAT_LINKS){if(p!=="/hoy")assert.equal(immersiveNavDestination(p),p)}
assert.equal(immersiveNavDestination("/hoy"),IMMERSIVE_HOME);
assert.equal(immersiveHref("#/plan/mes/41/semana/2#mov-55"),"#/mes/41/semana/2#mov-55");
assert.equal(immersiveHref("#/plan/mes/41/dia/2027-01-22#mov-55"),"#/mes/41/dia/2027-01-22#mov-55");
assert.equal(immersiveHref("#/hoy/cierre"),"#/inmersiva/hoy/cierre");
assert.equal(immersiveHref("#/hoy"),"#"+IMMERSIVE_HOME);
assert.equal(immersiveHref("#/mes/5#mov-9"),"#/mes/5#mov-9");
assert.equal(immersiveHref("https://example.com/#/hoy"),"https://example.com/#/hoy");
assert.equal(immersiveRoute("/inmersiva/no-existe"),null);assert(immersiveRoute(IMMERSIVE_PURCHASE));
assert(linkIsActive("/hoy",IMMERSIVE_HOME));assert(linkIsActive("/presupuesto",IMMERSIVE_PREFIX+"/plan/pendientes"));assert.equal(activeNavLabel(IMMERSIVE_PREFIX+"/hoy/cierre"),"Cierre");
const prior=globalThis.window;globalThis.window={location:{hash:""}};
try{
 const actual=buildCommandItems({}),immersive=buildCommandItems({immersive:true});
 actual.find(x=>x.id==="nav:/hoy").run();assert.equal(window.location.hash,"#/hoy");
 immersive.find(x=>x.id==="nav:/hoy").run();assert.equal(window.location.hash,"#"+IMMERSIVE_HOME);
 immersive.find(x=>x.id==="lienzo:cierre").run();assert.equal(window.location.hash,"#/inmersiva/hoy/cierre");
 immersive.find(x=>x.id==="immersive:purchase").run();assert.equal(window.location.hash,"#"+IMMERSIVE_PURCHASE);
 const plan={kind:"planeado",recordId:17,label:"Idea",classic:"/metas/ideas#plan-17"};dataCommandItem(plan,true).run();assert.equal(window.location.hash,"#/inmersiva/metas/ideas#plan-17");
 dataCommandItem(plan,false).run();assert.equal(window.location.hash,"#/metas/ideas#plan-17");
}finally{if(prior===undefined)delete globalThis.window;else globalThis.window=prior}
console.log("PASS "+allSimplePaths().length+" source routes, "+NATIVE_PATHS.length+" native destinations, classic links/anchors and isolated command palette");

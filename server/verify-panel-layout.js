import assert from "node:assert/strict";
import { PANEL_LAYOUT_PREFIX, GRID_COLUMNS, MAX_MIN_HEIGHT, normalizePanelLayout, migrateLegacyPanorama,
  loadPanelLayout, savePanelLayout, movePanelLayout, patchPanelLayout, setPanelHidden, hiddenPanels } from "../src/panelLayout.js";
const specs = [
  { id: "kpis", span: 12, minSpan: 4 },
  { id: "rooms", span: 6, minSpan: 4 },
  { id: "actions", span: 6, minSpan: 6 },
  { id: "signals", span: 12, minSpan: 4 },
];
const ids = rows => rows.map(row => row.id);
const defaults = normalizePanelLayout(specs, null);
assert.deepEqual(ids(defaults), specs.map(spec=>spec.id));
assert.deepEqual(defaults.map(row=>row.span), [12,6,6,12]);
const corrupt = normalizePanelLayout(specs, [{id:"actions",span:1,start:999,minHeight:-200},{id:"unknown"},{id:"rooms",span:999,start:99,minHeight:99999},{id:"rooms",span:4},{id:"kpis",span:"wrong",start:NaN}]);
assert.deepEqual(ids(corrupt), ["actions","rooms","kpis","signals"]);
assert.deepEqual(corrupt[0], {id:"actions",span:6,start:7,minHeight:0});
assert.deepEqual(corrupt[1], {id:"rooms",span:12,start:1,minHeight:MAX_MIN_HEIGHT});
assert.equal(corrupt[2].span,12);
assert.equal(corrupt[2].start,0);
assert.ok(corrupt.every(row=>row.span+row.start<=GRID_COLUMNS+1));
const moved = movePanelLayout(specs, defaults, "signals", "rooms");
assert.deepEqual(ids(moved), ["kpis","signals","rooms","actions"]);
assert.deepEqual(movePanelLayout(specs, moved,"missing","signals"),moved);
const resized=patchPanelLayout(specs,moved,"rooms",{span:5,start:8,minHeight:360});
assert.deepEqual(resized.find(row=>row.id==="rooms"),{id:"rooms",span:5,start:8,minHeight:360});
assert.equal(defaults[1].span,6);
const clamped=patchPanelLayout(specs,resized,"rooms",{span:10});
assert.equal(clamped.find(row=>row.id==="rooms").start,3);
const legacy = [{id:"signals",width:"third"},{id:"rooms",width:"half"},{id:"kpis",width:"full"}];
assert.deepEqual(migrateLegacyPanorama(legacy).map(row=>row.span),[4,6,12]);
const data=new Map([["panel-financiero-model-v1","unchanged"],["old-panorama",JSON.stringify(legacy)]]);
const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
const migrated=loadPanelLayout("panorama",specs,storage,"old-panorama");
assert.deepEqual(ids(migrated),["signals","rooms","kpis","actions"]);
assert.deepEqual(migrated.map(row=>row.span),[4,6,12,6]);
savePanelLayout("panorama",specs,resized,storage);
assert.deepEqual(loadPanelLayout("panorama",specs,storage,"old-panorama"),resized);
assert.deepEqual(loadPanelLayout("pasivos",specs,storage),defaults);
assert.equal(data.get("panel-financiero-model-v1"),"unchanged");
assert.equal(data.get("old-panorama"),JSON.stringify(legacy));
data.set(PANEL_LAYOUT_PREFIX+"panorama","bad json");
assert.deepEqual(loadPanelLayout("panorama",specs,storage,"old-panorama"),defaults);
const blocked={getItem(){throw Error("Blocked")},setItem(){throw Error("Blocked")}};
assert.deepEqual(loadPanelLayout("panorama",specs,blocked),defaults);
assert.deepEqual(savePanelLayout("panorama",specs,resized,blocked),resized);
// Quitar y agregar paneles (24 dic 2026): quitar solo esconde, nunca borra.
assert.deepEqual(hiddenPanels(defaults), [], "sin preferencias no hay paneles quitados");
assert.ok(defaults.every(row => !("hidden" in row)), "la forma de siempre no cambia");
const sinRooms = setPanelHidden(specs, resized, "rooms", true);
assert.deepEqual(hiddenPanels(sinRooms), ["rooms"]);
assert.deepEqual(ids(sinRooms), ids(resized), "quitar no cambia el orden");
assert.deepEqual(sinRooms.find(row=>row.id==="rooms"), {id:"rooms",span:5,start:8,minHeight:360,hidden:true}, "conserva su tamaño para cuando vuelva");
assert.equal(patchPanelLayout(specs, sinRooms, "rooms", {minHeight:400}).find(row=>row.id==="rooms").hidden, true, "cambiar tamaño no lo vuelve a poner");
assert.deepEqual(movePanelLayout(specs, sinRooms, "signals", "kpis").find(row=>row.id==="rooms").hidden, true);
const deVuelta = setPanelHidden(specs, sinRooms, "rooms", false);
assert.deepEqual(deVuelta, resized, "volver a ponerlo deja todo como estaba");
assert.deepEqual(setPanelHidden(specs, defaults, "missing", true), defaults, "un id que no existe no cambia nada");
assert.equal(normalizePanelLayout(specs, [{id:"rooms",hidden:"yes"}]).find(row=>row.id==="rooms").hidden, undefined, "solo true cuenta como quitado");
const quitadoStorage=new Map();
const quitadoStore={getItem:k=>quitadoStorage.get(k)??null,setItem:(k,v)=>quitadoStorage.set(k,String(v))};
savePanelLayout("mes",specs,sinRooms,quitadoStore);
assert.deepEqual(hiddenPanels(loadPanelLayout("mes",specs,quitadoStore)),["rooms"],"se guarda en este navegador");
assert.deepEqual(hiddenPanels(normalizePanelLayout(specs, null)), [], "restaurar vuelve a poner todos");
console.log("PASS panel layout: constraints, unknown/duplicate IDs, movement, resize, migration, page isolation, persistence and storage failure, hide and add back");

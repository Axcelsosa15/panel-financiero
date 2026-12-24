import assert from "node:assert/strict";
import {createSaveQueue} from "../src/saveQueue.js";
const calls=[],busy=[];const queue=createSaveQueue(value=>busy.push(value));
let release;const first=queue.run(async()=>{calls.push("first begin");await new Promise(r=>release=r);calls.push("first end");return 1;});
const second=queue.run(async()=>{calls.push("second begin");throw Error("QA failure");});
const secondResult=second.catch(e=>e.message);
const third=queue.run(async()=>{calls.push("third begin");return 3;});
await Promise.resolve();assert.deepEqual(calls,["first begin"]);assert.equal(queue.pending(),3);assert.deepEqual(busy,[true]);
release();assert.equal(await first,1);assert.match(await secondResult,/QA failure/);assert.equal(await third,3);
assert.deepEqual(calls,["first begin","first end","second begin","third begin"]);assert.deepEqual(busy,[true,false]);assert.equal(queue.pending(),0);
console.log("PASS save queue: serial actions, busy covers all pending work, rejection does not block later actions");

// La cola corre la acción un instante después del gesto. Para entonces React ya
// devolvió el control a su valor guardado: leer `event.target` dentro de la
// acción guarda lo viejo. El valor se lee en el gesto y entra ya leído.
const {readdirSync,readFileSync}=await import("node:fs");
const tardios=(source)=>{const out=[];for(const m of source.matchAll(/\b\w*save\w*\(\s*(?:async\s*)?\(\)\s*=>/gi)){
  let depth=0,end=source.indexOf("(",m.index);
  do{if(source[end]==="(")depth++;else if(source[end]===")")depth--;end++;}while(depth&&end<source.length);
  if(/\b(?:event|evt|ev|e)\.(?:target|currentTarget)\b/.test(source.slice(m.index,end)))out.push(source.slice(0,m.index).split("\n").length);
}return out;};
assert.deepEqual(tardios("onChange={(e) => save(() => api.x({ v: e.target.value }))}"),[1],"la regla reconoce el patrón");
assert.deepEqual(tardios("onChange={({ target: { value } }) => save(() => api.x({ v: value }))}"),[]);
const malos=readdirSync("src",{recursive:true}).filter(f=>/\.jsx?$/.test(f)).flatMap(f=>tardios(readFileSync(`src/${f}`,"utf8")).map(n=>`src/${f}:${n}`));
assert.deepEqual(malos,[],"estos controles leen el valor tarde y guardarían el anterior");
console.log("PASS save queue: ningún control lee su valor después del gesto");

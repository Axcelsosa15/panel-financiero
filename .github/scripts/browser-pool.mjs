/** Corre las suites de navegador de un shard, varias a la vez.
 *
 * Uso: browser-pool.mjs <cuántas a la vez> <etiqueta>   (una suite por línea en stdin)
 *
 * - Las de `exclusive` (browser-shard-costs.json) miden milisegundos o cuadros:
 *   corren primero y solas, sin otro navegador que les robe CPU.
 * - El resto se reparte de la más larga a la más corta.
 * - Falla cerrado: tras el primer fallo no arranca ninguna más, espera a las que
 *   ya corrían (para conservar su evidencia) y sale con el código de ese fallo.
 * - La salida de cada suite se imprime entera al terminar, nunca mezclada.
 */
import {spawn} from "node:child_process";
import {readFileSync} from "node:fs";
import {exclusiveSuites,suiteWeight} from "./browser-shard-plan.mjs";

const jobs=Number(process.argv[2]),label=process.argv[3]||"";
if(!Number.isSafeInteger(jobs)||jobs<1||jobs>8)throw new Error("Cantidad en paralelo inválida: "+process.argv[2]);
const commands=readFileSync(0,"utf8").split("\n").filter(Boolean);
if(!commands.length)throw new Error("Sin suites que correr");
const exclusive=exclusiveSuites();
const solo=commands.filter(c=>exclusive.has(c));
const shared=commands.filter(c=>!exclusive.has(c)).map((c,i)=>({c,i,w:suiteWeight(c)})).sort((a,b)=>b.w-a.w||a.i-b.i).map(x=>x.c);

let failure=0,done=0;
const run=command=>new Promise(resolve=>{
  const started=Date.now(),out=[];
  const [bin,...args]=command.split(" ");
  const child=spawn(bin,args,{stdio:["ignore","pipe","pipe"]});
  child.stdout.on("data",d=>out.push(d));child.stderr.on("data",d=>out.push(d));
  let spawnError=null;child.on("error",e=>{spawnError=e;});
  child.on("close",(code,signal)=>{
    const status=spawnError?127:code??1;
    process.stdout.write(`\n=== ${label}: ${command} ===\n`+Buffer.concat(out).toString("utf8"));
    if(spawnError)console.log(String(spawnError));
    console.log(`--- ${status===0?"ok":`FALLÓ (${signal||status})`} en ${((Date.now()-started)/1000).toFixed(1)} s`);
    if(status!==0){if(!failure)failure=status;}else done++;
    resolve();
  });
});
const drain=async(queue,width)=>{
  let next=0;
  await Promise.all(Array.from({length:Math.min(width,queue.length)},async()=>{while(!failure&&next<queue.length)await run(queue[next++]);}));
};
await drain(solo,1);
await drain(shared,jobs);
if(!failure&&done!==commands.length){console.error(`Corrieron ${done} de ${commands.length} suites`);failure=1;}
process.exitCode=failure;

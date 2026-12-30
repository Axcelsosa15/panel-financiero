/** Reparto determinista de las suites de navegador entre runners, por duración
 * medida. No omite ninguna. Con BROWSER_JOBS > 1 cada runner corre varias a la
 * vez (browser-pool.mjs); aquí se estima cuánto tardaría y se equilibra eso. */
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const costs=JSON.parse(readFileSync(new URL("./browser-shard-costs.json",import.meta.url),"utf8"));

/** Suites que miden tiempo: nunca comparten runner con otro navegador. */
export const exclusiveSuites=(spec=costs)=>new Set(spec.exclusive||[]);

export function suiteWeight(command,spec=costs){
  if(!Number.isFinite(spec.default_seconds)||spec.default_seconds<=0)throw new Error("Peso por defecto inválido");
  const sample=spec.suites[command];
  if(sample!=null&&(!Array.isArray(sample)||!sample.length||sample.some(x=>!Number.isFinite(x)||x<=0)))throw new Error("Peso de suite inválido: "+command);
  return sample?Math.max(1,Math.round(sample.reduce((a,b)=>a+b,0)/sample.length)):spec.default_seconds;
}

export function planBrowserShards(commands, count, spec=costs, jobs=1) {
  if(!Number.isSafeInteger(count)||count<1||count>commands.length)throw new Error("Cantidad de shards inválida");
  if(!Number.isSafeInteger(jobs)||jobs<1)throw new Error("Cantidad en paralelo inválida");
  const baseline=count===4?spec.runner_tail_seconds:[];
  if(!Array.isArray(baseline)||baseline.some(x=>!Number.isFinite(x)||x<0))throw new Error("Coste de runner inválido");
  const exclusive=exclusiveSuites(spec);
  const shards=Array.from({length:count},(_,i)=>({solo:baseline[i]||0,shared:0,longest:0,size:0}));
  // Las exclusivas van en fila; las demás tardan su suma entre `jobs`, pero
  // nunca menos que la más larga. Compartir CPU las alarga a todas.
  const drag=spec.parallel_slowdown??0;
  if(!Number.isFinite(drag)||drag<0)throw new Error("Freno en paralelo inválido");
  const slow=1+drag*(jobs-1),lane=slow/jobs;
  const seconds=(s)=>s.solo+Math.max(s.longest*slow,s.shared*lane);
  const add=(s,{weight,alone})=>alone?{...s,solo:s.solo+weight,size:s.size+1}:{...s,shared:s.shared+weight,longest:Math.max(s.longest,weight),size:s.size+1};
  const assigned=Array(commands.length);
  const ranked=commands.map((command,index)=>({index,weight:suiteWeight(command,spec),alone:exclusive.has(command)}))
    .sort((a,b)=>b.weight-a.weight||a.index-b.index);
  for(const item of ranked){
    // Primero una suite por runner; después, donde el runner termine antes. Un
    // hueco junto a una suite larga sale gratis: gana el que menos trabajo tiene.
    let shard=0,best=null;
    shards.forEach((s,i)=>{
      const next=add(s,item),rank=[s.size?1:0,seconds(next),next.solo+next.shared*lane];
      const diff=best?rank.map((x,n)=>x-best[n]).find(x=>Math.abs(x)>1e-9):-1;
      if(diff<0){best=rank;shard=i;}
    });
    assigned[item.index]=shard;shards[shard]=add(shards[shard],item);
  }
  return {assigned,loads:shards.map(seconds),sizes:shards.map(s=>s.size)};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const commands=readFileSync(0,"utf8").trimEnd().split("\n").filter(Boolean);
  // Un nombre viejo en `exclusive` dejaría a la suite nueva sin su runner libre.
  for(const name of exclusiveSuites())if(!commands.includes(name))throw new Error("Suite exclusiva que ya no existe: "+name);
  console.log(planBrowserShards(commands,Number(process.argv[2]),costs,Number(process.argv[3]||1)).assigned.join("\n"));
}

/** Deterministic weighted packing of existing browser suites onto the same
 * runners. No test omission or intra-runner parallelism. */
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const costs=JSON.parse(readFileSync(new URL("./browser-shard-costs.json",import.meta.url),"utf8"));

export function planBrowserShards(commands, count, spec=costs) {
  if(!Number.isSafeInteger(count)||count<1||count>commands.length)throw new Error("Cantidad de shards inválida");
  if(!Number.isFinite(spec.default_seconds)||spec.default_seconds<=0)throw new Error("Peso por defecto inválido");
  const baseline=count===4?spec.runner_tail_seconds:[];
  if(!Array.isArray(baseline)||baseline.some(x=>!Number.isFinite(x)||x<0))throw new Error("Coste de runner inválido");
  const loads=Array.from({length:count},(_,i)=>baseline[i]||0),sizes=Array(count).fill(0);
  const assigned=Array(commands.length);
  const ranked=commands.map((command,index)=>{
    const sample=spec.suites[command];
    if(sample!=null&&(!Array.isArray(sample)||!sample.length||sample.some(x=>!Number.isFinite(x)||x<=0)))throw new Error("Peso de suite inválido: "+command);
    const estimate=spec.local_estimates?.[command];
    if(estimate!=null&&(!Number.isFinite(estimate)||estimate<=0))throw new Error("Estimación local inválida: "+command);
    const weight=sample?.length?Math.max(1,Math.round(sample.reduce((a,b)=>a+b,0)/sample.length)):estimate??spec.default_seconds;
    return {index,weight};
  }).sort((a,b)=>b.weight-a.weight||a.index-b.index);
  for(const {index,weight} of ranked){
    // First give each runner at least one suite, then choose the estimated
    // least-loaded runner. Tie-breaking is stable for identical inputs.
    let shard=0;
    for(let i=1;i<count;i++){
      if((sizes[i]===0&&sizes[shard]>0)||
        ((sizes[i]===0)===(sizes[shard]===0)&&(loads[i]<loads[shard]||(loads[i]===loads[shard]&&i<shard)))) shard=i;
    }
    assigned[index]=shard;loads[shard]+=weight;sizes[shard]++;
  }
  return {assigned,loads,sizes};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const commands=readFileSync(0,"utf8").trimEnd().split("\n").filter(Boolean);
  console.log(planBrowserShards(commands,Number(process.argv[2])).assigned.join("\n"));
}

import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {planBrowserShards,exclusiveSuites,suiteWeight} from "../.github/scripts/browser-shard-plan.mjs";
const script=".github/scripts/browser-verify.sh";
const spec=JSON.parse(readFileSync(".github/scripts/browser-shard-costs.json","utf8"));
function plan(count,index){
  const r=spawnSync("bash",[script],{encoding:"utf8",env:{...process.env,BROWSER_SHARD_COUNT:String(count),BROWSER_SHARD_INDEX:String(index),BROWSER_SHARD_PLAN_ONLY:"1",BROWSER_JOBS:"1"}});
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/sin ejecutar/);
  assert.doesNotMatch(r.stdout,/suites en verde/);
  return Array.from(r.stdout.matchAll(/=== Shard \d+\/\d+: (.+) ===/g),m=>m[1]);
}
const whole=plan(1,0);
assert.ok(whole.length>100,"full declared browser suite retained");
assert.equal(whole.filter(cmd => cmd === "node server/verify-dialog-focus-browser.mjs").length, 1, "the editor handoff regression runs exactly once in the normal gate");
for(const count of [2,4,7]){
  const shards=Array.from({length:count},(_,i)=>plan(count,i));
  assert.ok(shards.every(a=>a.length>0));
  assert.deepEqual(shards.flat().sort(),[...whole].sort(),"all declared invocations exactly once including env options");
  const pure=planBrowserShards(whole,count);
  assert.deepEqual(shards,shards.map((_,i)=>whole.filter((_,n)=>pure.assigned[n]===i)),"execution order within a runner preserved");
  assert.deepEqual(pure,planBrowserShards(whole,count),"assignment deterministic");
}
const unseen=planBrowserShards([...whole,"node server/verify-new-suite.mjs"],4);
assert.equal(unseen.assigned.length,whole.length+1);
assert.ok(unseen.assigned.at(-1)>=0&&unseen.assigned.at(-1)<4,"new suites get a default weight and are never omitted");
assert.throws(()=>planBrowserShards(["a"],2));
assert.throws(()=>planBrowserShards(["a"],1,{default_seconds:8,suites:{a:[NaN]}}));
assert.throws(()=>planBrowserShards(["a"],1,{default_seconds:0,suites:{}}));
// Pesos: medidos en CI, y el reparto deja los runners parejos.
assert.ok(whole.filter(cmd=>spec.suites[cmd]).length>=120,"las suites tienen duración medida, no el peso por defecto");
const naive=[...spec.runner_tail_seconds];
whole.forEach((cmd,i)=>{naive[i%4]+=suiteWeight(cmd,spec);});
const serial=planBrowserShards(whole,4);
console.log("segundos estimados por runner, una a la vez: en ronda",naive,"por peso",serial.loads);
assert.ok(Math.max(...serial.loads)<Math.max(...naive),"repartir por peso le gana a repartir en ronda");
assert.ok(Math.max(...serial.loads)-Math.min(...serial.loads)<=15,"runners parejos");
// Varias a la vez: ninguna suite se pierde y el camino crítico baja de verdad.
const JOBS=3,parallel=planBrowserShards(whole,4,spec,JOBS);
console.log(`segundos estimados por runner, ${JOBS} a la vez:`,parallel.loads.map(Math.round));
assert.equal(parallel.assigned.length,whole.length);
assert.ok(parallel.assigned.every(shard=>Number.isInteger(shard)&&shard>=0&&shard<4));
assert.ok(Math.max(...parallel.loads)<Math.max(...serial.loads)*0.75,"tres a la vez acorta el runner más lento");
assert.throws(()=>planBrowserShards(whole,4,spec,0));
const exclusive=exclusiveSuites(spec);
for(const cmd of exclusive)assert.ok(whole.includes(cmd),"suite exclusiva que ya no existe: "+cmd);
// El barrido va en dos mitades: si falta una, la mitad de las páginas no se revisa.
assert.deepEqual(whole.filter(cmd=>cmd.includes("verify-classic-sweep")).map(cmd=>/SWEEP_STRICT=1 SWEEP_PART=(\d)/.exec(cmd)?.[1]),["1","2"],"las dos mitades del barrido, en modo estricto");
for(const name of ["perf","perf-patrimonial"])assert.ok(exclusive.has(`node server/verify-${name}-browser.mjs`),`${name} mide milisegundos: corre sola`);
// Exercise the execution path too: a stand-in node delegates the planner to
// real Node and logs suite invocations. No browser or production data is used.
const temp=mkdtempSync(join(tmpdir(),"pf-shard-check-"));
try{
 const node=join(temp,"node"),trace=join(temp,"trace.txt");
 writeFileSync(node,'#!/bin/bash\nif [[ "$1" == ".github/scripts/browser-shard-plan.mjs" ]]; then exec "$REAL_NODE" "$@"; fi\nprintf "%s\n" "$*" >> "$TRACE_FILE"\nif [[ "$1" == "$FAIL_SUITE" ]]; then exit 37; fi\n',{mode:0o755});
 const commands=plan(4,0);
 const env={...process.env,PATH:temp+":"+process.env.PATH,REAL_NODE:process.execPath,TRACE_FILE:trace,BROWSER_SHARD_COUNT:"4",BROWSER_SHARD_INDEX:"0",BROWSER_SHARD_PLAN_ONLY:"0",BROWSER_JOBS:"1"};
 const actualRun=spawnSync("bash",[script],{encoding:"utf8",env:{...env,FAIL_SUITE:""}});
 assert.equal(actualRun.status,0,actualRun.stderr);
 const args=cmd=>cmd.replace(/^(?:env (?:\w+=\S+ )+)?node /,"");
 assert.deepEqual(readFileSync(trace,"utf8").trim().split("\n"),commands.map(args),"actual execution follows tested plan");
 writeFileSync(trace,"");
 const failAt=commands[2],failed=spawnSync("bash",[script],{encoding:"utf8",env:{...env,FAIL_SUITE:args(failAt).split(" ")[0]}});
 assert.equal(failed.status,37,"failed suite fails closed");
 assert.deepEqual(readFileSync(trace,"utf8").trim().split("\n"),commands.slice(0,3).map(args),"no further suite runs after failure in this runner");
 // Varias a la vez, con el corredor de verdad: un reemplazo de node apunta
 // cuándo entra y sale cada suite.
 writeFileSync(node,`#!/bin/bash
case "$1" in .github/scripts/browser-*.mjs) exec "$REAL_NODE" "$@";; esac
echo "+ $*" >> "$TRACE_FILE"; sleep 0.05; echo "- $*" >> "$TRACE_FILE"
if [[ "$1" == "$FAIL_SUITE" ]]; then echo "motivo del fallo"; exit 37; fi
`,{mode:0o755});
 const runPool=(shard,fail="")=>{
  writeFileSync(trace,"");
  const r=spawnSync("bash",[script],{encoding:"utf8",env:{...env,BROWSER_SHARD_INDEX:String(shard),BROWSER_JOBS:String(JOBS),FAIL_SUITE:fail}});
  return {...r,trace:readFileSync(trace,"utf8").trim().split("\n")};
 };
 const soloArgs=new Set([...exclusive].map(args)),ran=[];let widest=0,soloSeen=0;
 for(let shard=0;shard<4;shard++){
  const r=runPool(shard);assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,/suites en verde/);
  const open=new Set();
  for(const line of r.trace){
   const name=line.slice(2);
   if(line[0]==="-"){open.delete(name);continue;}
   ran.push(name);open.add(name);widest=Math.max(widest,open.size);
   if([...open].some(n=>soloArgs.has(n))){soloSeen++;assert.equal(open.size,1,"una suite que mide tiempo corre sola: "+[...open]);}
  }
 }
 assert.deepEqual(ran.sort(),whole.map(args).sort(),"en paralelo corre cada suite exactamente una vez");
 assert.equal(soloSeen,exclusive.size);assert.equal(widest,JOBS,"nunca más de las pedidas, y sí a la vez");
 // Fallo: sale con ese código, enseña el motivo y no arranca el resto.
 for(const alone of [true,false]){
  const at=whole.findIndex(cmd=>exclusive.has(cmd)===alone&&!cmd.startsWith("env ")),shard=parallel.assigned[at];
  const r=runPool(shard,args(whole[at]));
  assert.equal(r.status,37,"en paralelo también falla cerrado");
  assert.match(r.stdout,/motivo del fallo/);assert.doesNotMatch(r.stdout,/suites en verde/);
  const started=r.trace.filter(line=>line[0]==="+").length;
  assert.equal(r.trace.length,started*2,"las que ya corrían terminan y dejan su evidencia");
  assert.ok(started<parallel.sizes[shard],"tras el fallo no arrancan más suites");
 }
}finally{rmSync(temp,{recursive:true,force:true});}
const invalid=spawnSync("bash",[script],{encoding:"utf8",env:{...process.env,BROWSER_SHARD_COUNT:"4",BROWSER_SHARD_INDEX:"4",BROWSER_SHARD_PLAN_ONLY:"1"}});
assert.notEqual(invalid.status,0);
for(const jobs of ["0","9","x"])assert.notEqual(spawnSync("bash",[script],{env:{...process.env,BROWSER_JOBS:jobs,BROWSER_SHARD_PLAN_ONLY:"1"}}).status,0,"BROWSER_JOBS="+jobs);
console.log("PASS all browser invocations preserved across 1/2/4/7 shards, deterministic, fail-closed; in series and in parallel");

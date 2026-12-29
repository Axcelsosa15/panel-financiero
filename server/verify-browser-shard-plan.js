import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {planBrowserShards} from "../.github/scripts/browser-shard-plan.mjs";
const script=".github/scripts/browser-verify.sh";
const spec=JSON.parse(readFileSync(".github/scripts/browser-shard-costs.json","utf8"));
function plan(count,index){
  const r=spawnSync("bash",[script],{encoding:"utf8",env:{...process.env,BROWSER_SHARD_COUNT:String(count),BROWSER_SHARD_INDEX:String(index),BROWSER_SHARD_PLAN_ONLY:"1"}});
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
assert.throws(()=>planBrowserShards(["a"],1,{default_seconds:8,suites:{},local_estimates:{a:-1}}));
const actual=planBrowserShards(whole,4);
const oldSpec={...spec,local_estimates:{}};
const previous=planBrowserShards(whole,4,oldSpec);
const weightedLoads=assignment=>{const loads=[...spec.runner_tail_seconds];whole.forEach((cmd,i)=>{const values=spec.suites[cmd];loads[assignment[i]]+=values?.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length):spec.local_estimates?.[cmd]??spec.default_seconds;});return loads;};
assert.ok(Math.max(...weightedLoads(actual.assigned))<Math.max(...weightedLoads(previous.assigned)),"new measured weights reduce predicted critical path without removing a suite");
console.log("predicted previous vs rebalanced loads",weightedLoads(previous.assigned),weightedLoads(actual.assigned));
for(let sample=0;sample<spec.sample_run_ids.length;sample++){
 const old=[...spec.runner_tail_seconds],next=[...spec.runner_tail_seconds];
 whole.forEach((cmd,i)=>{
  const w=spec.suites[cmd]?.[sample]??spec.local_estimates?.[cmd]??spec.default_seconds;
  old[i%4]+=w;next[actual.assigned[i]]+=w;
 });
 const gain=Math.max(...old)-Math.max(...next);
 assert.ok(gain>15,"measured sample should justify weighted scheduling");
 console.log("estimated seconds, historical sample plus measured local estimates",sample+1,"old",old,"balanced",next,"critical path saved",gain);
}
// Exercise the execution path too: a stand-in node delegates the planner to
// real Node and logs suite invocations. No browser or production data is used.
const temp=mkdtempSync(join(tmpdir(),"pf-shard-check-"));
try{
 const node=join(temp,"node"),trace=join(temp,"trace.txt");
 writeFileSync(node,'#!/bin/bash\nif [[ "$1" == ".github/scripts/browser-shard-plan.mjs" ]]; then exec "$REAL_NODE" "$@"; fi\nprintf "%s\n" "$*" >> "$TRACE_FILE"\nif [[ "$1" == "$FAIL_SUITE" ]]; then exit 37; fi\n',{mode:0o755});
 const commands=plan(4,0);
 const env={...process.env,PATH:temp+":"+process.env.PATH,REAL_NODE:process.execPath,TRACE_FILE:trace,BROWSER_SHARD_COUNT:"4",BROWSER_SHARD_INDEX:"0",BROWSER_SHARD_PLAN_ONLY:"0"};
 const actualRun=spawnSync("bash",[script],{encoding:"utf8",env:{...env,FAIL_SUITE:""}});
 assert.equal(actualRun.status,0,actualRun.stderr);
 const args=cmd=>cmd.replace(/^(?:env [^ ]+ )?node /,"");
 assert.deepEqual(readFileSync(trace,"utf8").trim().split("\n"),commands.map(args),"actual execution follows tested plan");
 writeFileSync(trace,"");
 const failAt=commands[2],failed=spawnSync("bash",[script],{encoding:"utf8",env:{...env,FAIL_SUITE:args(failAt).split(" ")[0]}});
 assert.equal(failed.status,37,"failed suite fails closed");
 assert.deepEqual(readFileSync(trace,"utf8").trim().split("\n"),commands.slice(0,3).map(args),"no further suite runs after failure in this runner");
}finally{rmSync(temp,{recursive:true,force:true});}
const invalid=spawnSync("bash",[script],{encoding:"utf8",env:{...process.env,BROWSER_SHARD_COUNT:"4",BROWSER_SHARD_INDEX:"4",BROWSER_SHARD_PLAN_ONLY:"1"}});
assert.notEqual(invalid.status,0);
console.log("PASS all browser invocations preserved across 1/2/4/7 shards, deterministic, fail-closed; no extra runners");

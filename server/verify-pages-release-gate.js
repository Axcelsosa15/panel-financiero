/** Exercise the actual release script, no network, GitHub API or deployment. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root=new URL("../",import.meta.url);
const dir=mkdtempSync(join(tmpdir(),"panel-release-gate-"));
const output=join(dir,"github-output");
const A="a".repeat(40),B="b".repeat(40);
let tested=0;
function run(overrides,{mode="candidate",success=true,expect={}}={}){
  writeFileSync(output,"");
  const env={...process.env,EVENT_NAME:"workflow_run",RUN_EVENT:"push",CONCLUSION:"success",
    HEAD_SHA:A,SHA:A,REF:"refs/heads/main",TIP_SHA:A,CANDIDATE_SHA:A,GITHUB_OUTPUT:output,...overrides};
  const r=spawnSync("bash",[".github/scripts/pages-release-gate.sh",mode],{cwd:root,env,encoding:"utf8"});
  assert.equal(r.status===0,success, r.stderr);
  const actual=Object.fromEntries(readFileSync(output,"utf8").trim().split("\n").filter(Boolean).map(line=>line.split("=")));
  assert.deepEqual(actual,expect);
  tested++;
}
try {
  run({}, {expect:{sha:A,manual:"false",publish:"true"}});
  run({TIP_SHA:B},{expect:{sha:A,manual:"false",publish:"false"}});
  for(const conclusion of ["failure","cancelled","neutral","skipped",""]){
    run({CONCLUSION:conclusion},{success:false});run({CONCLUSION:conclusion,TIP_SHA:B},{success:false});
  }
  run({RUN_EVENT:"pull_request"},{success:false});
  run({HEAD_SHA:""},{success:false});run({TIP_SHA:""},{success:false});
  run({EVENT_NAME:"workflow_dispatch"},{expect:{sha:A,manual:"true",publish:"true"}});
  run({EVENT_NAME:"workflow_dispatch",TIP_SHA:B},{expect:{sha:A,manual:"true",publish:"false"}});
  run({EVENT_NAME:"workflow_dispatch",REF:"refs/heads/feature"},{success:false});
  run({EVENT_NAME:"workflow_dispatch",SHA:""},{success:false});
  run({EVENT_NAME:"unsupported"},{success:false});
  run({}, {mode:"tip",expect:{skip:"false"}});
  run({TIP_SHA:B},{mode:"tip",expect:{skip:"true"}});
  run({CANDIDATE_SHA:""},{mode:"tip",success:false});
  run({TIP_SHA:""},{mode:"tip",success:false});
  const workflow=readFileSync(new URL("../.github/workflows/pages.yml",import.meta.url),"utf8");
  assert.match(workflow,/concurrency:[\s\S]*?group: pages[\s\S]*?cancel-in-progress: false[\s\S]*?queue: max/);
  assert.match(workflow,/publish: \$\{\{ steps\.pick\.outputs\.publish \}\}/);
  assert.match(workflow,/build:\s*\n\s*needs: gate[\s\S]*?if: needs\.gate\.outputs\.publish == 'true'/);
  assert.match(workflow,/TIP_SHA=.*pages-release-gate\.sh candidate/);
  assert.match(workflow,/git fetch --no-tags origin \+refs\/heads\/main:refs\/remotes\/origin\/main/);
  assert.match(workflow,/TIP_SHA=.*pages-release-gate\.sh tip/);
  assert.match(workflow,/if: steps\.tip\.outputs\.skip == 'false'\s*\n\s*uses: actions\/deploy-pages/);
  assert.match(workflow,/Verify before a manual publish[\s\S]*?bash \.github\/scripts\/browser-verify\.sh/);
  assert.match(workflow,/Verify before a manual publish[\s\S]*?UPDATE_FORCE=1 bash \.github\/scripts\/verify-update-upgrade\.sh/);
  assert.match(workflow,/Verify before a manual publish[\s\S]*?SAVE_ORDER_DIFF_BASE="" npm run test:save-order/);
  console.log(`PASS Pages release: ${tested} exact script scenarios; stale build skipped, current check mandatory, manual final-tip guard, invalid event fails closed`);
}finally{rmSync(dir,{recursive:true,force:true});}

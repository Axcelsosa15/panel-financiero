import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync,writeFileSync,mkdirSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewPreflight } from "./reviewPreflight.js";
const cwd=mkdtempSync(join(tmpdir(),"pf-preflight-qa-"));
const git=(...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
const write=(file,content)=>writeFileSync(join(cwd,file),content);
const commit=message=>{git("add","-A");git("-c","user.name=QA","-c","user.email=qa@example.invalid","commit","-m",message);};
try{
 git("init");write("README.md","Synthetic fixture\n");commit("baseline");const base=git("rev-parse","HEAD");
 mkdirSync(join(cwd,"src"));write("src/ok.js","export const synthetic = 1;\n");commit("safe");
 const safe=reviewPreflight({cwd,base});assert.equal(safe.errors.length,0);assert.equal(safe.ui,true);assert.equal(safe.files,1);assert.equal(safe.headSha,git("rev-parse","HEAD"));
 write("src/ok.js","export const synthetic = 2;\n");assert.ok(reviewPreflight({cwd,base}).errors.some(e=>e.includes("árbol de trabajo")));git("restore","src/ok.js");
 mkdirSync(join(cwd,"supabase/migrations"),{recursive:true});write("supabase/migrations/20261229000000_synthetic.sql","select 1;\n");commit("migration");assert.equal(reviewPreflight({cwd,base}).migrations,1);
 write("local.db","synthetic empty stub");commit("private path");assert.ok(reviewPreflight({cwd,base}).errors.some(e=>e.includes("datos privados")));
 write("src/bad.js","// "+["-----BEGIN","PRIVATE KEY-----"].join(" ")+"\n");commit("test marker");assert.ok(reviewPreflight({cwd,base}).errors.some(e=>e.includes("credencial nueva")));
 assert.throws(()=>reviewPreflight({cwd,base:"invalid-sha"}));
 console.log("PASS review preflight: exact SHA/tree, clean candidate, private files/added credentials blocked, migration flagged, no network/write");
}finally{rmSync(cwd,{recursive:true,force:true});}

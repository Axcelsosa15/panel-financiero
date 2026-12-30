/** Cheap, read-only review fence. It never pushes, merges, deploys or grants
 * migration approval; full verify/backend and human review remain mandatory. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const git=(cwd,args)=>execFileSync("git",args,{cwd,encoding:"utf8",maxBuffer:32*1024*1024,stdio:["ignore","pipe","pipe"]}).trimEnd();
const privatePath=path=>/(?:^|\/)(?:data|backups?)(?:\/|$)|(?:^|\/)\.env(?:$|\.(?!example$))|\.(?:sqlite3?|db|pgp|pem|key)(?:$|-wal$|-shm$)/i.test(path);
// High-confidence credential formats only; do not echo the matching line.
const sensitiveLine=line=>/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|sk_live_[A-Za-z0-9]{20,}|sb_secret_[A-Za-z0-9_-]{20,})\b/.test(line);
export function reviewPreflight({cwd=process.cwd(),base="origin/main",head="HEAD",requireClean=true}={}){
 const errors=[];
 const resolve=ref=>git(cwd,["rev-parse","--verify",ref+"^{commit}"]);
 const baseSha=resolve(base),headSha=resolve(head),tree=git(cwd,["rev-parse",headSha+"^{tree}"]);
 if(requireClean&&(git(cwd,["status","--porcelain","--untracked-files=normal"])||headSha!==resolve("HEAD")))errors.push("El árbol de trabajo no corresponde exactamente al candidato confirmado.");
 const range=baseSha+"..."+headSha;
 const paths=git(cwd,["diff","--name-only","-z",range]).split("\0").filter(Boolean);
 try{git(cwd,["diff","--check",range]);}catch{errors.push("El diff contiene errores de espacios o marcadores de conflicto.");}
 if(paths.some(privatePath))errors.push("El cambio incluye una ruta de datos privados, respaldo o credencial; revísala localmente antes de publicar.");
 const patch=git(cwd,["diff","--no-ext-diff","--no-textconv","--unified=0",range]);
 if(patch.split("\n").some(line=>line.startsWith("+")&&!line.startsWith("+++")&&sensitiveLine(line.slice(1))))errors.push("Posible credencial nueva; no se imprimió su contenido.");
 const migrations=paths.filter(path=>path.startsWith("supabase/migrations/")).length;
 const backend=paths.some(path=>/^(?:supabase\/|server\/|src\/sync\/)/.test(path));
 const ui=paths.some(path=>/^(?:src\/|public\/|vite\.config\.)/.test(path));
 const ci=paths.some(path=>/^\.github\/|^package(?:-lock)?\.json$/.test(path));
 return {baseSha,headSha,tree,files:paths.length,backend,ui,ci,migrations,errors};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 const arg=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
 try{
  const result=reviewPreflight({base:arg("--base","origin/main"),head:arg("--head","HEAD")});
  console.log(JSON.stringify(result,null,2));
  if(result.migrations)console.log("Migración detectada: requiere backend verde y aprobación expresa antes de merge.");
  if(result.errors.length)process.exitCode=1;
  else console.log("Preflight PASS. No reemplaza verify/backend ni revisión del SHA exacto.");
 }catch(error){console.error("Preflight no pudo confirmar el candidato:",error.message);process.exitCode=1;}
}

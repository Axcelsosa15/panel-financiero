/**
 * Guardia de registro: ninguna suite `verify-*` puede existir sin correr
 * en algún sitio. Antes de esta guardia, cinco suites unitarias
 * (liquidez, movimientos, deudas-detalle, proximos-detalle, ayuda) vivían en
 * `server/` sin estar en `run-verify.js`, ni en `package.json`, ni en
 * ningún workflow: existían, pero no protegían nada.
 *
 * Una suite cuenta como registrada si su nombre aparece en alguno de los
 * textos que la pueden correr: la lista de `run-verify.js`, los scripts
 * de `package.json`, los scripts de `.github/scripts/` o los workflows
 * de `.github/workflows/`. Las únicas excepciones permitidas son las de
 * la lista de abajo, cada una con su motivo escrito; una suite nueva
 * que no corra en ningún sitio hace fallar esta prueba a propósito.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const serverDir = path.join(root, "server");

const EXCEPCIONES = {
  // Ayudantes que las suites importan; no son suites.
  "verify-check.js": "fábrica de `check` que importan las suites",
  "verify-perf-model.mjs": "modelo compartido de las suites de rendimiento",
  // QA opt-in: pesadas o con requisitos locales; se corren a mano con QA_*.
  "verify-amortization-generated.js": "QA opt-in (QA_AMORTIZATION_SEEDS)",
  "verify-year-workflow.js": "QA opt-in (QA_HOUSEHOLDS)",
  "verify-household-lifecycle-scale.js": "QA opt-in (QA_SCALE_WEEKS)",
  "verify-http-year-parity.js": "QA opt-in (QA_HTTP_PARITY_PORT)",
  "verify-old-main-backup-browserless.js": "QA opt-in (QA_OLD_ROOT, pide un checkout anterior)",
  "verify-three-device-generated.js": "QA opt-in (QA_THREE_DEVICE_SEEDS)",
  // De navegador con montaje especial: se corren a mano, no en el CI.
  "verify-real-upgrade-browser.mjs": "manual: pide QA_OLD_DIST y QA_NEW_DIST, dos builds compilados",
  "verify-http-ui-workflow.mjs": "manual: pide un build en modo servidor en una copia aislada",
  "verify-reconciliation-batch-node-browser.mjs": "manual: se corre tras el build en modo Node, contra SQLite temporal",
};

function textosRunner() {
  const textos = [];
  const fijos = [
    "server/run-verify.js",
    "package.json",
    ".github/scripts/browser-verify.sh",
    ".github/scripts/patrimonial-release.sh",
    ".github/scripts/verify-update-upgrade.sh",
    ".github/scripts/verify-save-order.sh",
  ];
  for (const rel of fijos) {
    const full = path.join(root, rel);
    if (existsSync(full)) textos.push(readFileSync(full, "utf8"));
  }
  const workflowsDir = path.join(root, ".github", "workflows");
  for (const name of readdirSync(workflowsDir)) {
    if (name.endsWith(".yml") || name.endsWith(".yaml")) {
      textos.push(readFileSync(path.join(workflowsDir, name), "utf8"));
    }
  }
  return textos.join("\n");
}

/**
 * `patrimonial-release.sh` nombra parte de sus suites construyéndolas en
 * un bucle (`verify-${test}-browser.mjs`): esos nombres no aparecen
 * literales en ningún texto, así que se sintetizan desde su lista.
 */
function nombresDelBuclePatrimonial() {
  const full = path.join(root, ".github", "scripts", "patrimonial-release.sh");
  if (!existsSync(full)) return [];
  const texto = readFileSync(full, "utf8");
  const bucle = /for test in ([^;]+); do/.exec(texto);
  if (!bucle) return [];
  return bucle[1].split(/\s+/).filter(Boolean).map((token) => `verify-${token}-browser.mjs`);
}

const runners = textosRunner();
const registradas = new Set(nombresDelBuclePatrimonial());
const archivos = readdirSync(serverDir).filter((name) => /^verify-.+\.(js|mjs)$/.test(name));
assert.ok(archivos.length > 100, "se esperaban muchas suites en server/");

const huerfanas = archivos.filter(
  (name) => !(name in EXCEPCIONES) && !registradas.has(name) && !runners.includes(name),
);
assert.deepEqual(
  huerfanas,
  [],
  `Suites que existen pero no corren en ningún runner: ${huerfanas.join(", ")}. ` +
    "Regístralas donde corresponda o anótalas en EXCEPCIONES con su motivo.",
);

// Las suites de integridad de datos no pueden estar registradas solamente
// en package.json, comentarios o un gate manual (PF-AUDIT-035). Exigimos
// una invocación real en el runner rutinario, exactamente una vez. Otros
// barridos pesados conservan su carácter manual y cobertura.
const requiredBrowser = ["storage-quota", "multitab", "capture-atomicity", "inline-retry", "focus-draft-race", "cross-product"]
  .map(name => `server/verify-${name}-browser.mjs`);
const browserRunner = readFileSync(path.join(root, ".github/scripts/browser-verify.sh"), "utf8");
const routineBrowser = [...browserRunner.matchAll(/^suite\s+node\s+(server\/verify-[\w-]+\.mjs)\s*$/gm)].map(m => m[1]);
const missingBrowser = requiredBrowser.filter(name => routineBrowser.filter(n => n === name).length !== 1);
assert.deepEqual(missingBrowser, [], "Suites críticas de navegador sin una ejecución explícita en CI: " + missingBrowser.join(", "));
const unitRunner = readFileSync(path.join(root, "server/run-verify.js"), "utf8");
const routineUnit = [...unitRunner.matchAll(/^\s*"(server\/verify-[\w-]+\.js)",\s*$/gm)].map(m => m[1]);
const missingUnit = ["server/verify-client.js", "server/verify-import-client.js"]
  .filter(name => routineUnit.filter(n => n === name).length !== 1);
assert.deepEqual(missingUnit, [], "Suites críticas cliente/importación sin una ejecución explícita en CI: " + missingUnit.join(", "));

// Y al revés: todo lo que la lista de run-verify nombra tiene que existir.
const lista = readFileSync(path.join(serverDir, "run-verify.js"), "utf8");
const nombradas = [...lista.matchAll(/"(server\/verify-[^"]+)"/g)].map((m) => m[1]);
assert.ok(nombradas.length > 100, "la lista de run-verify debería nombrar muchas suites");
const fantasma = nombradas.filter((rel) => !existsSync(path.join(root, rel)));
assert.deepEqual(fantasma, [], `Suites nombradas en run-verify.js que no existen: ${fantasma.join(", ")}`);

console.log(`PASS suites registradas (${archivos.length} archivos verify-*, ${nombradas.length} en run-verify)`);

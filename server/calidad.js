/**
 * Linter y tipos que comparan con main (nivel 5, mantenimiento).
 *
 * ESLint y TypeScript (sobre el JavaScript de src/ y server/) corren dos veces:
 * en el código de este PR y en el de su base (main). Falla solo si un archivo
 * tiene MÁS problemas de una regla que en la base. Así:
 *  - lo viejo no frena a nadie, y no hace falta una lista que se quede atrás
 *    cuando otros PRs se unen;
 *  - lo nuevo de este PR sí frena, aunque esté en un archivo que ya tenía
 *    problemas.
 *
 *   npm run lint        solo ESLint
 *   npm run typecheck   solo TypeScript
 *   npm run calidad     los dos
 *
 * La base es CALIDAD_BASE si está, si no origin/<GITHUB_BASE_REF> (CI) o
 * origin/main, siempre en su punto común con HEAD (merge-base). Se revisa el
 * árbol de trabajo tal como está, con cambios sin guardar incluidos.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requerir = createRequire(import.meta.url);
const MAX_BUFFER = 64 * 1024 * 1024;

/** Salida de `eslint -f json` → { "archivo|regla": [mensajes] } con rutas relativas a `dir`. */
export function contarEslint(json, dir) {
  const cuenta = {};
  for (const archivo of JSON.parse(json || "[]")) {
    const rel = path.relative(dir, archivo.filePath).split(path.sep).join("/");
    for (const m of archivo.messages || []) {
      if (m.severity !== 2) continue;
      const clave = `${rel}|${m.ruleId || "parse"}`;
      (cuenta[clave] ||= []).push(`${rel}:${m.line} ${m.ruleId || "parse"} ${m.message}`);
    }
  }
  return cuenta;
}

/** «src/a.js(3,5): error TS2339: …» → { "src/a.js|TS2339": [mensajes] } */
export function contarTsc(salida) {
  const cuenta = {};
  // Un error sin archivo (configuración, tipos que faltan) quiere decir que tsc no
  // revisó nada: contar cero sería decir «todo bien» sin haber mirado.
  const roto = String(salida).split("\n").find((linea) => /^error TS\d+:/.test(linea.trim()));
  if (roto) throw new Error(`TypeScript no pudo revisar el código: ${roto.trim()}`);
  for (const linea of String(salida).split("\n")) {
    const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(linea.trim());
    if (!m) continue;
    const archivo = m[1].split(path.sep).join("/");
    (cuenta[`${archivo}|${m[3]}`] ||= []).push(`${archivo}:${m[2]} ${m[3]} ${m[4]}`);
  }
  return cuenta;
}

/** Qué subió respecto de la base (falla) y cuánto había en total en cada lado. */
export function comparar(ahora, base) {
  const nuevos = [];
  for (const [clave, problemas] of Object.entries(ahora)) {
    const antes = base[clave]?.length ?? 0;
    if (problemas.length > antes) {
      const [archivo, regla] = clave.split("|");
      nuevos.push({ archivo, regla, antes, ahora: problemas.length, problemas });
    }
  }
  const total = (c) => Object.values(c).reduce((s, p) => s + p.length, 0);
  return { nuevos, totalAhora: total(ahora), totalBase: total(base) };
}

function correr(args, cwd) {
  try {
    return execFileSync(process.execPath, args, { cwd, encoding: "utf8", maxBuffer: MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    // ESLint sale con 1 y tsc con 2 cuando encuentran problemas: eso es lo que se cuenta.
    if (typeof error.stdout === "string" && error.stdout.length) return error.stdout;
    throw error;
  }
}

const herramientas = {
  lint: {
    nombre: "ESLint",
    contar: (dir) => contarEslint(correr([path.join(raiz, "node_modules", "eslint", "bin", "eslint.js"), ".", "-f", "json", "--no-warn-ignored"], dir), dir),
  },
  tipos: {
    nombre: "TypeScript",
    contar: (dir) => contarTsc(correr([requerir.resolve("typescript/bin/tsc"), "-p", "tsconfig.check.json", "--pretty", "false"], dir)),
  },
};

function git(args) {
  return execFileSync("git", args, { cwd: raiz, encoding: "utf8" }).trim();
}

function refBase() {
  if (process.env.CALIDAD_BASE) return process.env.CALIDAD_BASE;
  const rama = process.env.GITHUB_BASE_REF || "main";
  return git(["merge-base", "HEAD", `origin/${rama}`]);
}

/** Copia de la base en una carpeta aparte, con la misma configuración y node_modules que HEAD. */
function prepararBase(ref) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "calidad-base-"));
  git(["worktree", "add", "--detach", "--force", dir, ref]);
  for (const archivo of ["eslint.config.js", "tsconfig.check.json"]) cpSync(path.join(raiz, archivo), path.join(dir, archivo));
  if (!existsSync(path.join(dir, "node_modules"))) symlinkSync(path.join(raiz, "node_modules"), path.join(dir, "node_modules"), "dir");
  return dir;
}

function limpiarBase(dir) {
  try { git(["worktree", "remove", "--force", dir]); } catch { rmSync(dir, { recursive: true, force: true }); }
}

const esScript = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esScript) {
  const pedido = process.argv[2];
  const usar = pedido ? [pedido] : ["lint", "tipos"];
  if (!usar.every((h) => herramientas[h])) {
    console.error("Uso: node server/calidad.js [lint|tipos]");
    process.exit(2);
  }
  const ref = refBase();
  const dirBase = prepararBase(ref);
  let falla = false;
  try {
    for (const h of usar) {
      const { nombre, contar } = herramientas[h];
      const { nuevos, totalAhora, totalBase } = comparar(contar(raiz), contar(dirBase));
      if (nuevos.length) {
        falla = true;
        for (const n of nuevos) {
          console.error(`\nERROR ${nombre} ${n.archivo} (${n.regla}): ${n.antes} → ${n.ahora}`);
          for (const p of n.problemas) console.error(`  ${p}`);
        }
        console.error(`\n${nombre}: este cambio agrega problemas que la base ${ref.slice(0, 7)} no tenía. Arréglalos.`);
      } else {
        console.log(`PASS ${nombre}: ${totalAhora} problemas viejos (base ${ref.slice(0, 7)}: ${totalBase}), ninguno nuevo`);
      }
    }
  } finally {
    limpiarBase(dirBase);
  }
  if (falla) process.exit(1);
}

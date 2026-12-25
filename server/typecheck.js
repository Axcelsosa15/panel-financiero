/**
 * Chequeo de tipos con trinquete (nivel 5, mantenimiento).
 *
 * TypeScript revisa el JavaScript de src/ y server/ (sin las pruebas) con
 * `tsconfig.check.json`. El 25 dic 2026 había errores viejos en 46 archivos;
 * quedaron contados en `server/typecheck-base.json`. Esto falla solo si un
 * archivo tiene MÁS errores que su línea base, o si uno limpio gana alguno.
 *
 *   npm run typecheck          revisar (lo corre verify)
 *   npm run typecheck:base     reescribir la línea base, SOLO después de
 *                              arreglar errores (nunca para tapar uno nuevo)
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseRuta = path.join(raiz, "server", "typecheck-base.json");
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

/** «src/a.js(3,5): error TS2339: …» → { "src/a.js": [líneas] } */
export function contarErrores(salida) {
  const porArchivo = {};
  for (const linea of String(salida).split("\n")) {
    const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(linea.trim());
    if (!m) continue;
    const archivo = m[1].split(path.sep).join("/");
    (porArchivo[archivo] ||= []).push(`${m[1]}:${m[2]} ${m[3]} ${m[4]}`);
  }
  return porArchivo;
}

/** Compara con la línea base: qué subió (falla) y qué bajó (aviso). */
export function comparar(porArchivo, base) {
  const subio = [];
  const bajo = [];
  for (const [archivo, errores] of Object.entries(porArchivo)) {
    const antes = base[archivo] ?? 0;
    if (errores.length > antes) subio.push({ archivo, antes, ahora: errores.length, errores });
  }
  for (const [archivo, antes] of Object.entries(base)) {
    const ahora = porArchivo[archivo]?.length ?? 0;
    if (ahora < antes) bajo.push({ archivo, antes, ahora });
  }
  return { subio, bajo };
}

function correrTsc() {
  try {
    return execFileSync(process.execPath, [tsc, "-p", "tsconfig.check.json", "--pretty", "false"], { cwd: raiz, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  } catch (error) {
    // tsc sale con 2 cuando hay errores de tipo: eso es lo que se cuenta.
    if (typeof error.stdout === "string" && error.stdout.includes("error TS")) return error.stdout;
    throw error;
  }
}

const esScript = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esScript) {
  const porArchivo = contarErrores(correrTsc());
  if (process.argv.includes("--base")) {
    const base = Object.fromEntries(Object.entries(porArchivo).sort(([a], [b]) => a.localeCompare(b)).map(([a, e]) => [a, e.length]));
    writeFileSync(baseRuta, `${JSON.stringify(base, null, 2)}\n`);
    console.log(`Línea base: ${Object.values(base).reduce((s, n) => s + n, 0)} errores en ${Object.keys(base).length} archivos.`);
  } else {
    const base = JSON.parse(readFileSync(baseRuta, "utf8"));
    const { subio, bajo } = comparar(porArchivo, base);
    for (const { archivo, antes, ahora } of bajo) console.log(`bajó  ${archivo}: ${antes} → ${ahora}. Corre «npm run typecheck:base» para fijarlo.`);
    if (subio.length) {
      for (const { archivo, antes, ahora, errores } of subio) {
        console.error(`\nERROR ${archivo}: ${antes} → ${ahora} errores de tipo`);
        for (const e of errores) console.error(`  ${e}`);
      }
      console.error("\nHay errores de tipo nuevos. Arréglalos: no subas la línea base para taparlos.");
      process.exit(1);
    }
    const total = Object.values(porArchivo).reduce((s, e) => s + e.length, 0);
    console.log(`PASS typecheck (${total} errores viejos en la línea base, ninguno nuevo)`);
  }
}

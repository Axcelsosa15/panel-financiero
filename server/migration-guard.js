/**
 * Guardia de migraciones (TD1 de TECH_DEBT.md, nivel 4 de madurez).
 *
 * El proyecto de Supabase está ligado a GitHub: cada migración que llega a
 * `main` se aplica sola a la base REAL. Esta guardia corre en cada PR
 * (.github/workflows/migration-guard.yml) y:
 *
 *  - pasa sin más si el PR no trae nada en supabase/migrations/;
 *  - falla si cambia, borra o renombra una migración que ya está en main
 *    (esa ya se aplicó: se corrige con una nueva);
 *  - falla si el nombre no es AAAAMMDDHHMMSS_nombre.sql o si la fecha no es
 *    posterior a la última de main (fuera de orden, Supabase la salta o falla);
 *  - falla si la migración borra cosas (DROP TABLE/SCHEMA/COLUMN, TRUNCATE,
 *    DELETE sin WHERE, ALTER … TYPE) y no tiene la etiqueta
 *    «migracion-destructiva-ok»;
 *  - falla mientras el PR no tenga la etiqueta «migracion-aprobada».
 *
 * La etiqueta se pone solo cuando Axcel dice que sí en palabras. Con el check
 * obligatorio en main, ningún PR con migración se une sin ese paso.
 *
 * Uso en CI: node server/migration-guard.js  (lee BASE_SHA, HEAD_SHA, LABELS)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const DIR = "supabase/migrations/";
export const APROBADA = "migracion-aprobada";
export const DESTRUCTIVA_OK = "migracion-destructiva-ok";
const NOMBRE = /^supabase\/migrations\/(\d{14})_[a-z0-9_]+\.sql$/;

/**
 * Quita comentarios SQL y vacía el texto entre comillas simples, para no
 * marcar un DROP que solo está en una nota o en un texto, y para que un `--`
 * dentro de un texto no esconda la sentencia que sigue. El cuerpo entre
 * $$ … $$ (funciones) se queda: es código que se ejecuta.
 */
export function soloCodigo(sql) {
  let out = "";
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "-" && next === "-") {
      while (i < n && sql[i] !== "\n") i += 1;
      out += " ";
    } else if (c === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      out += " ";
    } else if (c === "'") {
      i += 1;
      while (i < n) {
        if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; }
        if (sql[i] === "'") { i += 1; break; }
        i += 1;
      }
      out += "''";
    } else if (c === "$") {
      const tag = /^\$[a-zA-Z_]*\$/.exec(sql.slice(i));
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length);
        const stop = end === -1 ? n : end;
        // El cuerpo se analiza como código, sin las marcas $$.
        out += ` ${soloCodigo(sql.slice(i + tag[0].length, stop))} `;
        i = end === -1 ? n : end + tag[0].length;
      } else {
        out += c;
        i += 1;
      }
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/** Sentencias que borran datos o estructura. Devuelve textos cortos. */
export function sentenciasDestructivas(sql) {
  const found = [];
  for (const raw of soloCodigo(sql).split(";")) {
    const s = raw.replace(/\s+/g, " ").trim();
    if (!s) continue;
    const corto = s.length > 90 ? `${s.slice(0, 87)}…` : s;
    if (/\bdrop\s+(table|schema|materialized\s+view)\b/i.test(s)) found.push(corto);
    else if (/\balter\s+table\b[\s\S]*\bdrop\s+(column\b|(?!constraint\b|policy\b|default\b|not\b|trigger\b|index\b|identity\b|expression\b)(?:"|[a-z_]))/i.test(s)) found.push(corto);
    else if (/\btruncate\b/i.test(s)) found.push(corto);
    else if (/\bdelete\s+from\b/i.test(s) && !/\bwhere\b/i.test(s)) found.push(corto);
    else if (/\balter\s+table\b[\s\S]*\balter\s+(column\s+)?(?:"[^"]+"|[a-z_][a-z0-9_$]*)\s+(set\s+data\s+)?type\b/i.test(s)) found.push(corto);
  }
  return found;
}

/**
 * cambios: [{ status: "A"|"M"|"D"|"R…", path, contenido }]
 * existentes: rutas de supabase/migrations/ en la base del PR
 * etiquetas: nombres de las etiquetas del PR
 */
export function revisarMigraciones({ cambios = [], existentes = [], etiquetas = [] }) {
  const errores = [];
  const avisos = [];
  const propias = cambios.filter((c) => c.path.startsWith(DIR) || (c.from || "").startsWith(DIR));
  if (!propias.length) return { ok: true, conMigracion: false, errores, avisos, archivos: [] };

  const ultima = existentes
    .map((p) => (NOMBRE.exec(p) || [])[1])
    .filter(Boolean)
    .sort()
    .at(-1) || "";

  for (const c of propias) {
    if (c.status !== "A") {
      errores.push(`${c.from || c.path}: ya está en main (ya se aplicó). No se cambia ni se borra: corrígela con una migración nueva.`);
      continue;
    }
    if (!c.path.endsWith(".sql")) {
      errores.push(`${c.path}: en ${DIR} solo van archivos .sql.`);
      continue;
    }
    const m = NOMBRE.exec(c.path);
    if (!m) {
      errores.push(`${c.path}: el nombre tiene que ser AAAAMMDDHHMMSS_nombre_en_minusculas.sql.`);
      continue;
    }
    if (ultima && m[1] <= ultima) {
      errores.push(`${c.path}: su fecha (${m[1]}) no es posterior a la última migración de main (${ultima}). Cámbiale la fecha.`);
    }
    const peligro = sentenciasDestructivas(c.contenido || "");
    if (peligro.length) {
      const msg = `${c.path} borra datos o estructura: ${peligro.join(" | ")}`;
      if (etiquetas.includes(DESTRUCTIVA_OK)) avisos.push(`${msg} (aprobado con «${DESTRUCTIVA_OK}»)`);
      else errores.push(`${msg}. Hace falta la etiqueta «${DESTRUCTIVA_OK}», puesta solo con el sí de Axcel.`);
    }
  }

  if (!etiquetas.includes(APROBADA)) {
    errores.push(`Este PR trae una migración: al unirlo se aplica sola al Supabase REAL. Falta la etiqueta «${APROBADA}», que se pone solo cuando Axcel dice que sí en palabras.`);
  }
  return { ok: errores.length === 0, conMigracion: true, errores, avisos, archivos: propias.map((c) => c.path) };
}

export function resumenMarkdown(r) {
  if (!r.conMigracion) return "### Guardia de migraciones\n\nEste PR no trae migraciones. No toca Supabase.\n";
  const lineas = ["### Guardia de migraciones", "", "⚠️ **Este PR trae migraciones. Al unirlo a `main` se aplican solas al Supabase real.**", "", "Archivos:"];
  for (const a of r.archivos) lineas.push(`- \`${a}\``);
  if (r.errores.length) { lineas.push("", "Falta:"); for (const e of r.errores) lineas.push(`- ${e}`); }
  if (r.avisos.length) { lineas.push("", "Avisos:"); for (const a of r.avisos) lineas.push(`- ${a}`); }
  if (r.ok) lineas.push("", "Aprobada para unir.");
  return `${lineas.join("\n")}\n`;
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function main() {
  const base = process.env.BASE_SHA;
  const head = process.env.HEAD_SHA || "HEAD";
  if (!base) throw new Error("Falta BASE_SHA");
  let etiquetas = [];
  try { etiquetas = JSON.parse(process.env.LABELS || "[]"); } catch { etiquetas = []; /* sin etiquetas legibles = sin aprobación */ }
  // -z: rutas tal cual, sin las comillas y escapes que git pone a «guía.md».
  const campos = git(["diff", "--name-status", "-z", "-M", `${base}...${head}`]).split("\0");
  const cambios = [];
  for (let i = 0; i < campos.length;) {
    const status = campos[i++];
    if (!status) continue;
    const renombre = /^[RC]/.test(status);
    const from = renombre ? campos[i++] : "";
    const path = campos[i++];
    const toca = path.startsWith(DIR) || from.startsWith(DIR);
    // Solo se lee el contenido de lo que está en supabase/migrations/.
    const contenido = toca && !status.startsWith("D") ? git(["show", `${head}:${path}`]) : "";
    cambios.push({ status: status[0], path, from, contenido });
  }
  const existentes = git(["ls-tree", "-z", "--name-only", `${base}`, DIR]).split("\0").filter(Boolean);
  const r = revisarMigraciones({ cambios, existentes, etiquetas });
  const md = resumenMarkdown(r);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
  for (const e of r.errores) console.log(`::error::${e}`);
  for (const a of r.avisos) console.log(`::warning::${a}`);
  if (r.conMigracion && r.ok) console.log("::warning::Este PR trae una migración aprobada: al unirlo cambia el Supabase real.");
  process.exitCode = r.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) main();

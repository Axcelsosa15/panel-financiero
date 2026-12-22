/**
 * Guardia de migraciones: reglas puras de server/migration-guard.js.
 * Corre en el workflow «Migration guard» antes de revisar el PR.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { APROBADA, DESTRUCTIVA_OK, revisarMigraciones, resumenMarkdown, sentenciasDestructivas } from "./migration-guard.js";

const existentes = fs.readdirSync("supabase/migrations").map((f) => `supabase/migrations/${f}`);
const nueva = (nombre, contenido = "create table if not exists public.x (id int);") => ({ status: "A", path: `supabase/migrations/${nombre}`, contenido });
const OK = "29991231235959_algo_nuevo.sql";

// Sin migraciones: pasa, aunque no haya etiquetas.
let r = revisarMigraciones({ cambios: [{ status: "M", path: "src/App.jsx" }], existentes });
assert.equal(r.ok, true); assert.equal(r.conMigracion, false);
assert.match(resumenMarkdown(r), /No toca Supabase/);

// Migración nueva sin etiqueta: falla y dice por qué.
r = revisarMigraciones({ cambios: [nueva(OK)], existentes });
assert.equal(r.ok, false);
assert.match(r.errores.join(" "), /Supabase REAL/);
assert.match(r.errores.join(" "), new RegExp(APROBADA));

// Con la etiqueta: pasa, y el resumen avisa.
r = revisarMigraciones({ cambios: [nueva(OK)], existentes, etiquetas: [APROBADA] });
assert.equal(r.ok, true, r.errores.join(" | "));
assert.match(resumenMarkdown(r), /se aplican solas al Supabase real/);

// Cambiar o borrar una que ya está en main: falla aunque esté aprobada.
for (const status of ["M", "D"]) {
  r = revisarMigraciones({ cambios: [{ status, path: existentes[0], contenido: "" }], existentes, etiquetas: [APROBADA, DESTRUCTIVA_OK] });
  assert.equal(r.ok, false, status); assert.match(r.errores[0], /ya se aplicó/);
}
r = revisarMigraciones({ cambios: [{ status: "R", from: existentes[0], path: "supabase/old.sql", contenido: "" }], existentes, etiquetas: [APROBADA] });
assert.equal(r.ok, false, "renombrar fuera de la carpeta también cuenta");

// Nombre y orden.
r = revisarMigraciones({ cambios: [nueva("nueva.sql")], existentes, etiquetas: [APROBADA] });
assert.match(r.errores[0], /AAAAMMDDHHMMSS/);
r = revisarMigraciones({ cambios: [nueva("20200101000000_vieja.sql")], existentes, etiquetas: [APROBADA] });
assert.match(r.errores[0], /no es posterior/);
r = revisarMigraciones({ cambios: [{ status: "A", path: "supabase/migrations/notas.md", contenido: "" }], existentes, etiquetas: [APROBADA] });
assert.match(r.errores[0], /solo van archivos \.sql/);

// Lo que borra datos pide su propia etiqueta.
const casos = [
  "drop table public.panel_state;",
  "DROP SCHEMA x cascade;",
  "alter table public.panel_state drop column model;",
  "alter table public.t drop vieja;",
  "truncate public.panel_revisions;",
  "delete from public.panel_revisions;",
  "alter table public.t alter column monto type text;",
];
for (const sql of casos) assert.equal(sentenciasDestructivas(sql).length, 1, sql);
const sanos = [
  "delete from public.panel_revisions where saved_at < now() - interval '30 days';",
  "drop policy if exists p on public.t; create policy p on public.t using (true);",
  "drop function if exists public.f(); create function public.f() returns int language sql as 'select 1';",
  "alter table public.t drop constraint if exists c;",
  "alter table public.t alter column x drop default;",
  "alter table public.t alter column x drop not null;",
  "-- drop table public.panel_state;\nselect 1;",
  "/* truncate public.t */ select 1;",
  "drop trigger if exists tr on public.t;",
];
for (const sql of sanos) assert.deepEqual(sentenciasDestructivas(sql), [], sql);
r = revisarMigraciones({ cambios: [nueva(OK, casos[0])], existentes, etiquetas: [APROBADA] });
assert.equal(r.ok, false); assert.match(r.errores[0], new RegExp(DESTRUCTIVA_OK));
r = revisarMigraciones({ cambios: [nueva(OK, casos[0])], existentes, etiquetas: [APROBADA, DESTRUCTIVA_OK] });
assert.equal(r.ok, true); assert.equal(r.avisos.length, 1);

console.log("PASS guardia de migraciones");

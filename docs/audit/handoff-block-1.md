# Handoff del bloque 1 → bloque 2

Léelo antes de tocar nada. Se actualiza al final del bloque 1.

## Estado

- Auditoría: `docs/audit/master-audit-100.md` (95 hallazgos confirmados, índice con estado por id). Evidencia completa en `docs/audit/_borrador/` (rama de la auditoría paralela) y `docs/audit/sprint1-fuentes/`.
- PR del sprint (borradores, sin unir): ver `sprint-progress.md`.
- Nada se unió a `main`. Nada tocó Supabase ni datos reales.

## Reglas que no cambian

- Sin merge sin el sí de Axcel. `verify` en verde sobre la cabeza del PR antes de unir (`CLAUDE.md`).
- Migraciones: nunca poner `migracion-aprobada`.
- Sin features nuevas, sin quitar pestañas, un solo diseño (el nuevo), horas en AM/PM.

## Próxima tarea

Ver «Siguiente» en `remediation-roadmap.md`: la primera tanda en estado «Pendiente».

## Cómo arrancar

```sh
npm ci --ignore-scripts
npm test                         # 211 suites, ~80 s
node server/run-verify.js sprint1 # pruebas del sprint
```

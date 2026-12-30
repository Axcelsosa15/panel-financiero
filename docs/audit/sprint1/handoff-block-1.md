# Handoff del bloque 1 → bloque 2

## Estado al cerrar el bloque 1

- Auditoría del sprint: `docs/audit/sprint1/hallazgos.md`, 96 hallazgos únicos (P0 2, P1 17, P2 43, P3 34) con estado por id y su PF-AUDIT. El informe de la auditoría profunda (92 hallazgos, ids PF-AUDIT) está en `docs/audit/master-audit-100.md` desde #714: esa es la lista común. Evidencia: `docs/audit/_borrador/` (rama `claude/auditoria-profunda-100`) y `docs/audit/sprint1/fuentes/`.
- 12 PR (#712 ya unido; #713, #715 a #722, #724 y #725 en borrador), 22 hallazgos corregidos, cada uno con prueba nueva que falla en `main`. Lista y CI en `sprint-progress.md`.
- Los 10 primeros PR unidos localmente: 219 suites en verde.
- Axcel unió #712 y #714. Otra sesión está encadenando las ramas de #713 y #715 a #721. Nada tocó Supabase ni datos reales. Sin migraciones.

## Antes de tocar código en el bloque 2

1. `git fetch origin` y mira qué se unió a `main` (Axcel puede haber unido PR del sprint). Rebasa tus ramas sobre `main`.
2. Mira los PR abiertos y los archivos que tocan (`AGENTS.md`, regla 8). #706 (Codex) toca `server/index.js`, `src/clientStore.js`, `src/api.js`. #711 toca `src/sync/cloud.js`.
3. Si #722 no se unió, el shard 2 de `verify` puede salir rojo por carrera en cualquier PR (AUD-098).

## Próxima tarea

La primera fila de «Siguiente» en `remediation-roadmap.md`: `creationId` en deudas, renglones y categorías (AUD-051, cierra lo que queda de AUD-048).

## Reglas que no cambian

- Sin merge sin el sí de Axcel; `verify` en verde sobre la cabeza del PR antes de unir (`CLAUDE.md`).
- Nunca poner `migracion-aprobada`.
- Sin funciones nuevas, sin quitar pestañas, un solo diseño (el nuevo), horas en AM/PM.
- Una prueba nueva por arreglo que falle en `main` (`git stash` de los archivos de código y correrla).

## Cómo arrancar

```sh
npm ci --ignore-scripts
npm test                          # 211 suites en main + las del sprint, ~90 s
node server/run-verify.js sprint1 # solo las pruebas del sprint
npm run lint && npm run typecheck # comparan con main
```

Patrón de prueba de los dos almacenes (navegador + servidor Node): `server/verify-sprint1-renombrar.js`. Patrón de sync con Supabase falso: `server/verify-sprint1-sync.js`.

# Handoff del bloque 1 → bloque 2

## Estado al cerrar el bloque 1

- Auditoría del sprint: `docs/audit/sprint1/hallazgos.md`, 96 hallazgos únicos (P0 2, P1 17, P2 43, P3 34) con estado por id y su PF-AUDIT. El informe de la auditoría profunda (92 hallazgos, ids PF-AUDIT) está en `docs/audit/master-audit-100.md` desde #714: esa es la lista común. Evidencia: `docs/audit/_borrador/` (rama `claude/auditoria-profunda-100`) y `docs/audit/sprint1/fuentes/`.
- 22 PR: 11 unidos (#712, #713, #715 a #722, #729) y 11 en borrador (#723 a #738, sin #726, #731, #734 y #735, que son de otras sesiones). 31 hallazgos corregidos, cada uno con prueba nueva que falla en `main`. Lista en `sprint-progress.md`.
- `main` d2066ba con todo lo unido: 217 suites en verde y `build:pages` bien.
- A las 15:37 una unión en cadena dejó `main` sin compilar; #729 lo arregló. Nada tocó Supabase ni datos reales. Sin migraciones.

## Antes de tocar código en el bloque 2

1. `git fetch origin` y mira qué se unió a `main`. Corre `npm test` sobre `main` antes de nada: si no compila, arreglarlo va primero.
2. Mira los PR abiertos y los archivos que tocan (`AGENTS.md`, regla 8). Otra sesión trabaja la fase 1 del plan unido (#731, #734) y el diseño va en #735.
3. Antes de tomar un hallazgo, busca su PF-AUDIT en `hallazgos.md` y si ya tiene PR.

## Próxima tarea

La primera fila de «Siguiente» en `remediation-roadmap.md`: `creationId` en deudas, renglones y categorías (AUD-051, cierra lo que queda de AUD-048). Después, AUD-063, 066 y 067 (importar JSON con la misma validación que la escritura en vivo).

## Reglas que no cambian

- Sin merge sin el sí de Axcel; `verify` en verde sobre la cabeza del PR antes de unir (`CLAUDE.md`).
- Nunca poner `migracion-aprobada`.
- Sin funciones nuevas, sin quitar pestañas, un solo diseño (el nuevo), horas en AM/PM.
- Una prueba nueva por arreglo que falle en `main` (`git stash` de los archivos de código y correrla).

## Cómo arrancar

```sh
npm ci --ignore-scripts
npm test                          # 217 suites en main, ~100 s
node server/run-verify.js sprint1 # solo las pruebas del sprint
npm run lint && npm run typecheck # comparan con main
```

Patrón de prueba de los dos almacenes (navegador + servidor Node): `server/verify-sprint1-renombrar.js`. Patrón de sync con Supabase falso: `server/verify-sprint1-sync.js`.

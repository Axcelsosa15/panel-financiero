# Handoff del bloque 1 → bloque 2

## Estado al cerrar el bloque 1

- Auditoría del sprint: `docs/audit/sprint1/hallazgos.md`, 96 hallazgos únicos (P0 2, P1 17, P2 43, P3 34) con estado por id y su PF-AUDIT. El informe de la auditoría profunda (92 hallazgos, ids PF-AUDIT) está en `docs/audit/master-audit-100.md` desde #714: esa es la lista común. Evidencia: `docs/audit/_borrador/` (rama `claude/auditoria-profunda-100`) y `docs/audit/sprint1/fuentes/`.
- 35 PR: 11 unidos (#712, #713, #715 a #722, #729) y 24 en borrador (#723 a #760, sin los de otras sesiones). 43 hallazgos corregidos (P0 2, P1 15, P2 21, P3 5) y 3 en parte (AUD-070, AUD-078, AUD-083), cada uno con prueba nueva que falla en `main`. AUD-069 ya estaba arreglado en `main`. Quedan 49 abiertos. Lista en `sprint-progress.md`.
- `main` fdf4976: 220 suites en verde. Todos los borradores juntos sobre `main`: 243 suites en verde, lint, typecheck y `build:pages` bien (17:40).
- #723 a #740 forman una cadena (otra sesión unió en cada rama los PR anteriores, #726 y #734). Se unen en orden. #741 a #757 son sueltos.
- A las 15:37 una unión en cadena dejó `main` sin compilar; #729 lo arregló. Nada tocó Supabase ni datos reales. Sin migraciones.

## Antes de tocar código en el bloque 2

1. `git fetch origin` y mira qué se unió a `main`. Corre `npm test` sobre `main` antes de nada: si no compila, arreglarlo va primero.
2. Mira los PR abiertos y los archivos que tocan (`AGENTS.md`, regla 8). Otra sesión trabaja el plan unido: fase 1 (#731, #734) y fase 2 (#747, #750, #751, #752). #732 y #750 tocan la misma regla del fondo de emergencia: une uno, corre la suite, luego el otro.
3. Antes de tomar un hallazgo, busca su PF-AUDIT en `hallazgos.md` y si ya tiene PR.

## Próxima tarea

Primero, las 5 decisiones que Axcel tomó el Dec 30 a las 3:31 PM ET (tabla «Decididas por Axcel» en `remediation-roadmap.md`): AUD-032, AUD-027, AUD-025, AUD-009 y el total de Pasivos. Una por PR, con su prueba. AUD-009 necesita antes que Axcel confirme qué pasa con el extra ya aplicado en el Simulador. Después sigue lo de abajo.

Luego, la primera fila de «Siguiente» en `remediation-roadmap.md`: `creationId` en deudas, renglones y categorías (AUD-051, cierra lo que queda de AUD-048). Después, AUD-063, 066 y 067 (importar JSON con la misma validación que la escritura en vivo; #753 ya cubre textos y «pagado» de movimientos). Y revisar la sospecha de deudas que no salen en Próximos al cambiar de mes (`sprint-progress.md`, Riesgos).

## Reglas que no cambian

- Sin merge sin el sí de Axcel; `verify` en verde sobre la cabeza del PR antes de unir (`CLAUDE.md`).
- Nunca poner `migracion-aprobada`.
- Sin funciones nuevas, sin quitar pestañas, un solo diseño (el nuevo), horas en AM/PM.
- Una prueba nueva por arreglo que falle en `main` (`git stash` de los archivos de código y correrla).

## Cómo arrancar

```sh
npm ci --ignore-scripts
npm test                          # 220 suites en main, ~100 s
node server/run-verify.js sprint1 # solo las pruebas del sprint
npm run lint && npm run typecheck # comparan con main
```

Patrón de prueba de los dos almacenes (navegador + servidor Node): `server/verify-sprint1-renombrar.js`. Patrón de sync con Supabase falso: `server/verify-sprint1-sync.js`.

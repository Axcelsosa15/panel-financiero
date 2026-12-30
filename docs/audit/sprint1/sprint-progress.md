# Progreso del sprint I (30 dic 2026)

Documentos del sprint en `docs/audit/sprint1/`. Los nombres que pedía el sprint (`docs/audit/master-audit-100.md`, `financial-integrity.md`, `remediation-roadmap.md`) ya los usa la auditoría profunda unida en #714; para no pisarla, los del sprint viven en esta carpeta y la lista de hallazgos se llama `hallazgos.md`, con el id PF-AUDIT de cada uno.

| Hora (UTC) | Qué |
|---|---|
| 13:47 | Inicio. `main` 8d8fc2f; `npm test` 210 suites en verde (84 s). PR abiertos: #706 (Codex, suscripciones), #711 (otro Claude, registro de fallos, toca `src/sync/cloud.js`). Auditoría paralela en `claude/auditoria-profunda-100`. |
| 14:05 | Auditoría: 80 hallazgos de la paralela + 17 nuevos de este sprint; 96 únicos tras quitar duplicados (2 ids quedan marcados como duplicado). |
| 14:15 | #712 (tanda 1, matemática de deudas). |
| 14:27 | #713 (tanda 2, una sola cifra de «lo que debes»). |
| 14:40 | #715 (renombres), #716 (ids reutilizados). |
| 14:46 | #717 (sync con respuesta perdida, P0). |
| 14:51 | #718 (mes elegido borrado). |
| 14:55 | #719 (doble toque en «Agregar…»). |
| 14:59 | #720 (dos reemplazos borraban lo de hoy). |
| 15:05 | #721 (topes huérfanos). #717 rojo en el shard 2 por una prueba con carrera desde #710 → #722 arregla la prueba; comentario en #717. |
| 15:10 | Axcel une #714 (auditoría profunda, ids PF-AUDIT) y #712. |
| 15:20 | #724 (reembolso en tarjeta). |
| 15:22 | Otra sesión une `main` en las ramas de #713, #715 a #721 y encadena cada una con la anterior («Integrar #7xx, que entra antes»). Desde aquí el sprint no empuja a esas ramas sin traer antes lo de ellas. |
| 15:35 | #725 (reimportar extracto en el borde). |
| 15:50 | Documentos movidos a `docs/audit/sprint1/` con el cruce AUD ↔ PF-AUDIT. |

## Ramas y PR

| PR | Rama | Hallazgos | Prueba nueva (falla en main) | CI |
|---|---|---|---|---|
| #712 | `claude/sprint1-deudas-topes` | AUD-002, 003, 007, 008, 010 | `verify-sprint1-deudas.js` | **unido** 15:10 |
| #713 | `claude/sprint1-saldo-tras-pago` | AUD-001, 005, 006, 080 | `verify-sprint1-saldo.js` | verde |
| #715 | `claude/sprint1-renombrar` | AUD-031, 033, 034 | `verify-sprint1-renombrar.js` (navegador + servidor) | verde |
| #716 | `claude/sprint1-ids` | AUD-037, 064 | `verify-sprint1-ids.js` (navegador + servidor) | verde |
| #717 | `claude/sprint1-sync-respuesta-perdida` | AUD-048 | `verify-sprint1-sync.js` | ver PR (antes rojo por AUD-098, no por el cambio) |
| #718 | `claude/sprint1-mes-elegido` | AUD-062 | `verify-sprint1-mes-elegido.js` (navegador + servidor) | verde |
| #719 | `claude/sprint1-doble-toque` | AUD-097 | `verify-sprint1-doble-toque.js` (guardia de código) | verde |
| #720 | `claude/sprint1-respaldo-del-dia` | AUD-061 | `verify-sprint1-respaldo-del-dia.js` | ver PR |
| #721 | `claude/sprint1-topes-huerfanos` | AUD-042 | `verify-sprint1-topes-huerfanos.js` (navegador + servidor) | ver PR |
| #722 | `claude/sprint1-prueba-actualizacion` | AUD-098 | solo navegador (CI) | ver PR |
| #724 | `claude/sprint1-reembolso-tarjeta` | AUD-014 | `verify-sprint1-reembolso-tarjeta.js` | ver PR |
| #725 | `claude/sprint1-reimportar-borde` | AUD-058 | `verify-sprint1-reimportar-borde.js` | ver PR |
| #723 | `claude/sprint1-audit-docs` | estos documentos | — | — |

Cada PR: `npm test` completo en verde (211 suites), `npm run lint` y `npm run typecheck` sin problemas nuevos, y `git merge-tree` sin conflictos contra los demás PR abiertos (#706, #711 y los del sprint).

## Decisiones técnicas

- Ratios de mínimos: se excluye solo la deuda con saldo anotado ≤ 0; un saldo desconocido sigue contando.
- Reserva de Cheque por deuda: tope = saldo guardado; el atraso bruto consume primero ese saldo; interés mensual solo con APR conocido.
- «Lo que debes»: `owedAfterPayments` = `balanceAfter` cuando el motor lo afirma; si no, el saldo guardado. Patrimonio, Simulador, interés y plazo lo usan. El total de Pasivos se queda con el saldo guardado (decisión para Axcel).
- Plazo de cada deuda: con el mínimo como cuota recurrente; el pago del mes solo si no hay mínimo.
- Renombrar un renglón arrastra sus gastos solo si no es ambiguo (único en su grupo, nombre nuevo libre, no es nombre de deuda).
- Sync: huella estable (claves ordenadas, dos FNV-1a de 32 bits y longitud) para reconocer la propia subida; no es seguridad.
- Respaldo: un reemplazo entero no pisa la copia automática de hoy.
- Topes: se van con el último renglón de su nombre y sección (el editor va por renglones).
- Reembolso en tarjeta (#724): un ingreso en una cuenta tarjeta baja lo que se debe; fijo y variable la suben como antes.
- Reimportar (#725): «el banco reescribió el texto» incluye el primer y el último día del archivo.
- Aserciones viejas cambiadas: cada una fijaba la incoherencia del hallazgo y lleva su comentario (verify.js «highest apr», verify-deudas-centavos, verify-finance-centavos, verify-deudas-saldadas, verify-recurring, verify-datos-perdidos, verify-bank-flow, verify-bank-cent-stress, verify-household-lifecycle-scale).

## Riesgos

- Otra sesión está integrando las ramas del sprint en cadena. Si vuelve a empujar a una rama, gana lo suyo: el sprint no reescribe historia en esas ramas.
- Fusionar #712 y #713 juntos (ya unido #712): ambos tocan `server/finance.js` en zonas distintas; `merge-tree` limpio, pero conviene correr `npm test` sobre la unión (ver handoff).
- #719 no se probó con un doble clic real (sin Chromium aquí).
- El camino IndexedDB de #720 solo se revisó leyendo código.

## Prueba de la unión

15:15 · los 10 PR del sprint unidos sobre `main` 8d8fc2f en una rama local (no publicada): se unen sin conflicto y `npm test` da **219 suites en verde** (97.7 s).

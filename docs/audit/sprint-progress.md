# Progreso del sprint I (30 dic 2026)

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

## Ramas y PR (todos en borrador, ninguno unido)

| PR | Rama | Hallazgos | Prueba nueva (falla en main) | CI |
|---|---|---|---|---|
| #712 | `claude/sprint1-deudas-topes` | AUD-002, 003, 007, 008, 010 | `verify-sprint1-deudas.js` | verde |
| #713 | `claude/sprint1-saldo-tras-pago` | AUD-001, 005, 006, 080 | `verify-sprint1-saldo.js` | verde |
| #715 | `claude/sprint1-renombrar` | AUD-031, 033, 034 | `verify-sprint1-renombrar.js` (navegador + servidor) | verde |
| #716 | `claude/sprint1-ids` | AUD-037, 064 | `verify-sprint1-ids.js` (navegador + servidor) | verde |
| #717 | `claude/sprint1-sync-respuesta-perdida` | AUD-048 | `verify-sprint1-sync.js` | rojo por AUD-098 (no por el cambio) |
| #718 | `claude/sprint1-mes-elegido` | AUD-062 | `verify-sprint1-mes-elegido.js` (navegador + servidor) | verde |
| #719 | `claude/sprint1-doble-toque` | AUD-097 | `verify-sprint1-doble-toque.js` (guardia de código) | verde |
| #720 | `claude/sprint1-respaldo-del-dia` | AUD-061 | `verify-sprint1-respaldo-del-dia.js` | ver PR |
| #721 | `claude/sprint1-topes-huerfanos` | AUD-042 | `verify-sprint1-topes-huerfanos.js` (navegador + servidor) | ver PR |
| #722 | `claude/sprint1-prueba-actualizacion` | AUD-098 | solo navegador (CI) | ver PR |
| — | `claude/sprint1-audit-docs` | estos documentos | — | — |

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
- Aserciones viejas cambiadas: cada una fijaba la incoherencia del hallazgo y lleva su comentario (verify.js «highest apr», verify-deudas-centavos, verify-finance-centavos, verify-deudas-saldadas, verify-recurring, verify-datos-perdidos).

## Riesgos

- Fusionar #712 y #713 juntos: ambos tocan `server/finance.js` en zonas distintas; `merge-tree` limpio, pero conviene correr `npm test` sobre la unión (ver handoff).
- #719 no se probó con un doble clic real (sin Chromium aquí).
- El camino IndexedDB de #720 solo se revisó leyendo código.

## Prueba de la unión

15:15 · los 10 PR del sprint unidos sobre `main` 8d8fc2f en una rama local (no publicada): se unen sin conflicto y `npm test` da **219 suites en verde** (97.7 s).

# Progreso del sprint I (30 dic 2026)

| Hora (UTC) | Qué |
|---|---|
| 13:47 | Inicio. `main` 8d8fc2f; `npm test` 210 suites en verde (84 s). PR abiertos: #706 (Codex, suscripciones), #711 (otro Claude, registro de fallos, toca `src/sync/cloud.js`). Auditoría paralela en `claude/auditoria-profunda-100`. |
| 14:05 | Auditoría: 80 hallazgos de la paralela + 17 nuevos de este sprint (matemática II, integridad de datos); 2 duplicados fusionados → 95. |
| 14:15 | PR #712 (tanda 1): atraso, pago sugerido y Cheque con tope de saldo; ratios sin mínimos de saldadas; alerta de ingreso en centavos; desempate de APR. 211 suites en verde, lint y tipos sin problemas nuevos. |

## Ramas y PR

| Rama | PR | Qué | Pruebas |
|---|---|---|---|
| `claude/sprint1-deudas-topes` | #712 | Tanda 1 | `verify-sprint1-deudas.js` (falla en main), suite completa en verde |
| `claude/sprint1-audit-docs` | — | Estos documentos | solo docs |

## Decisiones técnicas

- Ratios de mínimos: se excluye solo la deuda con saldo anotado ≤ 0. Un saldo desconocido sigue contando (no saberlo no es haberla pagado).
- Reserva de Cheque por deuda: tope = saldo guardado; el atraso bruto consume primero ese saldo; el interés mensual se suma solo si hay APR conocido.
- Dos aserciones viejas se cambiaron porque fijaban la incoherencia; cada una lleva su comentario.

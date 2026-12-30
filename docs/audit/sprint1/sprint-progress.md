# Progreso del sprint I (30 dic 2026)

Documentos del sprint en `docs/audit/sprint1/`. Los nombres que pedía el sprint (`docs/audit/master-audit-100.md`, `financial-integrity.md`, `remediation-roadmap.md`) ya los usa la auditoría profunda unida en #714; para no pisarla, los del sprint viven en esta carpeta y la lista de hallazgos se llama `hallazgos.md`, con el id PF-AUDIT de cada uno.

| Hora (UTC) | Qué |
|---|---|
| 13:47 | Inicio. `main` 8d8fc2f; `npm test` 210 suites en verde (84 s). PR abiertos: #706 (Codex, suscripciones), #711 (otro Claude, registro de fallos). Auditoría paralela en `claude/auditoria-profunda-100`. |
| 14:05 | Auditoría: 80 hallazgos de la paralela + 17 nuevos de este sprint; 96 únicos tras quitar duplicados (2 ids quedan marcados como duplicado). |
| 14:16–15:09 | Tandas 1 a 10: #712, #713, #715 a #722. |
| 15:10 | Axcel une #714 (auditoría profunda, ids PF-AUDIT) y #712. |
| 15:13 | #723 (estos documentos). |
| 15:19–15:38 | #724 (reembolso en tarjeta), #725 (reimportar en el borde), #727 («Reemplazar todo» con la nube atrasada), #728 (ventana de Próximos). |
| 15:22 | Otra sesión une `main` en las ramas de #713 y #715 a #721 y las encadena. Desde aquí el sprint no empuja a esas ramas. |
| 15:29 | Documentos movidos a `docs/audit/sprint1/` (los nombres pedidos ya los usa el informe unido en #714). |
| 15:37 | Al unir #715 y #716, `budgetRenameCascades` queda declarada dos veces: `main` no compila. La web publicada no cambia (el deploy no publica). |
| 15:43 | #729 arregla `main`. Axcel lo une a las 16:01. |
| 15:50–16:16 | #730 (widget y push), #732 (fondo en centavos), #733 («¿Alcanza el saldo?»), #736 (diario de Detalle), #737 (borradores de recurrentes), #738 (vistas guardadas tras borrar). |
| 16:16 | Axcel une #713, #718, #719, #720 y #721. `main` d2066ba: 217 suites en verde y `build:pages` bien. |

## Ramas y PR

| PR | Rama | Hallazgos | Prueba nueva (falla en main) | Estado |
|---|---|---|---|---|
| #712 | `claude/sprint1-deudas-topes` | AUD-002, 003, 007, 008, 010 | `verify-sprint1-deudas.js` | unido 15:10 |
| #713 | `claude/sprint1-saldo-tras-pago` | AUD-001, 005, 006, 080 | `verify-sprint1-saldo.js` | unido 16:16 |
| #715 | `claude/sprint1-renombrar` | AUD-031, 033, 034 | `verify-sprint1-renombrar.js` (navegador + servidor) | unido 15:37 |
| #716 | `claude/sprint1-ids` | AUD-037, 064 | `verify-sprint1-ids.js` (navegador + servidor) | unido 15:37 |
| #717 | `claude/sprint1-sync-respuesta-perdida` | AUD-048 | `verify-sprint1-sync.js` | unido 15:43 |
| #718 | `claude/sprint1-mes-elegido` | AUD-062 | `verify-sprint1-mes-elegido.js` (navegador + servidor) | unido 16:16 |
| #719 | `claude/sprint1-doble-toque` | AUD-097 | `verify-sprint1-doble-toque.js` (guardia de código) | unido 16:16 |
| #720 | `claude/sprint1-respaldo-del-dia` | AUD-061 | `verify-sprint1-respaldo-del-dia.js` | unido 16:17 |
| #721 | `claude/sprint1-topes-huerfanos` | AUD-042 | `verify-sprint1-topes-huerfanos.js` (navegador + servidor) | unido 16:17 |
| #722 | `claude/sprint1-prueba-actualizacion` | AUD-098 | solo navegador (CI) | unido 15:22 |
| #729 | `claude/sprint1-arreglo-main-duplicado` | `main` roto tras #715 + #716 | toda la suite | unido 16:01 |
| #724 | `claude/sprint1-reembolso-tarjeta` | AUD-014 | `verify-sprint1-reembolso-tarjeta.js` | borrador |
| #725 | `claude/sprint1-reimportar-borde` | AUD-058 | `verify-sprint1-reimportar-borde.js` | borrador |
| #727 | `claude/sprint1-reemplazar-nube` | AUD-052 | `verify-sprint1-reemplazar-nube.js` (Supabase falso) | borrador |
| #728 | `claude/sprint1-ventana-proximos` | AUD-045 | `verify-sprint1-ventana-proximos.js` | borrador |
| #730 | `claude/sprint1-widget-meta-deuda` | AUD-021, 026 | `verify-sprint1-widget-meta-deuda.js` | borrador |
| #732 | `claude/sprint1-fondo-centavos` | AUD-024 | `verify-sprint1-fondo-centavos.js` (10,001 casos) | borrador |
| #733 | `claude/sprint1-alcanza-saldo` | AUD-023 | `verify-sprint1-alcanza-saldo.js` | borrador |
| #736 | `claude/sprint1-diario-detalle` | AUD-022 | `verify-sprint1-diario-detalle.js` | borrador |
| #737 | `claude/sprint1-recurrente-borradores` | AUD-029 | `verify-sprint1-recurrente-borradores.js` (navegador + servidor) | borrador |
| #738 | `claude/sprint1-vistas-tras-borrar` | AUD-065 | `verify-sprint1-vistas-tras-borrar.js` (navegador + servidor) | borrador |
| #723 | `claude/sprint1-audit-docs` | estos documentos | — | borrador |

Cada PR: `npm test` completo en verde, `npm run lint` y `npm run typecheck` sin problemas nuevos, y `git merge-tree` sin conflictos contra `main` y los demás PR abiertos. Los de interfaz, también `npm run build:pages`.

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
- «Reemplazar todo» (#727): trae la nube antes de importar; sin internet, se detiene sin cambiar nada.
- Ventana de Próximos (#728): `upcoming.dueRows` = 30 días o la ventana si es más larga; solo la pestaña Próximos usa la ventana.
- Widget y push (#730): la próxima deuda salta el vencimiento que Próximos marca pagado; la meta principal sale de las reglas de Metas.
- Fondo (#732): comparación en centavos enteros; semanas truncadas a una décima; meta = ceil(13 · gasto semanal) en centavos.
- «¿Alcanza el saldo?» (#733): lo anotado a futuro en la cuenta se resta del saldo de hoy.
- Diario de Detalle (#736): suma de vuelta el gasto variable de hoy, como Hoy; un fijo pagado hoy sí lo baja.
- Recurrentes (#737): editar la regla quita los pendientes que ya no le tocan y actualiza el monto de los que sí.
- Vistas guardadas (#738): la cuenta borrada vuelve a «todas» y el mes borrado a «sin límite».
- Aserciones viejas cambiadas: cada una fijaba la incoherencia del hallazgo y lleva su comentario (verify.js «highest apr», verify-deudas-centavos, verify-finance-centavos, verify-deudas-saldadas, verify-recurring, verify-datos-perdidos, verify-bank-flow, verify-bank-cent-stress, verify-household-lifecycle-scale, verify-resumen-metas).

## Riesgos

- Unir PR en cadena sin correr la suite sobre el resultado ya rompió `main` una vez (15:37). Antes de unir otro, `npm test` sobre la unión.
- Otra sesión trabaja el plan del informe unido (fase 1: #731 ahorro, #734 transferir a tarjeta). Este sprint toma hallazgos que ese plan no tiene, o que no están en su fase 1, para no hacer el mismo arreglo dos veces.
- Fusionar #712 y #713 juntos (ya unidos los dos): ambos tocan `server/finance.js` en zonas distintas; `merge-tree` limpio, pero conviene correr `npm test` sobre la unión (ver handoff).
- #719 no se probó con un doble clic real (sin Chromium aquí).
- El camino IndexedDB de #720 solo se revisó leyendo código.

## Prueba de la unión

16:20 · `main` d2066ba (con #712, #713, #715 a #722 y #729 unidos): `npm test` 217 suites en verde y `build:pages` bien. Los PR en borrador se unen limpios sobre esa cabeza.


15:15 · los 10 PR del sprint unidos sobre `main` 8d8fc2f en una rama local (no publicada): se unen sin conflicto y `npm test` da **219 suites en verde** (97.7 s).

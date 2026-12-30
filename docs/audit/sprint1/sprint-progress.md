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
| 16:20–16:42 | #739 (promedio de meses cerrados), #740 (descargas), #741 (avisos a medianoche), #742 (borrar lo que ya no existe), #743 («Usar lo descartado»). |
| 16:46–17:03 | #744 (rechazos de la nube en español y aserciones que no corrían), #746 (extracto Chase), #749 (fallo al guardar que se perdía). |
| 16:58 | Axcel: «continua». |
| 17:05 | AUD-069 ya estaba arreglado en `main` (0e39726); no hace falta PR. |
| 17:10–17:20 | #753 (importar JSON: textos y «pagado»), #756 («Lo próximo» de Hoy), #757 (redacción de la pila de fallos). |
| 17:00 | Otra sesión une #735 (diseño); `main` 2a7066c. La misma sesión pasa a la fase 2 del plan unido (#747, #750, #751, #752). |
| 17:25 | Prueba de la unión de todos los borradores: 241 suites en verde. Documentos al día en #723. |
| 17:30–17:36 | #759 (avisos push al salir de la cuenta), #760 (salida de la pantalla de error en Hoy). |
| 17:40 | Se une #745 (diseño); `main` fdf4976. Nueva prueba de la unión con los 24 borradores: 243 suites en verde. |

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
| #739 | `claude/sprint1-promedio-meses-cerrados` | AUD-018 | `verify-sprint1-promedio-cerrado.js` | borrador |
| #740 | `claude/sprint1-descargas` | AUD-057, 059 | `verify-sprint1-descargas.js` | borrador |
| #741 | `claude/sprint1-avisos-medianoche` | AUD-043 | `verify-sprint1-avisos-medianoche.js` | borrador |
| #742 | `claude/sprint1-borrar-inexistente` | AUD-047 | `verify-sprint1-borrar-inexistente.js` | borrador |
| #743 | `claude/sprint1-usar-descartado` | AUD-056 | `verify-sprint1-usar-descartado.js` | borrador |
| #744 | `claude/sprint1-mensajes-nube` | AUD-084, parte de AUD-078 | `verify-sprint1-mensajes-nube.js` (lee todos los `raise exception`) | borrador |
| #746 | `claude/sprint1-chase-pagos` | AUD-054 | `verify-sprint1-chase-pagos.js` | borrador |
| #749 | `claude/sprint1-error-guardado` | AUD-082 | `verify-sprint1-error-guardado.js` | borrador |
| #753 | `claude/sprint1-import-textos` | AUD-055 | `verify-sprint1-import-textos.js` | borrador |
| #756 | `claude/sprint1-lo-proximo` | AUD-044 | `verify-sprint1-lo-proximo.js` | borrador |
| #757 | `claude/sprint1-redaccion-fallos` | parte de AUD-070 | `verify-sprint1-redaccion-fallos.js` | borrador |
| #759 | `claude/sprint1-push-al-salir` | AUD-072 | `verify-sprint1-push-al-salir.js` (RLS de mentira) | borrador |
| #760 | `claude/sprint1-salida-del-error` | parte de AUD-083 | `verify-sprint1-salida-del-error.js`; `verify-errores-browser.mjs` actualizada (CI) | borrador |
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
- Promedio de Movimientos (#739): solo meses cerrados; el mes en curso no entra al promedio ni al conteo de meses negativos.
- Descargas (#740): el enlace del archivo se suelta 60 s después (en iPhone salía vacío); CSV con BOM para Excel.
- Avisos (#741): «Ocultar 24 h» y «Leído» ya no dependen de la fecha de hoy en la huella del aviso.
- Borrar algo que ya no existe (#742): falla con «No encontré…» en vez de guardar sin cambios y pisar el Deshacer.
- «Usar lo descartado» (#743): si el dato cambió después del aviso, no se aplica y se avisa; un campo vacío que la app agrega al guardar no cuenta como cambio.
- Rechazos de la nube (#744): español con el texto original como «(detalle: …)»; la prueba lee las migraciones, así un rechazo nuevo sin traducir la hace fallar. `verify-rechazo-nube` tenía un `process.exit(0)` antes de sus últimas aserciones; ahora corren.
- Chase (#746): en un archivo con signo, «Payment»/«Pago» solo no fija la dirección; sin signo, la regla de antes.
- Fallo al guardar (#749): el aviso global ya no se filtra por «última acción»; se va cuando la persona hace otra acción después de verlo.
- Importar JSON (#753): número → texto en nombre, nota y método; objeto → error con la fila; «pagado» acepta 1/0/true/false también en texto (respaldos viejos) y rechaza lo demás.
- «Lo próximo» (#756): muestra lo que se paga y « · apartado» o « · faltan $X por apartar»; lo no apartado va antes que un previsto ya apartado.
- Avisos push (#759): salir borra la suscripción del aparato y la da de baja (máximo 3 s sin red); un endpoint que quedó de otra cuenta se rehace al activar.
- Pantalla de error (#760): si lo que falló es Hoy, la salida es Ajustes (Tus datos › Descargar JSON), no otra vez Hoy.
- Redacción de fallos (#757): la cabecera de la pila se cambia por el mensaje limpio; se tapan «…_token=» y hex de 32+. Nombres de cuentas siguen sin taparse (decisión de diseño).
- Aserciones viejas cambiadas: cada una fijaba la incoherencia del hallazgo y lleva su comentario (verify.js «highest apr», verify-deudas-centavos, verify-finance-centavos, verify-deudas-saldadas, verify-recurring, verify-datos-perdidos, verify-bank-flow, verify-bank-cent-stress, verify-household-lifecycle-scale, verify-resumen-metas).

## Riesgos

- Unir PR en cadena sin correr la suite sobre el resultado ya rompió `main` una vez (15:37). Antes de unir otro, `npm test` sobre la unión.
- Otra sesión trabaja el plan del informe unido (fase 1: #731 ahorro, #734 transferir a tarjeta; desde las 17:00, fase 2: #747, #750, #751, #752). Este sprint toma hallazgos que ese plan no tiene, o que no están en su fase 1, para no hacer el mismo arreglo dos veces.
- Fusionar #712 y #713 juntos (ya unidos los dos): ambos tocan `server/finance.js` en zonas distintas; `merge-tree` limpio, pero conviene correr `npm test` sobre la unión (ver handoff).
- #719 no se probó con un doble clic real (sin Chromium aquí).
- El camino IndexedDB de #720 solo se revisó leyendo código.
- #749 y #756 cambian pantallas (`App.jsx`, `Hoy.jsx`): probados en Node y con `build:pages`; falta verlos en un navegador (CI corre las suites de navegador).
- #750 (otra sesión, fondo de emergencia sin mes cerrado) y #732 (fondo en centavos) tocan la misma regla: unir uno, correr la suite, y luego el otro.
- Sospecha sin confirmar: con hoy 30 dic, una deuda nueva con día de pago 4 no salió en `upcoming.rows` en una prueba rápida. Puede ser la ventana del mes (AUD-045, #728) o falta de un dato de la deuda; queda para el bloque 2.

## Prueba de la unión

17:40 · los 24 borradores del sprint juntos (#723 a #760, que ya traen #726 y #734 por la cadena de abajo) sobre `main` fdf4976, en una rama local no publicada: se unen sin conflicto y `npm test` da **243 suites en verde** (112 s); lint y typecheck sin problemas nuevos; `build:pages` bien. Esa unión tampoco choca con #731, #747, #748, #750, #751 ni #752. (17:25, con 22 borradores sobre 2a7066c: 241 en verde.) En CI, `verify` y las 4 tandas de navegador están en verde en los borradores que ya terminaron.

**Cadena entre #723 y #740.** Otra sesión unió en cada una de esas ramas `main` y los PR anteriores («Integrar main y #7xx, que entra antes»), igual que a las 15:22. Unir #740 trae también #723 a #739, #726 y #734. Hay que unirlos en orden (#723, #724, … #740) o revisar el diff de cada uno contra el anterior. #741 a #757 siguen sueltos: cada uno trae solo su arreglo.

16:20 · `main` d2066ba (con #712, #713, #715 a #722 y #729 unidos): `npm test` 217 suites en verde y `build:pages` bien. Los PR en borrador se unen limpios sobre esa cabeza.


15:15 · los 10 PR del sprint unidos sobre `main` 8d8fc2f en una rama local (no publicada): se unen sin conflicto y `npm test` da **219 suites en verde** (97.7 s).

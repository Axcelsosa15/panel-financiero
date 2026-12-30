# Cobertura de la auditoría · Panel Financiero

- **Commit auditado:** `main` `a8a6fb86b0ffdd4f01b08573503414f7c6066248` (30 dic 2026, merge del #705).
- **Qué es:** el registro de lo que se revisó, cómo se revisó y lo que **no** se pudo verificar. Sirve para saber cuánto pesa cada conclusión de [`master-audit-100.md`](master-audit-100.md).

## 1. Cómo se trabajó

| Ronda | Qué se hizo |
|---|---|
| 1. Arquitectura | Lectura de `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, `DATABASE.md`, `TECH_DEBT.md`, `AUDITORIA.md`, `docs/mejoras-existentes-30.md` y `docs/auditoria-r6-detalles-ix.md`. Lista de PRs abiertos y de los últimos cerrados. Línea base: `npm test`, 210 suites en verde. |
| 2 a 9. Búsqueda | Tres rondas con revisores separados por área: matemática base, deudas y proyecciones, sincronización y persistencia, backend y seguridad, integración entre módulos, UI y móvil, casos extremos e importación, pruebas y arquitectura, dinero de inversiones, fondeo y ahorros, y lógica de pantallas. |
| 10. Revalidación | Dos revisores independientes, sin acceso a la conclusión de quien encontró cada hallazgo, volvieron a correr cada prueba e intentaron tumbarla. Después, cada número de línea se volvió a comprobar contra el commit al redactar. |
| Ronda 4 | Cerró huecos de cobertura: las partes de pantallas que nadie había leído, sesión vencida a mitad de un guardado, desfase de reloj, conciliación, copias en IndexedDB, y los 30 puntos de `docs/mejoras-existentes-30.md` uno por uno. Agregó 8 hallazgos (PF-AUDIT-085 a 092), revalidados volviendo a correr sus pruebas. |
| Ronda 5 | Páginas del panel clásico y componentes sueltos que nadie había auditado. Agregó 16 hallazgos (PF-AUDIT-093 a 108). Las rondas 4 y 5 pasaron además por un revisor independiente que escribió sus propias pruebas: no rechazó ninguno y bajó 2. |
| Ronda 6 | Las últimas piezas sin leer: `DataLinks`, `QuickAddFab`, `DueCalendar`, `SemanaSinLinea`, `LedgerViews`, `EstructuraCuentas`, `AccountWidgets`, `AssignmentReview`, `reconciliationBatch`, los componentes de Ajustes (`CycleLog`, `Views`, `UpdateCheck`, `AutoUpdate`, `VidrioAjuste`), `server/export.js` y los widgets de `scriptable/`. Agregó 6 hallazgos (PF-AUDIT-109 a 114). |

Todo con datos inventados, sobre copias desechables del repo. No se tocó el Supabase real, ningún dato real, ninguna rama de otro agente ni ningún PR abierto.

## 2. Módulos revisados

| Área | Archivos (por rangos en los de más de 300 líneas) | Cómo |
|---|---|---|
| Motor de dinero | `server/finance.js`, `financePrimitives.js`, `financeBalances.js`, `financeSimulator.js`, `ledgerRules.js`, `fieldParsers.js`, `txnWriteRules.js`, `plansJournal.js`, `recurring.js`, `debtAccountLink.js` | Escenarios en Node contra fórmulas propias |
| Cálculos de pantalla | `src/paycheck.js`, `paycheckScenario.js`, `disponibilidad.js`, `cashForecast.js`, `liquidityTimeline.js`, `debtPayment*.js`, `debtBalanceAnchor.js`, `debtScenarios.js`, `deudasStats.js`, `simulador*.js`, `strategicScenarios.js`, `presupuestoStats.js`, `cuentasStats.js`, `liquidezStats.js`, `movimientosStats.js`, `categoriasStats.js`, `patrimonioMensual.js`, `monthReport.js`, `financialHealth.js`, `financialMap.js`, `bankFlow.js`, `etapas.js`, `propFirmsStats.js`, `ritmoSnapshot.js`, `weekly.js`, `budgetTiming.js`, `format.js`, `trazaCuentas.js`, `src/master/patrimonialSummary.js`, `src/simple/conducta.js`, `src/simple/topes.js` | Escenarios en Node |
| Almacén y sincronización | `src/clientStore.js`, `clientEntityApi.js`, `clientModel.js`, `api.js`, `src/sync/cloud.js`, `merge.js`, `choques.js`, `AvisoChoques.jsx`, `saveQueue.js`, `storageSafety.js`, `statePayload.js`, `useSubmitLock.js`, `draftGuard.js`, `useDayRollover.js`, `backupHistory.js`, `copiasDb.js`, `downloadBackup.js` | Unión de tres vías real con dos y tres aparatos simulados |
| Importación | `server/importModel.js`, `src/banco/csv.js`, `src/banco/clasificar.js`, `src/banco/review.js`, `src/bankStatementReview.js`, `src/csv.js`, `src/reconciliationBatch.js` | Extractos y JSON inventados |
| Backend | Las 17 migraciones, `supabase/schema.sql`, los `verify_*.sql`, `supabase/functions/ritmo-push/*`, `server/migration-guard.js`, `.github/workflows/*`, `vercel.json`, `index.html`, `src/registroErrores.js`, `src/pushClient.js`, `scriptable/*` | PostgreSQL 16 desechable con todas las migraciones |
| Servidor local | `server/index.js` (rutas de deudas, categorías, presupuesto, meses, cuentas, movimientos, respaldos), `server/db.js`, `server/localApiGuard.js` | Lectura de código y una prueba de paridad con SQLite temporal |
| Pantallas | `src/simple/Hoy.jsx`, `Futuro.jsx`, `Organizar.jsx`, `Pasivos.jsx`, `GastoRapido.jsx`, `TxnEdit.jsx`, `MesPlan.jsx`, `SemanaDia.jsx`, `Cheque.jsx`, `PagosFijos.jsx`, `ResumenMetas.jsx`, `SimpleApp.jsx`, `Patrones.jsx`, `TopesWidget.jsx`, `Retos.jsx`, `DailyNoticeTray.jsx`; `src/pages/Equity.jsx`, `PropFirms.jsx`, `Anual.jsx`, `Simulador.jsx`, `Paycheck.jsx`, `CentroAvisos.jsx`, `Mes.jsx`, `Deudas.jsx`; `src/App.jsx`, `ErrorBoundary.jsx`, `ui.jsx`; CSS de `src/simple/` y `src/mobile.css` | Lectura de código y build; sin navegador |
| Navegación | `src/lienzos.js`, `navGroups.js`, `routeAliases.js`, `hashRoute.js`, `commandItems.js` | Las 62 rutas escritas en el código resuelven a una pantalla; los alias no hacen ciclos |
| Ronda 4 | `src/reconciliation.js` (3,000 casos al azar contra un conteo por fuerza bruta, sin diferencias), `src/persistentStorage.js`, `src/copiasDb.js`, `src/sync/backend.js`, `server/reconciliationReviews.js`, `src/TusDatos.jsx`, y las partes de `Hoy.jsx`, `Futuro.jsx`, `Organizar.jsx`, `MesPlan.jsx`, `Pasivos.jsx` y `SimpleApp.jsx` que faltaban | Escenarios en Node; supabase-js real con respuestas falsas |
| Ronda 5 | Las páginas del panel clásico (`src/pages/Cuentas.jsx`, `Detalle.jsx`, `Mes.jsx`, `Semana.jsx`, `Dia.jsx`, `Resumen.jsx`, `Balance.jsx`, `Categorias.jsx`, `Ajustes.jsx`, `Ayuda.jsx`, `Proximos.jsx`, `Presupuesto.jsx`, `LiquidityTimeline.jsx`, `FinancialMap.jsx`, `EstructuraCuentas.jsx`, `HorarioCierre.jsx`, `ResetHousehold.jsx`, `AccountActivityDetails.jsx`, `AccountWidgets.jsx`, `Etapas.jsx`, `PropFirms.jsx`) y los componentes sueltos (`Review.jsx`, `BatchAccount.jsx`, `LedgerTools.jsx`, `PaymentPlan.jsx`, `PagoDeuda.jsx`, `DeudaSaldoSugerido.jsx`, `ObligacionesIncompletas.jsx`, `Weekly.jsx`, `SinglePart.jsx`, `TusDatos.jsx`, `DataHealth.jsx`, `txnCapture.js` y otros), más `Pasivos.jsx` 120-280, `MesPlan.jsx` 204-384 y `SimpleApp.jsx` 1-260 | Escenarios en Node con el almacén real |
| Calidad | `server/run-verify.js`, `verify-suites-registradas.js`, las suites citadas, `.github/scripts/patrimonial-release.sh` | `npm test`, `npm run lint`, `npm run typecheck`, grafo de importaciones, código sin uso |

## 3. Escenarios probados

- **Matemática:** transferencias, pagos de deuda y de tarjeta, compras con tarjeta, ahorros, reembolsos, mínimos de deudas saldadas, comparación flotante, 2,000,000 montos aleatorios, límites de semana (29 feb, diciembre a enero), medianoche y cambio de horario, promedios, fondo de emergencia, pronóstico anual con meses faltantes, cierres de mes tardíos.
- **Deudas:** amortización independiente con APR de 0 %, 24.99 % y 30 %, mínimo menor que el interés, pago mayor que el saldo, cuatro deudas con avalancha, bola de nieve e híbrida y pagos extra de $0, $200 y $1,000, atrasos, cuotas, pagos adelantados, deudas con el mismo nombre, APR empatado.
- **Cobros:** quincenal y semanal con 3 y 5 cobros en el mes, días 29 a 31, feriados, Cheque con deudas casi liquidadas.
- **Integración:** renombrar y borrar categorías, renglones, deudas, cuentas de inversión y cuentas; pagar y desmarcar previstos; recurrentes; topes; avisos al cruzar la medianoche; ventana de Próximos; estrategia guardada contra la señal de deuda.
- **Sincronización:** edición contra borrado, mismo id nuevo en dos aparatos, respuesta de subida perdida, «Reemplazar todo» con el aparato atrasado, listas sin id, cuota de almacenamiento llena, conflicto viejo resuelto después de editar.
- **Importación:** extractos de Chase con y sin columna «Type», día y mes ambiguos, fechas imposibles, separadores de miles, paréntesis, reimportación solapada, JSON con tipos incorrectos.
- **Backend:** inventario de RLS, permisos y funciones; restaurar versiones; lote de fallos con un origen desconocido; suscripción push entre dos cuentas; filtro de migraciones destructivas con sentencias reales; tamaño de un hogar grande en jsonb.
- **Rendimiento:** guardar un movimiento en hogares de 360, 5,000 y 15,000 movimientos.

## 4. Lo que no se pudo verificar

| Qué | Por qué | Qué hallazgos quedan abiertos por eso |
|---|---|---|
| **La app en un navegador o en el iPhone** | Este entorno bloquea a propósito la descarga de Chromium para Playwright y no hay Chrome instalado. No se intentó saltar el bloqueo. Por eso no hay capturas, ni axe, ni medidas de desborde, toques, tiempos de apertura o tareas largas. Tampoco se ejecutaron componentes de React: PF-AUDIT-090 y 091 salen de leer los efectos y sus dependencias. | 6 de las 8 sospechas (PF-AUDIT-041, 043, 044, 045, 062, 086) y las notas provisionales de UI y móvil |
| Las 21 suites de navegador que no corren en CI y las 3 que sí (`verify-mobile-audit-browser`, `verify-accessibility-browser`, `verify-perf-browser`) | Mismo motivo | PF-AUDIT-035 |
| **El Supabase real** | Prohibido por el alcance: ni lectura de datos reales ni cambios | No se sabe qué migraciones están aplicadas de verdad, si `ritmo-push` verifica el JWT al desplegarse (PF-AUDIT-069), qué clave usa el reloj, ni si el registro sigue abierto (A13) |
| PostgreSQL 17 de CI | Se usó 16 en local | Ninguno conocido |
| Qué código devuelve hoy Supabase para un JWT vencido | Se probó con supabase-js real y respuestas falsas (PGRST301 y PGRST303 caen igual) | PF-AUDIT-087 queda en sospecha |
| IndexedDB real de Safari con operaciones de más de 10 s | Se probó con un almacén lento falso | PF-AUDIT-086 queda en sospecha |
| La unión de suscripciones (`subscriptionBookMerge`) | Tiene 80 casos de prueba propios en verde; no se auditó aparte | Ninguno conocido |
| Los widgets de Scriptable en un aparato | Solo se leyó su código | — |
| El servidor local SQLite completo | Solo se arrancó para una prueba de paridad; lo demás se comparó leyendo el código | PF-AUDIT-071 |
| Datos reales de Axcel (prior M11) | Fuera de alcance | PF-AUDIT-061 explica una forma en que pudieron nacer filas vacías |

## 5. Estado de `docs/mejoras-existentes-30.md`

Revisado punto por punto contra el código de `a8a6fb8` (el clon no tiene el historial de PRs, así que se juzga solo por el código y las pruebas). **Hecho 29 · Parcial 0 · Sigue abierto 0 · Ya no aplica 1 (#21).** El #21 «solo las emociones de impulso cuentan» quedó superado por tu regla del 18 dic («Feliz sí cuenta»). Lo que sobró del #4 en Retos es PF-AUDIT-092.

| # | título | estado | evidencia (file:line o prueba) | nota |
|---|---|---|---|---|
| 1 | «+ Anotar» abre la hoja, no la pestaña | Hecho | src/simple/Hoy.jsx:370 y :417 `onClick={() => onQuickAdd("variable")}`; src/simple/simple.css:2218 (`.s-hoy-anotar` min-height 44px), :265 (`.s-primary` 44px) | Quedan enlaces a `/hoy/anotar` fuera de Hoy (Organizar.jsx Pendientes, Futuro.jsx:303), fuera del alcance del ítem. |
| 2 | La fecha y la hora se toman al guardar | Hecho | src/simple/GastoRapido.jsx:82-85 `momentoActual` (día nuevo si ya pasó la medianoche), :193-208 (reloj cada 20 s mientras `esAhora`), :318 (se relee al guardar) | Fecha/hora tocadas a mano se respetan (`fechaTocada`). Borrador guarda `fechaTocada` (:279). |
| 3 | La emoción a la vista, sin «Añadir detalles» | Hecho | GastoRapido.jsx:258 `askMood = !planned && direction === "variable"`; chips en :524-541, antes del toggle de detalles :615-624 | No medí en 600 px de alto (sin navegador). |
| 4 | Los topes cuentan lo que no tiene categoría | Hecho | src/simple/topes.js:120-138 `topesSinCategoria`; TopesWidget.jsx:24-31 «+ $X sin categoría … Asignar →»; Hoy.jsx:132, :503; server/verify-topes.js:421-447 (caso «L2-4: $20 sin categoría…») | Criterios cumplidos. El doc también decía que los **retos por categoría** tienen el mismo hueco (conducta.js); eso no se arregló → hallazgo nuevo en findings-r4mejoras.md. |
| 5 | Asignar categoría en un toque | Hecho | src/simple/Organizar.jsx:726-736 (ocupado por fila), :738-763 `assign`, :833 (guarda al elegir), :840 (botón «Asignar» solo si falló), :788 «Asignado a X · quedan N» | |
| 6 | Pagar y Marcar pagado sugieren la cuenta de siempre | Hecho | src/debtPayment.js:89 `ultimaCuentaPago`; src/PagoDeuda.jsx:51; src/simple/pagosFijos.js:332-334; PagosFijos.jsx:54 «· la de tu último pago»; prueba en server/verify-pagos-fijos.js (PASS) | Sin historial devuelve null → «Sin cuenta». |
| 7 | Planear un gasto pide la cuenta | Hecho | src/simple/Futuro.jsx:93-99 `cuentaDelUltimoPlan`, :104, :138-139 (cuenta solo con fecha), :164 `TxnAccountField`; :342/:382 muestran el nombre de la cuenta | Ideas sin fecha siguen sin cuenta. |
| 8 | «Por día» sin renta, deudas ni ahorro | Hecho | src/simple/hoyResumen.js:89-120 `ritmoDisponible` (reserva fijo/deuda/ahorro pendientes); usado por Hoy.jsx:150, ritmoSnapshot.js:212, controlDiario.js:110; server/verify-hoy-resumen.js:133 «L2-8: renta, deuda y ahorro comprometidos; pagar no cambia el ritmo» (pasa) | Misma fórmula para Hoy, widgets y notificaciones. |
| 9 | Editar límites no pierde lo escrito y confirma | Hecho | Organizar.jsx:460 `useDraftGuard(editing && …)`, :463 confirmación al cancelar solo con cambios, :512 «Guardaste N límites» | |
| 10 | Un doble toque no crea dos evaluaciones ni dos metas | Hecho | src/useSubmitLock.js:4-14 (candado en ref); PropFirms.jsx:44, :63-67, :204, :220-245; Equity.jsx:80, :506-517, :556; BotonAccion.jsx:33 «Guardando…» | Error del selector de estado: `cambiar` captura (PropFirms.jsx:62). En fallo, los campos se quedan. |
| 11 | Un movimiento nuevo cae en la semana de su fecha | Hecho | server/txnWriteRules.js:15-24 `newTxnPlacement` (semana desde la fecha), usado en clientStore.js:1073 y server/index.js:1058; check.mjs: semana 2 + fecha 2026-12-24 → `week: 4`; sin fecha → `week: 2` | Al editar, si llegan `week` y `date` juntos gana `week` (txnWriteRules.js:32); ninguna pantalla manda los dos juntos (grep), así que no es un fallo hoy. |
| 12 | «Agregar» en Semana y Día no duplica y confirma | Hecho | src/simple/SemanaDia.jsx:188 `useSubmitLock`, :192 guardia de borrador, :205 `leerMonto`, :229 «Agregado: …», :268 BotonAccion | |
| 13 | Apartar sin botones cuando ya está todo apartado | Hecho | Futuro.jsx:517-538: con `completo` solo «Listo · confirmar pago» y «Corregir lo apartado»; aviso :519-522 «+$X apartado para … · faltan $Y» | Quitar con negativo sigue en el formulario (con «Corregir» si ya está completo). |
| 14 | Editar un monto no lo deja vacío ni en $0 | Hecho | server/txnWriteRules.js:44-49 `editedTxnAmount` (clientStore.js:1175, server/index.js:1140); src/simple/montoEdit.js:10-16 `problemaMonto`; TxnEdit.jsx:209; check.mjs: "", 0, "0", null → «El monto tiene que ser mayor que cero»; fila en blanco (antes null) sigue aceptando vacío | |
| 15 | La tarjeta de Cierre mira la noche que vas a cerrar | Hecho | src/simple/cierreDia.js:49-58 `tarjetaCierre` (usa `cierreDefault`, corte de las 5 AM); Hoy.jsx:114, :452-455 «Anoche…», «Cerrar ayer →» | El día propuesto en sí ya figura en el canon (K083). |
| 16 | Poner o cambiar la emoción después de guardar | Hecho | src/simple/TxnEdit.jsx:233-245 (chips que guardan y se quitan al tocar), :158 (se ve en el detalle) | |
| 17 | Poner «Pagada» guarda la fecha del pago | Hecho | src/clientEntityApi.js:309-318 (`markingPaid` pone la fecha de hoy si falta); server/index.js:777, :785 (lo mismo en SQLite); PropFirms.jsx:63-67 (el botón ya no la pone); server/verify-prop-firms.js:97 (PASS) | Usa la fecha local del aparato (`isoDate(new Date())`), no `state.today`; la prueba la acepta. |
| 18 | Resumen de metas usa el día del panel | Hecho | src/simple/ResumenMetas.jsx:36 `resumenMetas(state, state?.today || undefined)`; verify-resumen-metas pasa | |
| 19 | El día de pago se pone en Pagos fijos | Hecho | src/simple/PagosFijos.jsx:20-36 `DiaDePago` (1-31, guarda en deuda o línea), :213-219; enlaces a Pasivos y a Límites por semana (:192-193, :225-226) | |
| 20 | «Restablecer» en Cheque ya no borra sin preguntar | Hecho | src/paycheckScenario.js:133-147 (`actualizar` solo toca cash/payday, que no están en PAYCHECK_KEYS; `borrar` pide confirmación con la lista de montos); Cheque.jsx:119, :193 | |
| 21 | Solo las emociones de impulso cuentan como impulso | Ya no aplica | src/simple/conducta.js:168 y :194: cualquier emoción sigue contando | Axcel decidió «Feliz sí cuenta» (memoria del canal, 18 dic 2026): toda emoción anotada cuenta como impulso. El comportamiento es el elegido. El punto vecino de Patrones ya está en el canon (K022). |
| 22 | Las líneas semanales no salen como mensuales | Hecho | src/simple/simpleModel.js:186-195 `categoryBars(state, "monthly")` excluye semanales; Organizar.jsx:403-405 (barras mensuales + aviso de semanales); Hoy.jsx:789; check.mjs: mensual `['Comida:200']`, semanal `['Comida:60']`; topes.js:192 usa "all" sin doble conteo (assignToBudget disjunto) | |
| 23 | Arriba y abajo en Pasivos, el mismo mínimo | Hecho | src/simple/deudasEncabezado.js:43 `activeDebtSummary`; src/pages/Deudas.jsx:284 `activeTotalMin` «solo deudas con saldo» | El total de la tabla (Deudas.jsx:428) y los ratios/alertas siguen con `totalMin` de todas → ya está en el canon (K012). |
| 24 | Cada meta y cada criterio enlaza a donde se arregla | Hecho | ResumenMetas.jsx:132 `#goal-<id>` (Equity.jsx:60-67 lo enfoca), :171 (criterios con su `href` de etapas) | No medí los 44 px. |
| 25 | La sincronización recuerda la última vez y si falta subir algo | Hecho | src/sync/cloud.js:172-179 `lastGoodSync` (leído de localStorage), :217-224 (guardado), :277, :936 (al abrir); src/sync/useSyncStatus.js:24-39 (día + hora; «Hay cambios por subir»); SyncCard.jsx:127-128; Mas.jsx:36-37 | Se muestra también en offline/error. |
| 26 | El aviso de respaldo mira la nube y se puede posponer | Hecho | src/backupHistory.js:263-268 (nube al día en 24 h), :280-300 (posponer 7 días en storage), :309-321 (30 días con nube al día); Hoy.jsx:750, :771 | |
| 27 | Límites por semana: candado y avisos | Hecho | src/simple/PresupuestoCompleto.jsx:162 `createLock`, :241 (vacía el nombre solo si se guardó), :139 `PresupuestoAvisos` compartido (src/PresupuestoAvisos.jsx:18-23 sin monto, fijos sin día), :118 semana «pasada» | |
| 28 | «Plan por categoría» en Mes cuenta igual que Límites | Hecho | src/simple/MesPlan.jsx:14 importa `assignToBudget`, :66-90 (mes activo lee `line.spent`; otros meses `assignToBudget`) | |
| 29 | Cambiar la estrategia muestra antes/después, con Deshacer | Hecho | src/simple/DeudasEncabezado.jsx:110-150 (guarda el valor anterior), :286-293 «libre en X (antes Y)» y «Deshacer» | Híbrida pasó a ser una estrategia real que se puede elegir (selector :236-243, nota :197), así que el criterio «no parece elegible» quedó superado por un cambio de diseño. |
| 30 | Fondeo muestra primero las cuentas activas | Hecho | src/pages/PropFirms.jsx:28-30 `turno`/`porTurno` (activas → aprobadas → pago sin contar → pagadas → quemadas, más reciente primero), :56-57, :318-327 «Quemadas (N)» plegadas | Totales salen de `props`, no de la lista ordenada. |

## 6. Garantías y límites

- **Cada hallazgo confirmado se reprodujo** con datos inventados sobre el código real, o es inequívoco al leerlo. Su entrada mínima y su salida están en el informe, para que cualquiera lo repita.
- **Los nombres de archivo de escenarios** que aparecen en el informe (`t2.mjs`, `s9.mjs`, `p3-ambiguous.mjs` y otros) son los scripts propios de la auditoría. No se suben al repo porque este PR es solo de documentos; la evidencia de cada hallazgo basta para rehacerlos.
- **Que una prueba pase no se tomó como prueba de que el módulo funciona.** Hay una suite en verde que fija un valor equivocado (PF-AUDIT-022) y otra que no puede fallar (PF-AUDIT-077).
- **No se rellenó la lista.** Son 114, y ninguno se agregó para llegar a 100. Las categorías con menos hallazgos que su objetivo están explicadas en el resumen del informe.
- **La lista no está cerrada.** Con un navegador, con el iPhone y con las partes de pantallas sin leer, es probable que aparezcan más hallazgos, sobre todo de UI y móvil.

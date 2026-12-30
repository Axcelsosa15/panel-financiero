# Cobertura de la auditoría · Panel Financiero

- **Commit auditado:** `main` `a8a6fb86b0ffdd4f01b08573503414f7c6066248` (30 dic 2026, merge del #705).
- **Qué es:** el registro de lo que se revisó, cómo se revisó y lo que **no** se pudo verificar. Sirve para saber cuánto pesa cada conclusión de [`master-audit-100.md`](master-audit-100.md).

## 1. Cómo se trabajó

| Ronda | Qué se hizo |
|---|---|
| 1. Arquitectura | Lectura de `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, `DATABASE.md`, `TECH_DEBT.md`, `AUDITORIA.md`, `docs/mejoras-existentes-30.md` y `docs/auditoria-r6-detalles-ix.md`. Lista de PRs abiertos y de los últimos cerrados. Línea base: `npm test`, 210 suites en verde. |
| 2 a 9. Búsqueda | Tres rondas con revisores separados por área: matemática base, deudas y proyecciones, sincronización y persistencia, backend y seguridad, integración entre módulos, UI y móvil, casos extremos e importación, pruebas y arquitectura, dinero de inversiones, fondeo y ahorros, y lógica de pantallas. |
| 10. Revalidación | Dos revisores independientes, sin acceso a la conclusión de quien encontró cada hallazgo, volvieron a correr cada prueba e intentaron tumbarla. Después, cada número de línea se volvió a comprobar contra el commit al redactar. |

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
| **La app en un navegador o en el iPhone** | Este entorno bloquea a propósito la descarga de Chromium para Playwright y no hay Chrome instalado. No se intentó saltar el bloqueo. Por eso no hay capturas, ni axe, ni medidas de desborde, toques, tiempos de apertura o tareas largas. | Las 6 sospechas (PF-AUDIT-041, 043, 044, 045, 062, 069) y las notas provisionales de UI y móvil |
| Las 21 suites de navegador que no corren en CI y las 3 que sí (`verify-mobile-audit-browser`, `verify-accessibility-browser`, `verify-perf-browser`) | Mismo motivo | PF-AUDIT-035 |
| **El Supabase real** | Prohibido por el alcance: ni lectura de datos reales ni cambios | No se sabe qué migraciones están aplicadas de verdad, si `ritmo-push` verifica el JWT al desplegarse (PF-AUDIT-069), qué clave usa el reloj, ni si el registro sigue abierto (A13) |
| PostgreSQL 17 de CI | Se usó 16 en local | Ninguno conocido |
| Sesión vencida a mitad de un guardado y desfase de reloj entre aparatos | Necesita un Supabase falso con RPC; no hubo tiempo | Ninguno conocido; queda como pendiente |
| `src/persistentStorage.js` y la espera de 10 s de IndexedDB | Necesita navegador | Ninguno conocido |
| `src/reconciliation.js` a fondo | Tiempo | Ninguno conocido |
| La unión de suscripciones (`subscriptionBookMerge`) | Tiene 80 casos de prueba propios en verde; no se auditó aparte | Ninguno conocido |
| Partes de pantallas largas | Tiempo. Sin leer: `Hoy.jsx` 420-712 y 760-965, `Futuro.jsx` 1-185 y 250-636, `Organizar.jsx` 215-760, `MesPlan.jsx` 1-204 y 432-763, `Pasivos.jsx` 1-120 y 280-558, `SimpleApp.jsx` 260-595 | Puede haber más problemas de pantalla ahí |
| El servidor local SQLite completo | Solo se arrancó para una prueba de paridad; lo demás se comparó leyendo el código | PF-AUDIT-071 |
| Los 30 puntos de `docs/mejoras-existentes-30.md` uno por uno | No se revisaron sistemáticamente. Se cruzaron cuando un hallazgo tocaba el mismo punto | — |
| Datos reales de Axcel (prior M11) | Fuera de alcance | PF-AUDIT-061 explica una forma en que pudieron nacer filas vacías |

## 5. Garantías y límites

- **Cada hallazgo confirmado se reprodujo** con datos inventados sobre el código real, o es inequívoco al leerlo. Su entrada mínima y su salida están en el informe, para que cualquiera lo repita.
- **Los nombres de archivo de escenarios** que aparecen en el informe (`t2.mjs`, `s9.mjs`, `p3-ambiguous.mjs` y otros) son los scripts propios de la auditoría. No se suben al repo porque este PR es solo de documentos; la evidencia de cada hallazgo basta para rehacerlos.
- **Que una prueba pase no se tomó como prueba de que el módulo funciona.** Hay una suite en verde que fija un valor equivocado (PF-AUDIT-022) y otra que no puede fallar (PF-AUDIT-077).
- **No se rellenó la lista.** Quedaron 84 de 100. Las categorías con menos hallazgos que su objetivo están explicadas en el resumen del informe.
- **La lista no está cerrada.** Con un navegador, con el iPhone y con las partes de pantallas sin leer, es probable que aparezcan más hallazgos, sobre todo de UI y móvil.

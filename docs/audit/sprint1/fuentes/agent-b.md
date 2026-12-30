# Agente B — integridad, validación y persistencia en un aparato

Copia de trabajo: `/tmp/aud-b/repo` (copia de `/home/claude/panel-financiero`, sin cambios en el original).
Scripts: `/tmp/aud-b/scripts/` (shim de `localStorage`/`sessionStorage` con `Map` en `shim.mjs`, hogar sintético rico en `build.mjs`).
Servidor local para paridad: `DB_PATH=/tmp/aud-b/srv.db PORT=18787 node server/index.js` desde la copia; todos los datos son sintéticos.
Fecha del reloj en las pruebas: 30-dic-2026.

---

### Dos reemplazos seguidos (restaurar copia o importar JSON) borran para siempre el trabajo de hoy
- Categoría: persistencia
- Severidad: P1
- Estado: Confirmado (camino localStorage); IndexedDB por lectura de código
- Archivo: src/backupHistory.js:155-170 (`recordDailyCopy` pisa la copia del día con `byDay.set(day, entry)`); src/clientStore.js:321-357 (`snapshotCurrent`/`conRespaldo`, un solo hueco de respaldo), 568-575 (`reemplazarHogar` → `persist` → copia del día), 779-793 (`restoreBackupCopy`), 684-701 (`importModel`); src/copiasDb.js:142-153 (mismo pisado por día en IndexedDB)
- Evidencia: `node /tmp/aud-b/scripts/t11-restore-chain.mjs` y `t11b-import-chain.mjs`
  ```
  copias: 2026-12-30:6, 2026-12-29:2, 2026-12-28:1
  antes: {"vivo":true,"copiaHoy":true,"respaldo":false}
  tras restaurar ayer: {"vivo":false,"copiaHoy":false,"respaldo":true}
  tras restaurar anteayer: {"vivo":false,"copiaHoy":false,"respaldo":false}
  copias ahora: 2026-12-30:1, 2026-12-29:2, 2026-12-28:1
  ¿queda SOLO-HOY-QA en algún lugar del almacenamiento? false
  ---
  tras importar JSON 1: respaldo = antes de importar JSON · tiene SOLO-HOY-QA: true
  tras importar JSON 2: tiene SOLO-HOY-QA en algún lado: false
  ```
- Causa raíz: cada reemplazo de hogar hace `persist()`, y `persist()` reescribe la copia automática de HOY con el hogar recién puesto. El estado de hoy anterior queda solo en el respaldo, que tiene un único hueco; el segundo reemplazo pone ahí el resultado del primero. La lista además rotula como «30-dic» una copia que en realidad tiene los datos del 28.
- Impacto: probar dos copias del historial para «buscar la buena», o importar dos JSON equivocados, borra sin aviso todo lo anotado hoy. No queda en el hogar vivo, ni en la copia del día, ni en el respaldo. El servidor Node no tiene este problema: `writeImportBackup` (server/index.js:1545) escribe un archivo nuevo con fecha y hora en cada importación o restauración.
- Solución propuesta: (1) no escribir la copia automática del día cuando el guardado viene de `reemplazarHogar` (o guardarla con otra clave, como «restaurado desde 28-dic»); (2) si la copia de hoy ya existe y difiere del hogar que se va a pisar, guardarla aparte antes del reemplazo (por ejemplo una segunda ranura «antes del primer reemplazo de hoy», que el segundo reemplazo no pisa); (3) rotular en la lista la copia de hoy como «restaurada de …».
- Esfuerzo: M
- Criterio de aceptación: con el script t11 y t11b, tras dos restauraciones o dos importaciones seguidas, el movimiento `SOLO-HOY-QA` sigue recuperable desde Copias o desde Respaldo. La copia del día nunca muestra con fecha de hoy datos de otro día.

### Borrar el mes elegido en «Mes» deja el panel sin mes activo y hace que el JSON descargado ya no se pueda importar
- Categoría: integridad
- Severidad: P1
- Estado: Confirmado (cliente y servidor)
- Archivo: src/clientStore.js:982-997 (`deleteMonth` no toca `settings.monthChoice`); server/index.js:636-651 (igual); server/importModel.js:464-466 (rechaza `monthChoice` que no esté en el plan); server/finance.js:445-452 (si la elección no existe, no cae en AUTO)
- Evidencia: `node t06-monthchoice.mjs` (cliente) y `node t09-monthchoice-server.mjs` (servidor)
  ```
  elijo mes: Ene-2027
  monthChoice tras borrar el mes: Ene-2027 · mes activo: null
  IMPORTAR LA COPIA DESCARGADA FALLA: Ese mes no está en el plan
  clientApi.importModel: Ese mes no está en el plan
  tras volver a AUTO: import OK
  ---
  server monthChoice after delete: Ene-2027
  re-import server's own export.json: 400 Ese mes no está en el plan
  ```
- Causa raíz: `monthChoice` guarda la etiqueta del mes elegido. Borrar ese mes no la limpia. El cálculo no vuelve a AUTO cuando la etiqueta no existe, y el importador sí la valida, así que se rompe la ida y vuelta de exportar e importar.
- Impacto: el panel queda con `activeMonth: null` (KPIs del mes en cero) hasta que la persona cambia el mes a mano. Peor: todos los JSON que descargue mientras tanto quedan inservibles, y solo lo descubre al intentar restaurar, que es justo cuando lo necesita.
- Solución propuesta: en `deleteMonth` (los dos runtimes), si el mes borrado es `monthChoice`, ponerlo en `"AUTO"`. Además, en `compute`, caer en AUTO si la etiqueta no existe. En el importador, normalizar un `monthChoice` inexistente a `"AUTO"` con aviso en vez de rechazar todo el respaldo.
- Esfuerzo: S
- Criterio de aceptación: tras elegir un mes y borrarlo, `settings.monthChoice === "AUTO"`, hay un mes activo, y `normalizeImportModel(exportModel())` no lanza. Se prueba igual por HTTP (`DELETE /api/months/:id` y luego `POST /api/import` con `export.json`).

### El servidor (SQLite) pierde en silencio los cierres de patrimonio, el horario de cierre, el historial de cuotas y los creationId al importar un JSON del navegador
- Categoría: backend / persistencia (paridad)
- Severidad: P2
- Estado: Confirmado
- Archivo: server/db.js:403-495 (`loadModel`) y 512-686 (`replaceModel`): no hay columna ni escritura para `settings.patrimonioMensual`, `settings.cierrePorDia`, `settings.planConfirmationConflicts` ni `cycleHistory`, ni para `creationId` de cuentas, pagos sueltos, ahorros, inversiones, cuentas de inversión y evaluaciones; server/index.js:301-378 (`PATCH /api/settings` ignora `cierrePorDia` sin error); no existe ruta para `corregirCierre`
- Evidencia: `node t03-sqlite-settings.mjs`, `node t15-sqlite-extra.mjs`, `node t12-parity-fields.mjs`
  ```
  after correction: {"mes":"2026-12","meses":{"2026-11":{"deudas":480,...,"corregido":true}}}
  client export->import diffs: (none)
  SQLite replaceModel->loadModel diffs:
  .settings.patrimonioMensual: {...,"corregido":true}}} -> undefined
  .settings.cierrePorDia: [21,21,22,21,23,20,21] -> undefined
  .accounts.0.creationId: "9252…" -> undefined   (igual en propEvals, investmentAccounts, investments, savings, manualPayments)
  reimport into browser keeps patrimonioMensual? undefined
  servidor tras importar: cycleHistory = null
  cierrePorDia → cliente: [21,21,22,21,23,20,21] | servidor: 200 undefined
  cierrePorDia inválido → servidor: 200 (cliente rechaza)
  ruta para corregir cierre en servidor: 404
  ```
- Causa raíz: `normalizeImportModel` conserva estos campos (conserva los ajustes desconocidos), pero el esquema SQLite no tiene dónde guardarlos, y `replaceModel` solo escribe las columnas que conoce. La API de ajustes del servidor no conoce `cierrePorDia` y responde 200 de todas formas.
- Impacto: pasar el hogar del navegador al servidor local (o volver de él con `export.json`) borra el historial de patrimonio mes a mes, incluidas las correcciones a mano de la persona. Esos cierres no se pueden recalcular después, porque los saldos ya cambiaron. También se pierden el horario de cierre del día y el historial de cambios de cuotas. Sin `creationId`, las cuentas y los pagos pierden la identidad estable que usan la unión entre aparatos y las anclas de saldo de deuda (estas tienen un respaldo `v2:` por id, pero los id sí se reutilizan).
- Solución propuesta: añadir una columna `extra_settings_json` (o columnas por clave) para `patrimonioMensual`, `cierrePorDia`, `planConfirmationConflicts` y `automaticPlanMonth`, una tabla o columna para `cycleHistory`, y `creation_id` en las tablas que faltan, con migración aditiva. Hacer que `PATCH /api/settings` rechace claves que no sabe guardar (o que las guarde validadas con `normalizarHorarioCierre`). Añadir una prueba de ida y vuelta cliente → SQLite → cliente que compare los modelos completos.
- Esfuerzo: M
- Criterio de aceptación: con t03 y t15, `diff(normalizado, loadModel(db))` vacío. `PATCH /api/settings {cierrePorDia:[99]}` responde 400, y uno válido se guarda.

### Se puede borrar una cuenta que usa una transferencia prevista, y la cuenta nueva siguiente hereda ese previsto (id reutilizado)
- Categoría: integridad
- Severidad: P2
- Estado: Confirmado (cliente y servidor)
- Archivo: src/clientEntityApi.js:257-274 (`deleteAccount` revisa `txns` y `plans.accountId`, pero no `settings.assistedPlanning.transfers[*].accountId/toAccountId`); server/index.js:716-737 (igual); src/clientStore.js:125-131 y la tabla `account` sin AUTOINCREMENT (id = máximo + 1)
- Evidencia: `node t07-assisted-account.mjs` (cliente) y `node t16-assisted-server.mjs` (servidor)
  ```
  previsto: [{"name":"Traspaso QA","from":1,"to":3,"liquidDelta":0,"pending":1}]
  cuenta 3 borrada sin queja. assistedPlanning.transfers apunta a: [[1,3]]
  tras borrar: [{"name":"Traspaso QA","from":1,"to":3,"liquidDelta":null,"pending":1}]
  nueva cuenta id: 3
  tras crear otra cuenta: [{"name":"Traspaso QA","from":1,"to":3,"liquidDelta":0,"pending":1}]
  --- servidor
  cuentas: [[1,"Banco QA"],[2,"Efectivo QA"],[3,"Cuenta nueva sin relación"]] · previsto apunta a: [[1,3]]
  ```
- Causa raíz: la guarda de `deleteAccount` no conoce las transferencias previstas de la planificación asistida, que viven en `settings.assistedPlanning`. Sin sincronización, los id son máximo + 1, así que la siguiente cuenta recibe el id borrado.
- Impacto: un traspaso previsto «Banco → Ahorro» queda apuntando a nada (liquidez de ese previsto desconocida). Al crear cualquier cuenta nueva, el previsto pasa a mover dinero hacia esa cuenta, que no tiene nada que ver, y vuelve a contar como neutro en la liquidez proyectada sin que nadie lo haya confirmado.
- Solución propuesta: en los dos runtimes, bloquear el borrado («Quita o cambia las transferencias previstas de esa cuenta») o marcar esos previstos como `invalidated`, igual que `invalidateAssistedTransferLinks`. Para los id, no reutilizar el máximo borrado: guardar un `settings.idHighWater` por lista, o usar AUTOINCREMENT en SQLite.
- Esfuerzo: S (guarda) / M (marca de agua de ids)
- Criterio de aceptación: t07 y t16: `deleteAccount(3)` falla con un mensaje claro, o el previsto queda invalidado; una cuenta creada después nunca aparece en un previsto que no se creó para ella.

### Las vistas guardadas de Movimientos se re-enganchan a otra cuenta u otro mes después de borrar y crear
- Categoría: integridad
- Severidad: P3
- Estado: Confirmado
- Archivo: src/clientEntityApi.js:257-274 (`deleteAccount`) y src/clientStore.js:982-997 (`deleteMonth`): no limpian `settings.ledgerViews[*].filter.accountId/fromMonthId/toMonthId`; server/index.js:636-651 y 716-737 (igual, por lectura de código)
- Evidencia: `node t08-ledgerviews.mjs`
  ```
  vista tras borrar cuenta y mes: {...,"fromMonthId":12,"toMonthId":12,"accountId":3,...}
  cuenta nueva: 3 Tarjeta de mi pareja · mes nuevo: 12 Hist May-2030
  la vista «Solo temporal» ahora filtra cuenta 3 y mes 12
  ```
- Causa raíz: las bajas no recorren las referencias numéricas que guardan los ajustes, y los id se reutilizan.
- Impacto: una vista guardada «Solo efectivo de viaje» pasa a mostrar los movimientos de otra cuenta u otro mes sin aviso. Solo afecta lo que se ve (no hay cálculo), pero puede llevar a revisar o editar en masa las filas equivocadas.
- Solución propuesta: al borrar una cuenta o un mes, poner esos filtros en `"all"`/`null` (o quitar la vista) en los dos runtimes. Existe `moves` en ledgerViewsSettings.js:300-335 para remapear; reutilizarlo con un mapeo a «borrado».
- Esfuerzo: S
- Criterio de aceptación: t08: tras borrar, `filter.accountId === "all"` y `fromMonthId/toMonthId === null`; la vista no apunta a la cuenta ni al mes nuevos.

### Importar JSON acepta transferencias rotas: una sola pata (dinero que aparece), patas con montos distintos, o dos transferencias con el mismo grupo (borrar una borra las dos)
- Categoría: integridad / validación
- Severidad: P2
- Estado: Confirmado
- Archivo: server/importModel.js:338-375 (valida `transferLeg` ∈ {out,in} pero no que cada `transferGroupId` tenga exactamente una pata out y una in, del mismo monto > 0 y en cuentas distintas); src/clientStore.js:1189-1205 (`deleteTxn` borra todo el grupo); src/dataHealth.js no detecta patas huérfanas
- Evidencia: `node t05-transfer-import.mjs`
  ```
  ORIGINAL        {"liquid":1013.16,"netWorth":813.16,"accounts":[["Banco A",1013.16],["Tarjeta B",-70]]}
  solo pata 'in'  {"liquid":1063.16,"netWorth":863.16,...}
  patas 50/5000   {...,"accounts":[["Banco A",1013.16],["Tarjeta B",-5020]]}
  live patch of one leg keeps both equal: [ 5000, 5000 ]
  grupo compartido: patas antes 4 → después de borrar UNA transferencia de $30: 0
  ```
  (t02 también muestra aceptado: monto 0 en las dos patas y `section:"transferencia"` sin grupo.)
- Causa raíz: la escritura en vivo garantiza las dos patas (`createTransfer`, `patchTxn` y `deleteTxn` las tratan juntas), pero el importador valida cada fila por separado y no la invariante del grupo.
- Impacto: un respaldo combinado a mano o hecho por otra herramienta entra sin error y descuadra los saldos: +$50 de patrimonio que no existen, o una tarjeta que debe $5,000 de más. Borrar una transferencia de un grupo compartido borra también la otra.
- Solución propuesta: en `normalizeImportModel`, agrupar por `transferGroupId` y exigir exactamente {out, in}, el mismo `amount` > 0, `accountId` distintos y no nulos, y el mismo mes. Rechazar `section:"transferencia"` sin grupo, y un grupo en una sección que no sea transferencia. Añadir el mismo chequeo a `dataHealth` para hogares que ya lo tengan.
- Esfuerzo: S
- Criterio de aceptación: los cinco casos de t05/t02 se rechazan con un mensaje que nombra el grupo; el respaldo exportado por la app sigue entrando.

### Importar JSON acepta valores que la app rechaza al escribir (nombres de deuda repetidos, negativos, fechas imposibles, tipos inventados) y descarta en silencio previstos sin nombre
- Categoría: validación (paridad import ↔ escritura en vivo)
- Severidad: P2
- Estado: Confirmado
- Archivo: server/importModel.js:164-171 (`extraPayment`/`emergencyFund` con `Number()`: aceptan negativos y 3 decimales), 174-181 (categorías: grupo y nombre sin validar), 183-211 (deudas: nombre vacío o repetido; `collectionDate`, `settlementDeadline`, `status` e `inCollection` tal cual), 226-237 (meses: `kind` libre, etiqueta repetida), 239-249 (cuentas: `kind` y nombre libres, repetidos), 259-273 (prop: `status` y fechas libres), 287-318 (inversiones: `assetClass` libre; metas: `targetDate` libre), 405 (`.filter((plan) => plan.name)`: descarta sin aviso)
- Evidencia: `node t02-import-accepts.mjs` (30 de 31 casos «ACEPTADO») y `node t14-import-impact.mjs` / `t18-monthkind.mjs`
  ```
  base: {"totalPaid":35,"totalBalance":500,"rows":[["Visa QA",35]],...}
  deuda con nombre repetido importada: {"totalPaid":0,"totalBalance":1000,"rows":[["Visa QA",0],["Visa QA",0]],...}
  extraPayment=-20 importado: settings -20      | la escritura en vivo lo rechaza: El monto no puede ser negativo
  fechas imposibles guardadas tal cual: 2026-02-30 ayer   | en vivo: Fecha no válida
  kind 'Plan' (mayúscula): {"activo":null,...}   (el mes de diciembre deja de existir como mes del plan)
  ```
  Prueba de paridad en vivo, cliente contra servidor, `t10-parity.mjs`: 71 operaciones y 0 diferencias. La escritura en vivo es coherente en los dos runtimes; el hueco está solo en la importación.
- Causa raíz: `normalizeImportModel` usa sus propias lecturas tolerantes (`?? null`, `String(...)`) en vez de los mismos parsers y enums que usa la escritura (`optionalDate`, `ACCOUNT_KINDS`, `GROUPS`, `PROP_STATUSES`, `ASSET_CLASSES`, `optionalUserAmount`, unicidad de nombre de deuda).
- Impacto: un JSON editado a mano o hecho por otra herramienta (por ejemplo `kind:"Plan"` con mayúscula) entra sin error y deja datos que la app nunca habría escrito. Dos deudas con el mismo nombre hacen que sus pagos dejen de contar (`totalPaid` de 35 a 0) y duplican el saldo. Un mes con `kind` mal escrito deja el panel sin mes activo. Las fechas imposibles quedan guardadas y luego fallan al editar. Un previsto sin nombre desaparece del respaldo sin avisar.
- Solución propuesta: reutilizar en `normalizeImportModel` los mismos parsers y enums de server/fieldParsers.js. Rechazar con un mensaje por fila (o normalizar con aviso, por ejemplo `kind` en minúsculas). Exigir nombres de deuda únicos, como `createDebt`. Cambiar el `.filter(plan => plan.name)` por un error («Previsto sin nombre en la fila N»).
- Esfuerzo: M
- Criterio de aceptación: t02 rechaza todos los casos menos los legítimos; t14 rechaza la deuda repetida. Las suites de importación (`verify-import*.js`) y el respaldo real exportado siguen entrando.

### Sin IndexedDB, un hogar de más de ~1.5 MB se queda sin copias automáticas, sin aviso
- Categoría: persistencia
- Severidad: P3
- Estado: Confirmado (camino localStorage; el camino IndexedDB no tiene este tope)
- Archivo: src/backupHistory.js:8 (`HISTORY_MAX_CHARS = 1_500_000`), 175-180 (devuelve `too-large` sin escribir); src/clientStore.js:273-291 y 186-193 (`persist` y el respaldo de `copiarDiaAhora` ignoran ese estado); nadie consume `too-large` (grep vacío)
- Evidencia: `node t19-bigcopy.mjs`
  ```
  tamaño del hogar: 2.22 MB
  copias automáticas: [] · clave historial: false
  ```
- Causa raíz: el tope protege la cuota del hogar vivo, pero cuando una sola copia lo supera no se guarda ninguna y el resultado no llega a la interfaz.
- Impacto: en navegadores o modos sin IndexedDB (o cuando IndexedDB falla y se usa el respaldo en localStorage), un hogar con varios años de movimientos no tiene historial de copias, y Copias se ve vacío sin explicación.
- Solución propuesta: propagar `too-large` a `storageStatus()` y mostrar «Tu hogar es muy grande para copias automáticas en este navegador: descarga el JSON». Opcionalmente, guardar una copia comprimida, o solo la de la semana.
- Esfuerzo: S
- Criterio de aceptación: con t19, el estado expone que no hay copias por tamaño y la pantalla de copias lo dice.

---

## Cobertura

**Leído:** AGENTS.md; src/clientStore.js (1-1468 por rangos: ids, persist, undo, respaldo, import, mes, transferencia, txn, pagos, planes, recurrentes, ajustes); src/clientEntityApi.js (deudas, categorías, presupuesto, cuentas, inversiones, metas, ahorros); src/clientModel.js (`migrateModel`, `renameUses`); server/fieldParsers.js, server/txnWriteRules.js, server/importModel.js (completo por rangos), server/undoHistory.js, server/db.js (esquema y load/replace), server/index.js (undo, settings, deudas, categorías, presupuesto, meses, cuentas, transferencias, txns, pago de plan, import/export/backups), server/plansJournal.js (ids y planes), server/reconciliationReviews.js (`invalidateDeletedReviews`, `resolveExclusions`), server/ledgerViewsSettings.js, src/backupHistory.js, src/copiasDb.js (copia del día y respaldo), src/downloadBackup.js, src/draftGuard.js, src/useDayRollover.js, src/storageSafety.js (`writeModel`), src/debtBalanceAnchor.js (cabecera), src/debtPaymentSubmission.js, src/batch.js, src/banco/aplicar.js (dedupe).

**Corrido (todo en /tmp/aud-b/scripts):** t01/t03/t15 (ida y vuelta cliente→import→SQLite), t02 (31 mutaciones de JSON), t04 (doble envío: `payPlan`, `deleteTxn`, `setAsidePlan`), t05 (transferencias rotas), t06/t09 (mes elegido borrado, cliente y HTTP), t07/t16 (previsto asistido y borrado de cuenta, cliente y HTTP), t08 (vistas guardadas), t10 (paridad de validación: 71 operaciones, cliente contra servidor HTTP), t11/t11b (cadena de restauraciones e importaciones), t12 (paridad de campos: mood al pagar un previsto, `cierrePorDia`, ruta de corregir cierre), t13 (deshacer tras sync con edición, baja y alta remotas), t14 (impacto de importar datos inválidos), t17 (pagos sueltos vacíos, sin fecha o huérfanos), t18 (`kind` del mes), t19 (copias de un hogar grande).

**Verificado sin hallazgo:**
- Paridad de validación en vivo cliente ↔ servidor: 0 diferencias en 71 casos (NaN, Infinity, negativos, más de 2 decimales, `1e3`, `0x10`, `1.234`, tope de $100M, fechas imposibles y fuera del mes, hora 24:00, semana 5, enums, nombres vacíos o repetidos, APR fuera de rango, cuentas o metas inexistentes).
- Atomicidad de `mutate`/`mutateDestructive` en el cliente: si `fn` lanza, no se guarda nada y el registro de deshacer se revierte. Las rutas del servidor que tocan varias tablas usan `tx()`.
- Doble envío: `payPlan` x2 (el segundo falla), `deleteTxn` x2 (el segundo falla, un solo deshacer), `createMonth`/`createDebt`/`createAccount`/`createBudget` repetidos fallan por duplicado. `setAsidePlan` suma dos veces, por diseño.
- Deshacer: tras una sync con edición, baja y alta remotas, restaura lo borrado y conserva lo remoto (t13). Otra escritura invalida la foto. `editInstallment` y `reviewDuplicate` (exclude/restore) la limpian. El grupo de deshacer se cierra en `finally` (App.jsx:698).
- Reutilización de id en txns ya cubierta por firmas (`pairKey`, claves `c:`/`v2:` del ancla de saldo, `unlinkDeletedTxns`). Las bajas de meta y de cuenta de inversión limpian sus referencias en los dos runtimes.
- La importación del banco deduplica por `bank.ref`.

**No verificado:**
- El camino IndexedDB real (no hay `fake-indexeddb` en node_modules): el hallazgo de la cadena de restauraciones se afirma ahí solo por lectura de `guardarCopiaDelDia`/`guardarRespaldo`.
- `useDayRollover` y `draftGuard` en un navegador (son hooks de React; solo se leyeron).
- `usarDescartado` (resolver choques de sync), que escribe en crudo los campos que el editor no conoce: es zona de sync, no se probó.
- JSON enorme contra cuota real del navegador: solo se leyó `writeModel` (atómico por `setItem`).
- La resincronización con Supabase de los datos importados.

**Aviso de proceso:** al terminar paré el servidor de prueba con `pkill -f "node server/index.js"`. Ese patrón también habría parado cualquier otro servidor del panel que estuviera corriendo en esta máquina con la misma línea de comando. Después del pkill no quedaba ninguno; no sé si antes había otro aparte del mío.

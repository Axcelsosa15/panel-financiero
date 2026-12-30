# Hallazgos — integración entre módulos (worker "integration")
Commit a8a6fb86. Repro scripts en /tmp/audit-integration/scripts (harness.mjs carga src/clientStore.js en node con un localStorage en memoria; hogar sintético, fecha real 2026-12-30).

### Renombrar una categoría de gastos renombra también los pagos de deuda con ese nombre y los despega de la deuda
- Categoría: Integración entre módulos
- Severidad propuesta: P0
- Estado: Confirmado
- Dónde: src/clientEntityApi.js:131-153 (patchCategory, bucle `for (const txn of model.txns)` + `ownName`); server/finance.js:499-503 (pagos de deuda = mismo nombre); Categorías / Presupuesto → Pasivos, Próximos, Pagos fijos, Calendario
- Evidencia: `node /tmp/audit-integration/scripts/s9.mjs` — deuda «Carro» (saldo 5000, mínimo 300, día 31), categoría variable «Carro», mov. deuda «Carro» 300 y variable «Carro» 40. Renombrar la categoría VARIABLE «Carro»→«Gasolina»:
  `before {"totalPaid":340,"balanceAfter":4660,"paidInDueMonth":300,"status":"Pagado ✓","upcoming":[["Carro","2026-12-31",0,"Pagado ✓"]],"txns":["deuda:Carro:300","variable:Carro:40"]}`
  `after  {"totalPaid":0,"balanceAfter":5000,"paidInDueMonth":0,"status":"Pendiente","upcoming":[["Carro","2026-12-31",300,"Pendiente"]],"txns":["deuda:Gasolina:300","variable:Gasolina:40"]}`
- Actual vs esperado: el pago de $300 del préstamo pasa a llamarse «Gasolina» y la deuda vuelve a «Pendiente», Próximos vuelve a pedir $300 mañana y el saldo tras pago sube a 5000. Esperado: renombrar una categoría variable no toca movimientos de la sección `deuda` (el nombre ahí es el acreedor).
- Causa raíz: el renombrado «cruzado» solo protege secciones que tengan categoría o renglón de presupuesto con el nombre viejo (`ownName`), no mira `model.debts`; la sección `deuda` se identifica por `debt.name`.
- Impacto: dinero: invita a pagar dos veces una cuota ya pagada; la deuda pierde su historial de pagos (totalPaid, % pagado, estado). Condiciones: una categoría de gasto con el mismo nombre que una deuda (p. ej. «Carro», «Casa», «Celular»), y se renombra la categoría.
- Arreglo recomendado: en `ownName(section)` (cliente) y en el `UPDATE txn` de server/index.js:536-539 (servidor, mismo fallo) tratar `section==="deuda"` como propia si existe `model.debts.some(d=>d.name===category.name)`; o directamente excluir `txn.section==="deuda"` del renombrado cruzado (como ya se excluye `transferencia`). Mismo cambio en la ruta del servidor si existe equivalente.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; riesgo bajo; revisar server/index.js patch de categoría para paridad.
- Criterio de aceptación + prueba que lo verificaría: s9.mjs tras el cambio deja `deuda:Carro:300` y la deuda sigue «Pagado ✓»; añadir caso a verify-recurring/verify de categorías.
- Puntuación (0-100 each): financiero 80, integridad 85, funcional 70, frecuencia 30, UX 60

### Un gasto variable/fijo/ahorro con el mismo nombre que una deuda cuenta como pago de esa deuda
- Categoría: Lógica de negocio
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/ledgerRules.js:50-54 (`countsTowardDebtPaid` acepta cualquier sección salvo ingreso/transferencia/compra con tarjeta); server/finance.js:499-503, 586-619 (totalPaid, balanceAfter); Pasivos / Deudas
- Evidencia: mismo s9.mjs, estado «before»: deuda «Carro» con un pago real de $300 (sección deuda) y un gasto variable «Carro» de $40 (gasolina): `totalPaid: 340, balanceAfter: 4660` (5000-340).
- Actual vs esperado: el gasto de gasolina reduce el «Saldo tras el pago del mes» y suma a «Pagado» y % pagado de la deuda. Esperado: solo movimientos de la sección `deuda` (o enlazados explícitamente) cuentan como abono; el vencimiento (allocateNamedPayments, finance.js:262-271) ya exige `section==="deuda"` o monto exacto ±3 días, así que Pasivos y Próximos usan reglas distintas para el mismo pago.
- Causa raíz: el vínculo deuda↔movimiento es solo por nombre en todas las secciones de gasto.
- Impacto: saldo de deuda subestimado, plan de salida/simulador con base equivocada. Condiciones: categorías o conceptos que coinciden con el nombre de una deuda (frecuente con nombres genéricos: «Carro», «Casa», «Teléfono»).
- Arreglo recomendado: en `recordedDebtTxns` exigir `txn.section==="deuda"` (o aplicar el mismo criterio cruzado estricto que allocateNamedPayments: monto exacto y fecha cercana a un vencimiento). Ajustar verify-ledger-rules.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M; puede cambiar totales históricos de hogares que anotaron pagos en `fijo`; ofrecer aviso.
- Criterio de aceptación + prueba que lo verificaría: con s9 «before», totalPaid=300 y balanceAfter=4700.
- Puntuación (0-100 each): financiero 70, integridad 60, funcional 55, frecuencia 35, UX 40

### Renombrar una deuda renombra categorías, renglones de presupuesto y gastos de OTRAS secciones con el mismo nombre
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: src/clientEntityApi.js:75-80 (patchDebt → `renameUses(model, debt.name, name)` sin `section`); src/clientModel.js:251-262 (rama sin sección: todos los txns, budgetLines y categories de cualquier grupo); Pasivos → Categorías, Presupuesto/Límites, Mes
- Evidencia: `node /tmp/audit-integration/scripts/s7.mjs` — deuda «Carro», categoría variable «Carro», renglón variable «Carro» $150, gasto variable «Carro» $40; renombrar la DEUDA a «Préstamo auto»:
  `{"categories":["Alimentos","Préstamo auto"],"budget":["variable:Préstamo auto"],"txns":["variable:Préstamo auto"]}`
- Actual vs esperado: la categoría de gasolina, su límite y sus gastos pasan a llamarse como el préstamo. Esperado: renombrar la deuda solo toca la sección `deuda` (txns deuda, renglones deuda, planes deuda, manualPayments).
- Causa raíz: renameUses sin `section` es global por nombre.
- Impacto: la categoría variable desaparece de los selectores con su nombre real; combinado con el hallazgo anterior, sus gastos quedan sumando a la deuda. Condiciones: nombre de deuda = nombre de categoría/renglón de otra sección.
- Arreglo recomendado: llamar `renameUses(model, old, new, { section: "deuda" })` y, aparte, renombrar `manualPayments.debtName` (la rama con sección no lo hace hoy). Revisar la ruta de servidor equivalente.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; verify-recurring.js:233 usa la firma con "deuda" como 4º arg posicional (no surte efecto: renameUses espera un objeto) — corregir también la prueba.
- Criterio de aceptación + prueba que lo verificaría: s7.mjs deja `categories:["Alimentos","Carro"]`, `budget:["variable:Carro"]`, `txns:["variable:Carro"]`.
- Puntuación (0-100 each): financiero 45, integridad 75, funcional 55, frecuencia 25, UX 50

### Renombrar un renglón de Presupuesto/Límites deja sus gastos huérfanos («sin línea») y el renglón en $0
- Categoría: Integración entre módulos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: src/presupuestoRename.js:25-45 (renameBudgetLine, usado en src/simple/PresupuestoCompleto.jsx:202 y src/pages/Presupuesto.jsx:272) → src/clientEntityApi.js:192-215 (patchBudget solo cambia `line.name`); server/index.js:580-605 igual
- Evidencia: `node /tmp/audit-integration/scripts/s3.mjs` — renglón variable «Alimentos» $300 con gasto «Alimentos» $120; renombrar el renglón a «Supermercado»:
  `before {"line":["Alimentos",120,"OK"],"unplanned":{"total":0,"rows":[]}}`
  `after  {"line":["Supermercado",0,"OK"],"unplanned":{"total":120,"rows":[{"name":"Alimentos","amount":120}]},"cats":["Alimentos"],"txns":["Alimentos"]}`
- Actual vs esperado: el límite renombrado dice $0 gastado y el aviso «Gastaste $120 sin línea» aparece; la categoría «Alimentos» sigue en los selectores, así que los gastos nuevos tampoco caen en «Supermercado». Topes de día/semana (settings.topes, por nombre) siguen en «Alimentos». Esperado: el renombre del renglón se comporta como el de la categoría (arrastra txns del grupo, categoría, topes, reglas, retos, planes) o la UI avisa/impide y manda a Categorías.
- Causa raíz: dos caminos de renombre con reglas distintas (patchCategory usa renameUses; patchBudget no). Relacionado con prior B7/TD21 («ligadas por nombre»), que sigue abierto; este camino concreto no está listado.
- Impacto: Límites/Hoy/Retos muestran margen falso (renglón a $0 → «te queda todo»). Condiciones: editar el nombre en la tabla de Límites.
- Arreglo recomendado: en patchBudget, si cambia `name` y existe categoría del mismo grupo con el nombre viejo, aplicar el mismo renombre que patchCategory (o llamar a patchCategory); si hay otros renglones con el nombre viejo, preguntar.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M; paridad servidor.
- Criterio de aceptación + prueba que lo verificaría: s3.mjs «after» muestra `["Supermercado",120,...]` y unplanned 0.
- Puntuación (0-100 each): financiero 55, integridad 60, funcional 65, frecuencia 45, UX 60

### Pagar una deuda baja el Patrimonio neto: el efectivo baja pero «Deudas» no
- Categoría: Integración entre módulos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/finance.js:1314-1320 (balance.debts usa `owedBalance(row)` = currentBalance guardado) vs server/finance.js:605-619 (Pasivos calcula `balanceAfter`); consumidores src/simple/patrimonioResumen.js:42, src/master/patrimonialSummary.js:51-61, src/trazaCuentas.js:330, src/etapas.js:105
- Evidencia: `node /tmp/audit-integration/scripts/s2.mjs` — Banco 2000, deuda Visa 1000 (saldo confirmado hoy). Pago deuda «Visa» $100 hoy desde Banco:
  `before    {"liquidToday":2000,"debts":1000,"netWorthToday":1000,"balanceAfter":1000}`
  `after txn {"liquidToday":1900,"debts":1000,"netWorthToday":900,"balanceAfter":900,"totalPaid":100}`
- Actual vs esperado: Pasivos dice «Saldo tras el pago 900», pero Patrimonio/Balance suman deuda 1000 y el patrimonio cae $100 por un movimiento que solo pasa dinero de una cuenta a una deuda. Esperado: patrimonio 1000 (usar balanceAfter cuando no es null, o mostrar explícitamente «deuda pendiente de actualizar»).
- Causa raíz: Balance/Patrimonio leen el saldo de estado de cuenta; los pagos posteriores al ancla solo se descuentan en Pasivos.
- Impacto: cifra principal de Patrimonio subestimada en la suma de pagos del mes hasta que la persona reescribe el saldo; cierres de patrimonio mensual (patrimonioMensual.js) pueden congelar el número malo. Condiciones: cualquier pago de deuda después de confirmar el saldo.
- Arreglo recomendado: en `balance.debts` usar `row.balanceAfter ?? owedBalance(row)` (con max 0) y exponer un flag cuando se usa el saldo guardado; mismo criterio en patrimonialSummary.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S-M; revisar goldens de patrimonio y cierres.
- Criterio de aceptación + prueba que lo verificaría: s2.mjs «after» netWorthToday=1000, debts=900.
- Puntuación (0-100 each): financiero 75, integridad 55, funcional 60, frecuencia 85, UX 60

### Transferir a la tarjeta ligada a una deuda no cuenta como pago: Próximos sigue cobrando y el patrimonio baja
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: server/ledgerRules.js:50-53 (transferencias nunca cuentan); server/debtAccountLink.js (la liga deuda↔tarjeta es solo visual, src/pages/Cuentas.jsx:372); Cuentas › Transferir → Pasivos, Próximos, Patrimonio
- Evidencia: `node /tmp/audit-integration/scripts/s10.mjs` — Banco 2000, cuenta tarjeta «Visa card» ligada a deuda «Visa» 1000 (mín. 50, día 31). Transferir Banco→Visa card $200:
  `after transfer {"accts":[["Banco",1800],["Visa card",-200]],"liquid":1800,"debts":1000,"nw":800,"totalPaid":0,"status":"Pendiente","up":[["2026-12-31",50,"Pendiente"]]}`
  Si además se anota el pago por «Pagar deuda» (deuda txn desde Banco) el banco baja otros $200 (1600) y nw 600.
- Actual vs esperado: la tarjeta muestra -200 (abono) en Cuentas, pero la deuda ligada no se entera; Próximos y Pagos fijos piden el mínimo de mañana. Esperado: un abono a la cuenta tarjeta ligada se reconoce como pago de su deuda (o la transferencia a una tarjeta ligada se bloquea/redirige a «Pagar deuda»).
- Causa raíz: dos representaciones de la misma tarjeta (cuenta tipo tarjeta + deuda) sin regla que las concilie.
- Impacto: riesgo de doble pago o de doble registro que duplica la salida de efectivo. Condiciones: la persona paga la tarjeta con «Transferir» (camino natural en Cuentas).
- Arreglo recomendado: en countsTowardDebtPaid/allocateNamedPayments aceptar la pata `in` de una transferencia cuya cuenta destino es `debt.accountId`; o en Transferir detectar tarjeta ligada y ofrecer «Registrar como pago de Visa».
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M.
- Criterio de aceptación + prueba que lo verificaría: s10.mjs tras transferencia → status «Pagado ✓», upcoming remaining 0.
- Puntuación (0-100 each): financiero 55, integridad 45, funcional 50, frecuencia 40, UX 50

### Borrar el pago de un previsto y anotar otro gasto vuelve a marcar el previsto como pagado (id reutilizado)
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: src/clientStore.js:1189-1205 (deleteTxn no limpia `plan.paidTxnId`), src/clientStore.js:125-131 (nextId = max+1; sin nube `idFloor` es 0, src/sync/cloud.js:391/935), server/finance.js:1221 (unlinkDeletedTxns solo al calcular, no se persiste); server/index.js:1161-1181 + server/db.js:90-91 (`id INTEGER PRIMARY KEY` sin AUTOINCREMENT: SQLite también reutiliza el rowid máximo); Futuro / Próximos / Liquidez / Mes
- Evidencia: `node /tmp/audit-integration/scripts/s13.mjs`
  `paid: plan.paidTxnId 1 txn 1`
  `after delete txn: pending [ [ 'Seguro carro', 'por_apartar' ] ] stored paidTxnId 1`
  `after new unrelated txn id 1 pending [] paid [ [ 'Seguro carro', 1, '2026-12-30' ] ]`
- Actual vs esperado: tras borrar el pago, el previsto vuelve a pendiente (bien), pero el siguiente gasto cualquiera (Alimentos $12.50) recibe el mismo id y el previsto «Seguro carro $300» vuelve a «pagado», enlazado a ese gasto, y desaparece de Futuro, Próximos y del pronóstico de caja. Esperado: el previsto sigue pendiente.
- Causa raíz: el vínculo plan→movimiento es un id numérico reutilizable y la limpieza (`unlinkDeletedTxns`) solo se aplica en lectura o en la siguiente mutación de planes, no al borrar el movimiento ni el mes.
- Impacto: obligación real ($300) desaparece del radar sin aviso. Condiciones: hogar local o servidor SQLite (sin nube activa); borrar el movimiento con el id más alto (lo normal: el último anotado) o borrar un mes; luego anotar cualquier cosa.
- Arreglo recomendado: en deleteTxn, deleteTransfer, deleteMonth (cliente y servidor) aplicar `model.plans = unlinkDeletedTxns(...)` y persistirlo; mejor aún, guardar en el plan también el `creationId` del movimiento y exigir que coincida (unlinkDeletedTxns/buildPlans). Para SQLite, AUTOINCREMENT o comprobar identidad.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S para la limpieza; M para enlazar por creationId (migración de planes ya pagados).
- Criterio de aceptación + prueba que lo verificaría: s13.mjs termina con el previsto en `pending` y `stored paidTxnId null`.
- Puntuación (0-100 each): financiero 70, integridad 80, funcional 65, frecuencia 35, UX 55

### Los recurrentes («Repetir cada mes») no aparecen en Próximos, Pagos fijos, Calendario ni Liquidez
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: server/recurring.js (reglas + borradores) solo se leen en src/simple/MesPlan.jsx:341-490; `grep -l recurring` sobre server/finance.js, src/cashForecast.js, src/liquidityTimeline.js, src/financialMap.js, src/simple/pagosFijos.js, src/proximosStats.js → sin resultados
- Evidencia: `node /tmp/audit-integration/scripts/s12.mjs` — fijo «Vivienda» $450 el 5-dic con repeatMode "monthly":
  `{"rules":[["Vivienda","monthly",450]],"drafts":[["2026-12-05","confirmed",1]],"upcoming":[],"plansPending":0}` (hoy 30-dic; el cargo del 5-ene no está en ninguna lista de próximos).
- Actual vs esperado: la persona declaró que se repite, pero Próximos dice «Nada que pagar», el calendario está vacío y Liquidez no lo descuenta. Esperado: la próxima ocurrencia de cada regla activa aparece (como «por confirmar») en Próximos/Calendario/Liquidez, sin duplicar si ya hay renglón fijo con día o previsto del mismo nombre.
- Causa raíz: el motor de recurrentes vive aparte; sus borradores solo se crean al abrir/crear el mes y solo Mes los lee.
- Impacto: pronóstico de caja optimista en la suma de los recurrentes del horizonte. Condiciones: recurrentes sin renglón fijo con día de pago equivalente.
- Arreglo recomendado: exponer en el estado las ocurrencias de `occurrencesInMonth` para el horizonte de Próximos (30 días) y sumarlas en upcoming/cashForecast con la misma deduplicación por nombre que usa subscriptionPlanBridge.candidates.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M.
- Criterio de aceptación + prueba que lo verificaría: s12.mjs → upcoming contiene «Vivienda 2027-01-05 450».
- Puntuación (0-100 each): financiero 50, integridad 30, funcional 55, frecuencia 50, UX 50

### Hábito (Hoy) ignora las emociones de los gastos; Patrones sí las cuenta como impulso
- Categoría: Lógica de negocio
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/simple/conducta.js:254-268 (`habito` solo lee marcas de Cierre) vs 160-196 (`patrones`: un día con emoción y sin Cierre = impulsivo); regla del proyecto: toda emoción etiquetada, Feliz incluida, cuenta como impulso
- Evidencia: `node /tmp/audit-integration/scripts/s11.mjs` — 14 cierres «planeado» (1-14 dic), gasto «Feliz» el 20-dic sin cierre y otro «Feliz» el 10-dic (cierre planeado):
  `patrones {"dias":15,"impulsoDias":1,"emociones":[{"id":"feliz","total":90,"count":2}]}`
  `habito {"registrados":14,"impulsivos":0,"planeados":14}`
- Actual vs esperado: la tarjeta Hábito dice 14/14 planeados y 0 impulsivos en 30 días; Patrones del mismo periodo cuenta 15 días y 1 impulsivo, y $90 de gasto con emoción. Esperado: misma definición de «día registrado/impulsivo» en ambas (al menos sumar a Hábito los días con gasto etiquetado y sin Cierre). Además el 10-dic (Cierre «planeado» + gasto Feliz) queda como día planeado en ambas: el Cierre pisa la etiqueta del gasto, lo que choca con la regla «Feliz sí cuenta» a nivel de día.
- Causa raíz: dos funciones con reglas propias en el mismo archivo.
- Impacto: mensaje de progreso más optimista que los datos. Condiciones: anotar emoción en gastos sin cerrar el día.
- Arreglo recomendado: extraer la construcción de `estado` (marcas + respaldo por emoción) de `patrones` y reutilizarla en `habito`; decidir y documentar si un gasto con emoción convierte un día «planeado» en «ambos».
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: s11.mjs → habito.registrados=15, impulsivos≥1.
- Puntuación (0-100 each): financiero 5, integridad 20, funcional 35, frecuencia 50, UX 35

### Suscripciones (PRs #700-#705) no tienen ninguna superficie y no se enteran de cambios en cuentas/categorías
- Categoría: Integración entre módulos
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/api.js:105-107 y src/clientStore.js:1384-1418 (changeSubscription, previewSubscriptionPlan, createSubscriptionPlan) — `grep -rn "changeSubscription\|previewSubscriptionPlan\|createSubscriptionPlan\|subscriptionsV1" src --include=*.jsx` no devuelve nada; solo sync/merge.js y cloud.js tocan el libro. src/clientEntityApi.js:271-288 (deleteAccount) y :131-153 (patchCategory) no tocan `settings.subscriptionsV1`; server/subscriptionPlanBridge.js:40-46, 141-143 (cuenta por `accountCreationId`), 162 (`blocked` excluye el solapamiento con renglones de presupuesto)
- Evidencia: código citado. Escenarios derivados: (1) borrar la cuenta del contrato → `actualAccount` devuelve `{ok:false}` y todo ciclo queda «La cuenta del contrato no tiene una identidad confirmada» para siempre; (2) renombrar la categoría «Streaming» → el contrato sigue con `category:"Streaming"`, el previsto nace con esa categoría y al pagarlo (planPayment usa `plan.category` como nombre) el gasto cae «sin línea»; (3) un renglón fijo «Netflix» con día de pago (ya es vencimiento en Próximos) no bloquea crear el previsto «Netflix» → aparece en Próximos como gasto fijo y en Futuro como previsto.
- Actual vs esperado: la función existe solo como API y en la sincronización; nadie puede crear ni ver contratos. Esperado: o bien una pestaña/entrada (regla: no quitar features, así que añadir acceso) o marcarla explícitamente como inacabada; y que borrar cuenta / renombrar categoría actualicen o avisen en los contratos.
- Causa raíz: integración backend sin cableado a la UI ni a los flujos de renombre/borrado.
- Impacto: hoy ninguno en dinero (inalcanzable); deuda técnica que se convertirá en inconsistencias cuando se exponga. Condiciones: —
- Arreglo recomendado: añadir `subscriptionsV1` a renameUses (category) y a deleteAccount (bloquear o desvincular con aviso); tratar renglones `fijo` con `dueDay` como cobertura bloqueante en previewSubscriptionPlan; exponer una vista mínima.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S para los enganches; M para la vista.
- Criterio de aceptación + prueba que lo verificaría: caso en server/subscriptionPlanBridgeCases.js: tras deleteAccount, el contrato queda sin cuenta (o la baja se bloquea); tras patchCategory, contract.category = nuevo nombre.
- Puntuación (0-100 each): financiero 10, integridad 35, funcional 40, frecuencia 10, UX 20

### Borrar una deuda deja sus previstos y pagos sueltos vivos; una deuda nueva con el mismo nombre hereda todo el historial
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/clientEntityApi.js:100-104 (deleteDebt solo filtra `model.debts`); server/finance.js:499-503, 586-591 (pagos ligados por nombre); Pasivos → Futuro, Liquidez, Pagos sueltos
- Evidencia: `node /tmp/audit-integration/scripts/s14.mjs` — deuda «Visa» con pago deuda $200, pago suelto $100 y previsto deuda «Abono Visa» $150 (ene). Tras borrarla:
  `after deleteDebt {"debts":0,"plansPending":[["Abono Visa","deuda","Visa"]],"manual":1,"unplanned":{"total":200,"rows":[{"name":"Visa","amount":200}]}}`
  Crear otra «Visa» (saldo y original 300): `{"totalPaid":300,"percentPaid":1}`
- Actual vs esperado: el previsto de $150 a una deuda que ya no existe sigue restando en Futuro/Liquidez; el pago de diciembre pasa a «Gastaste $200 sin línea»; y una tarjeta nueva con el mismo nombre nace «100% pagada» con $300 de pagos de la vieja. Esperado: al borrar, avisar/ofrecer qué hacer con previstos y pagos (borrar, conservar como historial cerrado), y que una deuda nueva no herede pagos anteriores a su creación (o pedir otro nombre).
- Causa raíz: sin clave de deuda en txns/manualPayments/plans; borrado sin cascada ni guardia (a diferencia de deleteAccount, que bloquea).
- Impacto: pronóstico de caja con salida fantasma; % pagado y plan de salida falsos para la deuda nueva. Condiciones: cerrar una deuda borrándola y luego abrir otra con el mismo nombre («Visa», «Préstamo»).
- Arreglo recomendado: guardia como deleteAccount («Tiene N previstos y M pagos: ¿archivar?»); al crear una deuda con nombre usado, filtrar pagos anteriores a su fecha de alta o exigir nombre distinto.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S-M.
- Criterio de aceptación + prueba que lo verificaría: s14.mjs → deleteDebt pide confirmación o retira el previsto; deuda nueva totalPaid 0.
- Puntuación (0-100 each): financiero 45, integridad 55, funcional 45, frecuencia 20, UX 45

## Cobertura
- Leído (rangos): src/clientStore.js (API completa: txns, transfer, payments, plans, payPlan, subscriptions, recurring, months), src/clientEntityApi.js (debts, categories, budget, accounts), src/clientModel.js renameUses, server/plansJournal.js, server/subscriptionPlanBridge.js, server/finance.js (sumNamed, assignToBudget, allocateNamedPayments, debt rows, upcoming, balance), server/ledgerRules.js, src/banco/aplicar.js, src/calendarMove.js, src/DueCalendar.jsx, src/simple/conducta.js (patrones/habito/retos), src/simple/pagosFijos.js (cabecera), src/presupuestoRename.js, src/debtBalanceAnchor.js (stamp/leer), src/sync/merge.js (identidad por creationId), server/index.js (patch categoría, patch/delete budget, delete txn), server/db.js schema txn.
- Escenarios ejecutados en node con el store real (scripts en /tmp/audit-integration/scripts): s2 pago de deuda vs patrimonio; s3 renombre de renglón; s5 pagar previsto sin categoría + borrar mes (consistente: vuelve a pendiente y restaura saldo); s7 renombre de deuda; s9 renombre de categoría vs pagos de deuda; s10 transferencia a tarjeta ligada; s11 Patrones vs Hábito; s12 recurrentes vs Próximos; s13 id reutilizado tras borrar pago de previsto; s14 borrar/recrear deuda.
- Descartado tras revisar: plan pagado + txn no se cuentan doble (buildPlans excluye pagados; cashForecast deduplica coincidencias); borrar transferencia borra ambas patas; deleteAccount bloquea con txns/planes y desliga deudas/recurrentes; mover en calendario valida fecha/monto esperados; editar fecha de un txn fuera de su mes está bloqueado (assertDateInMonth); txns importados sin creationId se reparan con ensureActualIdentity al enlazar.
- No verificado: actualización sin recarga en la UI (no levanté navegador; todas las pantallas leen el mismo `state` devuelto por cada mutación, así que en principio se refrescan juntas); Cheque/Paycheck («Este cheque va así»), Ajustes, avisos/notice center, lienzos.js (regla de no quitar pestañas), conciliación (reconciliation*.js) e Importar banco en profundidad, Retos/Topes tras borrar categoría, ruta servidor de patchDebt (supuse paridad con el cliente; no comprobada línea a línea), ancla de saldo de deuda con ids reutilizados (balanceConfirmedTxnId = max id; posible variante del hallazgo de ids, sin probar).

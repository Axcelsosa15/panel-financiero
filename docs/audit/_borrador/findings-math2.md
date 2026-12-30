# Findings — math2 (ronda 2: paycheck/disponibilidad, previstos, cuentas, ritmo, conducta, pronóstico)

### Un ingreso (reembolso/abono) anotado en una cuenta tarjeta AUMENTA lo que se debe y cuenta como ingreso del mes
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/financeBalances.js:22-32 (`accountEffect`: `if (txn.section === "ingreso") return amount;` antes de mirar `card`), src/financialMap.js:184-193 (`accountDelta`, misma regla, usada por Mapa, Liquidez y projectAccounts), src/Review.jsx:272 (la revisión asume lo mismo); el test server/verify-household-lifecycle-scale.js:53 copia la regla. Páginas Cuentas, Mapa financiero, Liquidez, Balance/Patrimonio, Movimientos (flujo del mes).
- Evidencia: `node /tmp/audit-math2/scripts/s1.mjs` — Visa (tarjeta) con saldo inicial adeudado $200, un movimiento `ingreso` «Reembolso tienda» $50 en Visa el 2026-12-10:
  `cuentas: [ [ 'Banco', 'banco', 1000, 1000 ], [ 'Visa', 'tarjeta', 250, 250 ] ]` · `ledger ingreso mes: 50 flow: 50` · `projectAccounts: [ [ 'Banco', 1000 ], [ 'Visa', 250 ] ]`.
- Actual vs esperado: lo adeudado en Visa sube a $250 y el flujo del mes gana +$50. Esperado: un abono a la tarjeta baja lo adeudado a $150 (como hace `transferLeg:"in"` o una sección `deuda` en la misma función) y, si se considera ingreso, no puede a la vez subir el pasivo.
- Causa raíz: en las dos funciones de efecto por cuenta la rama `ingreso` devuelve `+amount` sin distinguir tarjeta; para una tarjeta el saldo es «lo que debes», así que el signo queda invertido. El comentario de cabecera (financeBalances.js:12-15) no lista el caso.
- Impacto: pasivo de tarjeta inflado por 2× el reembolso respecto a lo correcto ($250 vs $150), patrimonio neto más bajo y flujo del mes más alto a la vez (el dinero no entró a banco). Condiciones: cualquier ingreso con cuenta tarjeta (reembolso, cashback, devolución); el selector de cuenta de Gasto rápido (TxnAccountField) no impide elegir la tarjeta para un ingreso y el import de banco no aplica (rechaza tarjetas), así que solo pasa con anotación manual.
- Arreglo recomendado: en `accountEffect` y `accountDelta`, para `card && section==="ingreso"` devolver `-amount` (abono); o impedir ingreso en tarjeta en la escritura (txnWriteRules) y ofrecer «abono/reembolso a tarjeta». Ajustar Review.jsx:272 y el helper del test.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): cambia saldos guardados de quien ya tenga ese caso (migración no necesaria, es cálculo). Tocar verify-household-lifecycle-scale, verify-bank-flow. S.
- Criterio de aceptación + prueba que lo verificaría: con el modelo de s1.mjs, `Visa.balance === 150` y `projectAccounts` Visa 150; prueba nueva en verify-account-*.
- Puntuación (0-100 each): financiero 70, integridad 55, funcional 55, frecuencia 30, UX 50

### «Disponible» (Hoy/Para gastar) resta «Gastos hasta cobrar» guardado y también cada gasto que ya anotas: lo planeado se cuenta dos veces
- Categoría: Lógica de negocio
- Severidad propuesta: P2
- Estado: Confirmado (cálculo); la intención está en el texto del campo
- Dónde: src/disponibilidad.js:228-236 (`cash` = saldo de hoy ya rebajado por los gastos anotados; `gastos = essentials + extra` fijo), server/paycheckSettings.js:7 (`essentials` se guarda en `settings.paycheck` y se reutiliza cada semana), src/paycheckScenario.js:83-89, src/Disponibilidad.jsx:55; texto del campo en src/simple/Cheque.jsx:48 («aún sin registrar»)
- Evidencia: `node /tmp/audit-math2/scripts/s2.mjs` — banco $1000, cheque neto $800, gastos hasta cobrar $300 (guardado), cobro vie 18:
  - mié 16 sin gastos → `hoy 350 semana 700`, desglose `saldo 1000, gastos 300, neto 700`.
  - mié 16 tras anotar «Súper» $100 (parte de esos $300) → `hoy 250 semana 600`, desglose `saldo 900, gastos 300, neto 600`.
  - jue 17 → `semana 600`. El renglón «Gastos hasta cobrar» sigue en $300 aunque ya se anotaron $100 de ellos.
- Actual vs esperado: cada gasto planeado que se anota baja el disponible de la semana además de seguir reservado dentro de «Gastos hasta cobrar». Esperado: o bien la reserva se consume con los gastos variables anotados desde el último cobro (p. ej. `max(0, essentials − variable anotado desde el cobro anterior)`), o la tarjeta Disponible avisa que la cifra usa el monto guardado del día X y pide actualizarlo. Hoy nada caduca: el valor guardado vale para todas las semanas siguientes.
- Causa raíz: `essentials` es un escenario de Cheque pensado para teclear «lo que falta por registrar» en el momento, pero `disponibilidad()` lo lee de `settings.paycheck` días después, junto con un saldo que sí se mueve.
- Impacto: «Disponible hoy/semana» subestimado hasta por el total de lo ya anotado de la semana (en el ejemplo $100 de $700, 14%); la persona ve que «gastar lo planeado» le quita dinero libre. Condiciones: cualquier semana en que se anoten los gastos del súper/transporte que ya estaban en «Gastos hasta cobrar».
- Arreglo recomendado: guardar con el escenario la fecha (`essentialsAsOf`) y descontar de `essentials` los gastos variables líquidos anotados desde esa fecha (sin bajar de 0); mostrar «Gastos hasta cobrar: $300 − $100 ya anotados». Alternativa mínima: aviso en Disponible cuando hay gastos variables anotados después de guardar el escenario.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-disponibilidad, Cheque/PaycheckPeek/trazabilidad muestran el mismo desglose. M.
- Criterio de aceptación + prueba que lo verificaría: con s2.mjs, tras anotar $100 de súper el 16, `semana.monto` sigue en 700 y el desglose dice gastos 200 (o aparece el aviso).
- Puntuación (0-100 each): financiero 45, integridad 25, funcional 50, frecuencia 70, UX 55

### Futuro › Planificar: «Previsto», «Ya apartado» y «Falta apartar» no cuadran entre sí (distinto universo y sobre-apartado)
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: server/plansJournal.js:271-274 (`totalPlanned: sum(dated,"amount")`, `totalSaved: sum(outgoing,"saved")`, `totalMissing: sum(dated,"missing")`), src/simple/Futuro.jsx:317-335
- Evidencia: `node /tmp/audit-math2/scripts/s3.mjs` con Regalos $100 (24-dic, apartado $150), Viaje $500 sin fecha (apartado $200), Llantas $300 (10-ene, apartado $50) → `{ Previsto: 400, YaApartado: 400, FaltaApartar: 250 }`.
- Actual vs esperado: las tarjetas dicen «Previsto $400 · Ya apartado $400 · Falta apartar $250»: parece que todo está cubierto y a la vez faltan $250. Esperado: las tres cifras sobre el mismo conjunto (con fecha) y el apartado de cada previsto acotado a su monto en la suma (`min(saved, amount)`), con lo de más y lo de previstos sin fecha mostrado aparte.
- Causa raíz: `totalSaved` suma también los previstos sin fecha y el exceso apartado; `missing` sí se acota por fila.
- Impacto: lectura equivocada del avance del ahorro para previstos; sin efecto en saldos. Condiciones: un previsto sin fecha con apartado, o un apartado mayor que su monto.
- Arreglo recomendado: `totalSaved: sum(dated, min(saved, amount))` + `savedUndated` y `savedExtra` separados en el detalle.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-plan-reservations. S.
- Criterio de aceptación + prueba que lo verificaría: con s3.mjs, Previsto − Ya apartado = Falta apartar (400 − 150 = 250).
- Puntuación (0-100 each): financiero 15, integridad 15, funcional 30, frecuencia 30, UX 40

### Patrones: un gasto con emoción (p. ej. Feliz) en un día marcado «planeado» cuenta como impulso en categorías, pero el día sigue «planeado» y su gasto entra en el promedio de días planeados
- Categoría: Lógica de negocio
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/simple/conducta.js:165-169 (la emoción solo marca el día si no tiene marca de Cierre), 174-186 (días impulsivos/peor día solo por la marca del día), 194-196 (gastos de impulso = todos los que tienen emoción), 232-235 (promedio por día impulsivo/planeado usa el conjunto de días); página Hoy/Mes › Patrones
- Evidencia: `node /tmp/audit-math2/scripts/s4.mjs` — 14 días cerrados como «planeado», un gasto «Ropa» $80 con emoción `feliz` el 20-dic y «Super» $10 los demás días:
  `{ dias: 14, diasImpulsivos: 0, peorDia: null, categorias: [ { name: 'Ropa', total: 80, count: 1 } ], conEmocion: 1, promedio: { impulsivo: null, planeado: 15 } }`
- Actual vs esperado: la misma pantalla dice «0 días impulsivos», no da promedio de días impulsivos y a la vez lista «Ropa $80» como gasto de impulso; el promedio de días planeados ($15 = (13×10+80)/14) incluye ese gasto. Regla del proyecto (18-dic): toda emoción anotada, Feliz incluida, cuenta como impulso. Esperado: un día con algún gasto con emoción cuenta como impulsivo (o «ambos») en días/peor día/promedios, igual que ya cuenta su gasto; el promedio planeado no incluye gastos con emoción.
- Causa raíz: la marca de Cierre «manda sobre el día entero» (comentario 157-158) y solo los días sin marca heredan la emoción; las métricas por gasto sí usan la emoción. Dos reglas distintas en la misma tarjeta.
- Impacto: la comparación «días impulsivos vs planeados» queda sesgada a favor de planeado justo cuando la persona sí anota sus emociones; el peor día de la semana no aparece. Sin efecto en saldos. Condiciones: cerrar el día como «planeado» y haber anotado una emoción en algún gasto de ese día (lo normal si el cierre se hace rápido).
- Arreglo recomendado: al construir `estado`, si el día tiene marca «planeado» y algún gasto con `mood`, tratarlo como «ambos» (impulsivo para el conteo); o excluir los gastos con emoción de `total(planeados)`. Ajustar el comentario y verify-conducta (caso nuevo: planeado + feliz).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-conducta.js:131-136 fija el comportamiento actual para gastos sin emoción; S.
- Criterio de aceptación + prueba que lo verificaría: con s4.mjs, `impulsivos === 1`, `promedio.impulsivo === 80`, `promedio.planeado === 10`.
- Puntuación (0-100 each): financiero 10, integridad 30, funcional 50, frecuencia 55, UX 45

### Movimientos/Detalle «Promedio de N meses» y «N meses cerraron con flujo negativo» incluyen el mes en curso: no cuadran con Anual
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/movimientosStats.js:20-27 (`trendTotals`: promedia toda fila `hasData`, sin mirar si el mes cerró ni `pending`), src/pages/Detalle.jsx:59, 293-300, 316; frente a server/finance.js:944-957 y 1274-1284 (promedio de Anual: solo meses cerrados y verificados) y src/pages/Anual.jsx:70-76
- Evidencia: `node /tmp/audit-math2/scripts/s6.mjs` — Oct y Nov: ingreso 2000, gasto 1500; Dic (hoy 16-dic, en curso): ingreso 1000, gasto 1200:
  `Anual (servidor) average: {"ingreso":2000,…,"flow":500,"months":2,"closed":2}` · `Movimientos/Detalle trendTotals: {"months":3,"average":{"ingreso":1666.67,…,"flow":266.67},"negative":1}`
- Actual vs esperado: Anual dice «Sobrante promedio $500 (2 meses cerrados)»; Movimientos dice «Promedio de 3 meses: $266.67» y «1 mes cerró con flujo negativo» cuando diciembre no ha cerrado. Esperado: la fila de promedio de Movimientos usa `state.annual.average` (o el mismo criterio: meses cerrados, sin filas por confirmar) y el texto dice «cerró» solo de meses cerrados; el mes actual se muestra aparte.
- Causa raíz: dos promedios distintos para la misma tabla de meses: el servidor excluye el mes en curso y los meses con evidencia pendiente; el helper de la página no.
- Impacto: el promedio mensual de ingreso/flujo cambia según la pantalla (−47% de sobrante en el ejemplo) y cae artificialmente cada inicio de mes; un mes a medias se anuncia como «cerró en negativo». Condiciones: siempre que el mes actual tenga movimientos (casi siempre), y más en la primera quincena; también meses futuros con movimientos fechados del plan.
- Arreglo recomendado: en Detalle mostrar `state.annual.average` (y `months`/`closed`) en vez de `trendTotals`; contar negativos solo entre `closedRows`, o cambiar el texto a «en negativo» como Anual.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify de Detalle/tendencia si existe; S.
- Criterio de aceptación + prueba que lo verificaría: con s6.mjs, el promedio mostrado en Movimientos es 500 de flujo y el aviso no habla de diciembre.
- Puntuación (0-100 each): financiero 35, integridad 35, funcional 45, frecuencia 80, UX 45

### «Semana: Lunes a domingo» (Ajustes del ritmo) no cambia el «Presupuesto por semana» de Hoy ni el del widget; solo Gasto rápido lo usa: tres cifras de semana distintas el mismo día
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/simple/Hoy.jsx:152 (`presupuestoRitmo(..., contextoMesHoy.dias, datosRitmo.gastadoHoy)` sin `diasVentana`), 301-304 y 325-330 (el selector está debajo de esa cifra), src/simple/controlDiario.js:109-123 (Gasto rápido sí usa `diasVentanaSemana` y lo ya gastado lun–ayer), src/ritmoSnapshot.js:91 y 103 (widget/push: siempre 7 días; las preferencias viven solo en localStorage, controlDiario.js:40-53)
- Evidencia: `node /tmp/audit-math2/scripts/s7.mjs` — límite variable $1500, hoy jue 17-dic, gastos lun 200, mar 100, mié 100, hoy 20:
  - Hoy héroe: `porSemana 513.33` (con «Lunes a domingo» elegido no cambia).
  - Gasto rápido «Próximos 7 días»: `quedaSemana 493.33`; «Lunes a domingo»: `quedaSemana 273.33, diasSemana 4, barra 62%`.
  - widget/push: `{"presupuesto":513.33,"queda":493.33}`.
- Actual vs esperado: con la semana lun–dom elegida, el héroe dice $513.33 para la semana, Gasto rápido dice que quedan $273.33 esta semana y el widget dice que quedan $493.33. Esperado: el ajuste cambia la cifra que está justo encima (héroe) y la que se manda al widget, o el selector se mueve a Gasto rápido y dice que solo aplica ahí.
- Causa raíz: el héroe y el snapshot llaman a `presupuestoRitmo` con la ventana por defecto (7); solo `baseRitmo` aplica la preferencia, y la preferencia no se sincroniza ni entra en el snapshot.
- Impacto: decisiones de gasto con cifras semanales contradictorias (diferencia de $240 en el ejemplo). Condiciones: quien elija «Lunes a domingo» (cualquier día que no sea lunes).
- Arreglo recomendado: pasar `diasVentanaSemana(state.today, prefsControl.semana, dias)` en Hoy.jsx y mostrar `presupuestoSemana` de `baseRitmo` (una sola fuente); guardar `semana` en settings (sincronizado) y usarlo en `ritmoSnapshotDeEstado`.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-ritmo-snapshot, verify-control-diario; el contrato v2 del snapshot no cambia de forma. M.
- Criterio de aceptación + prueba que lo verificaría: con s7.mjs y «Lunes a domingo», héroe, Gasto rápido y snapshot dan la misma semana (273.33 restante / 693.33 de la semana lun–dom).
- Puntuación (0-100 each): financiero 35, integridad 30, funcional 55, frecuencia 40, UX 60

### Montos y APR guardados como texto (restaurar copia/nube sin normalizar) se leen distinto en cada módulo: interés 0, mínimo total 0 y simulador vacío, sin marcar la deuda incompleta
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P3
- Estado: Sospecha (el cálculo está reproducido; falta un camino real que escriba texto: la app escribe números, la importación JSON sí normaliza)
- Dónde: src/clientModel.js:130-150 (`migrateModel`, usado al cargar, al aplicar la nube —src/clientStore.js:605— y al restaurar copias —:721, 770, 785— no convierte tipos), server/financePrimitives.js:64-66 (`num("0.24") → 0`), server/finance.js:629-640 (`knownApr` exige number; `incomplete` usa `isBlank` y no lo marca), server/finance.js:756-758 (weightedApr), src/paycheck.js:158-160 (`"50" > 0` sí reserva); frente a server/importModel.js:191 (importar JSON sí convierte).
- Evidencia: `node /tmp/audit-math2/scripts/s5.mjs` — misma deuda Visa con números vs con texto (`currentBalance:"1000", apr:"0.24", minPayment:"50", dueDay:"20"`) pasada por `migrateModel` y `compute`:
  - números: `monthlyInterest 20, months 25.8`, simulador `months 26, interest 289.88`.
  - texto: fila `monthlyInterest null, months null, incomplete:false`; bloque `totalMin 0` pero `activeTotalMin 50`, `weightedApr 0` con `weightedAprMissing 0`, `interestMonth 0` con `interestMonthMissing 1`; simulador `months null, interest 0`; `balance.debts 1000`.
  - `normalizeImportModel` con el mismo objeto → `apr` number 0.24.
- Actual vs esperado: una misma deuda tiene mínimo 0 y 50 a la vez, APR promedio 0% «sin faltantes», y la fila no se marca incompleta. Esperado: al cargar/aplicar/restaurar, coaccionar o rechazar campos numéricos igual que la importación (`optionalNumber`), o que el motor trate un texto numérico de forma única y marque la fila como por confirmar.
- Causa raíz: la normalización de tipos solo existe en la ruta de importar archivo; las demás entradas confían en que el modelo ya viene tipado, y `num()` convierte en silencio a 0.
- Impacto: si alguna versión/cliente/edición manual en la nube deja un número como texto, Resumen, Pasivos y Simulador dan cifras contradictorias sin aviso. Condiciones: datos externos o heredados; no reproducido desde la UI.
- Arreglo recomendado: llamar a un normalizador numérico de deudas/cuentas/líneas en `migrateModel` (reutilizar los parsers de importModel), con aviso si algo no se puede leer.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-import-atomicity, verify-sync-merge; S-M.
- Criterio de aceptación + prueba que lo verificaría: s5.mjs con texto da exactamente las cifras del caso con números.
- Puntuación (0-100 each): financiero 40, integridad 50, funcional 30, frecuencia 10, UX 30

### Widget y aviso push «deuda vence en 3 días» señalan una deuda ya pagada este ciclo (y tapan la que sí está pendiente)
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/ritmoSnapshot.js:130-137 (`deudaProxima`: filtra solo `currentBalance > 0` y `nextDue >= hoy`, ignora el estado de pago y `balanceAfter`), supabase/functions/ritmo-push/reglas.js:121-131 (`reglaDeudaVence` avisa con ese objeto); frente a `state.upcoming.rows` (Próximos/Hoy), que ya marca «Pagado ✓»
- Evidencia: `node /tmp/audit-math2/scripts/s8.mjs` — Visa (mín. $50, vence día 20) pagada con $50 el 10-dic; Préstamo (mín. $120, vence día 28) sin pagar; hoy 16-dic:
  `upcoming (Próximos/Hoy): [ [ 'Visa', '2026-12-20', 'Pagado ✓', 0 ], [ 'Prestamo', '2026-12-28', 'Pendiente', 120 ] ]`
  `widget deudaProxima: {"nombre":"Visa","fecha":"2026-12-20","dias":4,"minimo":50,"balance":1000}`
- Actual vs esperado: el widget muestra «Visa vence en 4 días · mínimo $50 · saldo $1000» y el 17-dic el push dirá «Visa vence en 3 días. Mínimo $50.» aunque ya se pagó; Hoy/Próximos dicen que lo próximo es Préstamo $120. Si la deuda pagada vence justo antes que otra (p. ej. días 27 y 28), la pendiente no recibe nunca su aviso de 3 días ese mes. Esperado: `deudaProxima` toma la primera fila de `state.upcoming.rows` con fuente deuda y `remaining > 0` (mismo criterio que Próximos), con `minimo = remaining` y saldo tras pagos.
- Causa raíz: el snapshot recalcula «la próxima deuda» desde `debts.rows` con su propia regla en vez de usar el motor de vencimientos.
- Impacto: recordatorio falso (puede llevar a pagar dos veces) y recordatorio perdido para la deuda que sí vence; contradice la promesa del archivo («el panel es la única fuente de verdad»). Condiciones: cualquier deuda pagada antes de su fecha (pago anticipado habitual).
- Arreglo recomendado: construir `deudaProxima` desde `state.upcoming.rows` (source `deuda`, status distinto de «Pagado ✓», remaining > 0) y mandar `remaining`/`balanceAfter`; prueba nueva en verify-ritmo-snapshot.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): contrato v2 del snapshot no cambia de forma; S.
- Criterio de aceptación + prueba que lo verificaría: con s8.mjs, `deudaProxima` = Préstamo 2026-12-28, mínimo 120.
- Puntuación (0-100 each): financiero 45, integridad 35, funcional 60, frecuencia 60, UX 60

## Cobertura
- Leído: src/disponibilidad.js (completo, 361 l. en dos rangos), src/paycheck.js (completo en rangos), src/paycheckScenario.js 16-125, server/paycheckSettings.js (claves), src/ritmoSnapshot.js (completo), src/simple/hoyResumen.js 15-200 y 326-352, src/simple/Hoy.jsx 135-175 y 290-340, src/simple/controlDiario.js 55-240, src/liquidityTimeline.js (completo), src/financialMap.js 56-250, src/bankFlow.js 1-140 y 236-303, server/financeBalances.js 1-80, src/movimientosStats.js, src/categoriasStats.js, src/patrimonioMensual.js (completo), src/master/patrimonialSummary.js (grep), server/plansJournal.js 36-62, 102-183, 228-290, src/simple/Futuro.jsx 312-345, src/simple/conducta.js 80-252, server/finance.js 222-335 (allocateNamedPayments), 420-512 (slope, resolveDebt), 770-812 (presupuesto), 912-1010 (anual/pronóstico), 1116-1135, 1255-1300; src/clientModel.js migrateModel (grep), server/importModel.js (apr), supabase/functions/ritmo-push/reglas.js 115-145.
- Escenarios corridos (/tmp/audit-math2/scripts): s1 reembolso en tarjeta; s2 Disponible antes/después de anotar gasto planeado; s3 totales de Planificar; s4 Patrones planeado + Feliz; s5 deuda con campos en texto (migrateModel + compute + import); s6 promedio Anual vs Movimientos con mes en curso; s7 semana Hoy vs Gasto rápido vs widget (próximos 7 / lunes-domingo); s8 widget deudaProxima tras pago.
- Verificado sin hallazgo: invariante hoy ≤ semana ≤ mes de disponibilidad (revisado en código: minimoDesde desde fechas más lejanas es monótono; `dias ≥ 1` garantizado porque planPaycheck exige cobro entre mañana y 7 días); el efectivo de Cheque/Disponible no se guarda (solo net/hourlyNet/essentials/weekly/floor), así que parte del saldo de hoy; `ledger` del estado ya excluye duplicados descartados (efectivos), así que conducta/ritmo/bankFlow no los cuentan; bankFlow reconcilia contra balanceToday con el mismo accountEffect que Cuentas (hereda el signo del hallazgo de ingreso en tarjeta, src/bankFlow.js:128 y 181); Liquidez parte del mismo saldo de hoy que Cuentas (projectAccounts.current) y declara aparte los vencimientos que no resta (LiquidityTimeline.jsx:180) — Cheque resta vencimientos y no previstos, Liquidez resta previstos y no vencimientos: diferencia documentada en ambas pantallas, no reportada; pronóstico anual: meses ordenados por año/mes y x por índice calendario (huecos y orden de ids no afectan la pendiente); allocateNamedPayments/resolveDebt con dos deudas del mismo nombre: asigna por vencimiento más cercano y deja sin asignar los empates (reserva se mantiene con aviso); setAsidePlan en centavos exactos; cierres tardíos de patrimonioMensual: se cierran al abrir, antes de cualquier cambio, con los saldos guardados (que no cambian sin abrir la app) y el efectivo reconstruido por fecha; la fusión entre aparatos recalcula y marca provisional (diseño documentado, sin hallazgo nuevo; el doble conteo pago-deuda ya es de math-core).
- No verificado / pendiente: src/movimientoCajas.js y src/porPartes.js son hooks de animación/scroll (sin matemática; solo listados); installments partsFor/applyCredit con deudas homónimas en cuotas (no corrido); earlyPayments (splitEarly) con homónimos; categoriasStats solo leído (cuenta usos, sin cifras de dinero); subscripciones como fuente de previstos (no seguidas; ver findings-integration); UI real en navegador (no levantada).

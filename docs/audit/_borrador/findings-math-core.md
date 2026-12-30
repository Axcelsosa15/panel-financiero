# Findings — math-core (matemática financiera núcleo, re-derivada)
Commit a8a6fb86. Scripts en /tmp/audit-math-core/scripts (copia del repo en /tmp/audit-math-core/repo).

### Pagar una deuda baja el patrimonio neto por el monto pagado (doble conteo hasta que el usuario reescribe el saldo)
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/finance.js:1314-1319 (`balance.debts`/`netWorth*` usan `owedBalance(row)` = `currentBalance`); server/finance.js:583-602 (`balanceAfter` sí resta los pagos confirmados del mes); src/master/patrimonialSummary.js:51-61; src/trazaCuentas.js:323-345 («Lo que debes hoy» = currentBalance). Páginas: Patrimonio / Balance / Etapas vs Pasivos.
- Evidencia: `node /tmp/audit-math-core/scripts/t2.mjs` — modelo: Banco apertura $1000, deuda «Prestamo» currentBalance $200 (sin ancla), movimiento sección deuda $150 el 2026-12-05 desde Banco, hoy 2026-12-20. Salida: `net 650 debt 200 warnings [] balanceAfter 50 totalBalance 200`.
- Actual vs esperado: antes del pago el neto es $800 (1000−200). Tras pagar $150 el motor muestra $650 (850−200) sin ningún aviso, mientras Pasivos muestra «Saldo tras el pago del mes $50». Esperado: neto $800 (850−50) — pagar deuda es neutro para el patrimonio — o, como mínimo, el neto marcado «provisional: hay pagos sin aplicar al saldo».
- Causa raíz: el activo (cuenta) se actualiza solo con el movimiento, pero el pasivo es el número escrito a mano; el motor ya sabe que `currentBalance` es pre-pago (lo usa para `balanceAfter`) pero el neto y «Deudas» no aplican la misma regla. La misma cifra «lo que debes» sale con dos fórmulas: `currentBalance` (Patrimonio, trazaDeudas, totalBalance) y `currentBalance − pagos confirmados` (Pasivos detalle).
- Impacto: cada pago de deuda subestima el patrimonio neto en el monto pagado (y los hitos de Etapas que usan netWorthToday) hasta que el usuario toca «saldo sugerido»/reescribe el saldo. Condición: cualquier deuda sin ancla (o con pagos posteriores al ancla) con pagos del mes.
- Arreglo recomendado: calcular `debtTotal` en `balance` con la misma regla que `balanceAfter` cuando es no-null (pagos confirmados posteriores al ancla), y usar `currentBalance` solo cuando `balanceAfter` es null, marcando esa fila como provisional en patrimonialSummary/trazaPatrimonio. Alternativa mínima: añadir warning «N deudas con pagos sin aplicar al saldo» en patrimonialSummary.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M — verify-finance-centavos.js:21 asserta hoy `netWorth −990.8` (codifica el doble conteo; habría que cambiarlo a −990.0 o al warning). Revisar etapas.js y patrimonioMensual (cierres).
- Criterio de aceptación + prueba que lo verificaría: con el modelo de t2.mjs, `balance.netWorthToday === 800` (o warning presente) y `trazaDeudas` total === balanceAfter cuando aplica.
- Puntuación (0-100 each): financiero 80, integridad 60, funcional 60, frecuencia 85, UX 60

### «Mínimos» de deudas saldadas siguen contando en el ratio deuda/ingreso, la alerta del 36% y Detalle
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: server/finance.js:752 (`totalMin = sumCents(debtRows, minPayment)` incluye saldadas), :1009-1010 (debtRatio + sugerencia 36%), :1016 (`healthy`), :1087 (`kpis.minVsAverageIncome`), :1160 (`dashboard.totalMin`); src/pages/Detalle.jsx:213 y :255 («Mínimo», «Mínimos del ingreso del mes»). En cambio Pasivos (src/simple/Pasivos.jsx:380-384, src/pages/Deudas.jsx:284) y emergencyPlan (src/financialHealth.js:27-29) usan solo deudas con saldo>0.
- Evidencia: `node /tmp/audit-math-core/scripts/t3.mjs` — ingreso $1000, deuda «Saldada» saldo 0 mínimo $320, deuda «Viva» saldo $500 mínimo $50. Salida: `dash.totalMin 370 activeTotalMin 50` y sugerencia «Tu deuda consume más del 36% de tu ingreso…», `healthy false`, `kpi minVsAvg 0.37`. Con mínimo 300 en la saldada: `healthy true` → el semáforo depende de una deuda ya pagada.
- Actual vs esperado: la carga real de mínimos es $50 (5%); el panel dice 37% y alerta de riesgo. La misma cifra «mínimos al mes» vale $370 en Detalle y $50 en Pasivos.
- Causa raíz: dos fórmulas para el mismo concepto; `activeDebtSummary` se creó para Pasivos pero `totalMin` sigue alimentando ratios y alertas.
- Impacto: alertas falsas / semáforo «saludable» incorrecto, ratio de Detalle inflado. Condición: cualquier deuda liquidada que conserve su mínimo anotado (lo normal tras liquidar).
- Arreglo recomendado: usar `activeDebt.totalMin` en debtRatio, healthy, kpis.minVsAverageIncome y dashboard.totalMin (dejar `debts.totalMin` solo para la fila «todas» de la tabla).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; revisar verify-* que asserten `dashboard.totalMin`.
- Criterio de aceptación + prueba que lo verificaría: con t3.mjs, `dashboard.totalMin===50`, `kpis.minVsAverageIncome===0.05`, sin sugerencia del 36%.
- Puntuación (0-100 each): financiero 45, integridad 30, funcional 50, frecuencia 60, UX 50

### Alerta «Gasto del mes por encima del ingreso» se dispara con gasto == ingreso (suma en coma flotante)
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: server/finance.js:1018 (`overIncome = activeTotals.fijo + activeTotals.variable + activeTotals.deuda > income ? 1 : 0`), detalle en :1067-1069 con `moneyPlain` (redondea a dólar entero, :1325-1329). Página: Hoy/Detalle (alerts).
- Evidencia: `node /tmp/audit-math-core/scripts/t4.mjs` — ingreso $1500.11, fijo $1000, variable $500.11: `flow: 0, count: 1, detail: 'Gastos $1,500 vs ingreso $1,500', traffic: 'Justo — entra lo mismo que sale'`. También 0.3 vs 0.1+0.2 → count 1, «Gastos $0 vs ingreso $0». Mismo resultado con 1500.36/500.36, 1500.61/500.61.
- Actual vs esperado: el mismo estado dice a la vez «Justo — entra lo mismo que sale» (traffic, calculado en centavos) y «Gasto del mes por encima del ingreso» (1 alerta). Esperado: 0 alertas cuando gasto == ingreso en centavos. Además el detalle con dólares enteros muestra «$1,500 vs $1,500», contradictorio incluso cuando el exceso real es <$0.50.
- Causa raíz: única comparación del bloque que no pasa por `centsOf` (las demás usan `activeTotals.flow`, ya en centavos). `dashboard.expenses` (:1153) sí suma en centavos.
- Impacto: alerta falsa y contador de alertas inflado en el caso «mes cuadrado» exacto. Condición: gastos que suman exactamente el ingreso con decimales que no son exactos en binario (frecuente con centavos).
- Arreglo recomendado: `overIncome = activeTotals.flow + activeTotals.ahorro < 0` en centavos, o `centsOf(fijo)+centsOf(variable)+centsOf(deuda) > centsOf(income)`; en el detalle usar `money(..., {digits:2})` cuando la diferencia es < $1.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: t4.mjs → count 0 para (1500.11, 1000, 500.11) y (0.3,0.1,0.2); count 1 para (1500.11,1000,500.12) con detalle que muestre los centavos.
- Puntuación (0-100 each): financiero 25, integridad 20, funcional 35, frecuencia 35, UX 45

### Pagar la tarjeta con una transferencia (Cuentas) baja lo que debe la cuenta-tarjeta pero la deuda del mismo nombre queda «Pendiente/atrasada» y el neto cae
- Categoría: Integración entre módulos
- Severidad propuesta: P1
- Estado: Confirmado (motor); el aviso genérico existe
- Dónde: server/financeBalances.js:21-31 (`accountEffect`: transfer «in» en tarjeta resta lo debido); server/finance.js:142-156 y :502 (`sumNamed`/`recordedDebtTxns` saltan `isTransfer`, así que la transferencia nunca es pago de la deuda); server/finance.js:1316-1319 (neto usa la deuda escrita, ignora la cuenta-tarjeta); server/ledgerRules.js:107-140 (`transferPayoffRisks` solo avisa si ADEMÁS hay un pago «deuda» del mismo nombre). Páginas: Cuentas vs Pasivos vs Patrimonio.
- Evidencia: `node /tmp/audit-math-core/scripts/t8.mjs` — Banco $1000, cuenta tarjeta «Visa» debía $200, deuda «Visa» saldo $200 mín $25 día 15; transferencia Banco→Visa $150 el 2026-12-05; hoy 2026-12-20. Salida: `status 'Pendiente', overdue true, overdueAmount 25, paid 0, balanceAfter 200, overdueCount 1`. `t7.mjs`: misma situación → `card owed 50, net 650, debt 200`, warnings `['tarjetas por conciliar con acreedores']`.
- Actual vs esperado: Cuentas dice que la Visa debe $50; Pasivos dice que la Visa debe $200, no se pagó nada este mes y está ATRASADA $25; el neto es $650 (real 850−50 = $800). Esperado: o la transferencia a una cuenta-tarjeta con deuda homónima cuenta como pago de esa deuda (una sola vez), o el formulario de transferencia a tarjeta obliga/ofrece registrar el pago para que ambos lados cuadren; el atraso no debería afirmarse con evidencia de pago en la propia tarjeta.
- Causa raíz: dos modelos de la misma tarjeta (cuenta «tarjeta» con saldo debido derivado de movimientos y deuda con saldo escrito) sin puente; la regla anti-doble-conteo excluye transferencias de lo pagado pero no las reconcilia.
- Impacto: atraso falso (alerta, contador «atrasos», Etapas «Sin atrasos» falla), neto subestimado por lo pagado. Condición: usuario con tarjeta como cuenta y como deuda que paga con «Transferir» (flujo que el propio accountEffect documenta: «pago deuda / transfer in decreases owed»). Solo se muestra el aviso genérico «tarjetas por conciliar».
- Arreglo recomendado: cuando una transferencia «in» llega a una cuenta-tarjeta cuyo nombre coincide con exactamente una deuda y no hay pago «deuda» homónimo en el mes, contarla en `actualPaymentThisMonth/paidInCycle` de esa deuda (y no al revés para evitar doble conteo); o, mínimo, que `debtOverdue` no marque atraso y muestre «pago por transferencia sin confirmar» en esa fila.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M — tocar asignación de pagos (assignment/earlyPayments) y verify-ledger-rules / verify-deuda-tarjeta.
- Criterio de aceptación + prueba que lo verificaría: t8.mjs → `overdue false`, `paid 150` (o estado explícito «por confirmar»), `balanceAfter 50`; con transferencia + pago «deuda» homónimo sigue saliendo transferPayoffRisks y se cuenta una sola vez.
- Puntuación (0-100 each): financiero 65, integridad 60, funcional 65, frecuencia 55, UX 65

## Cobertura
- Leído (rangos): server/financePrimitives.js (todo), server/financeBalances.js (todo), server/finance.js 1-210, 335-760, 762-850, 905-1140, 1140-1329; server/txnWriteRules.js; server/fieldParsers.js (montos); server/ledgerRules.js 1-25, 107-140; src/format.js; src/weekly.js; src/budgetTiming.js; src/presupuestoStats.js; src/cuentasStats.js; src/liquidezStats.js; src/financialHealth.js; src/disponibilidad.js 1-80; src/patrimonioMensual.js 53-145; src/monthReport.js 70-160; src/master/patrimonialSummary.js; src/trazaCuentas.js 300-362; src/simple/topes.js 30-110; src/simple/controlDiario.js 55-100; src/etapas.js 1-40; grep de netWorth/totalMin/balanceAfter/totalLiquid/getDay/86400000 en src y server.
- Escenarios corridos (scripts en /tmp/audit-math-core/scripts): t1 transferencias banco↔banco (neto y flujo sin cambio ✓), pago de tarjeta por transferencia, pago deuda, compra con tarjeta, ahorro, «reembolso» negativo; t2 neto tras pago de deuda; t3 mínimos con deuda saldada; t4 comparación flotante gasto vs ingreso (búsqueda sistemática); t5 2.000.000 montos aleatorios de 2 decimales hasta $100M en optionalUserAmount (0 rechazos; 99999999.99 OK); t6 parsing de montos con coma/-0; t7/t8 tarjeta como cuenta + deuda.
- Verificado sin hallazgo: transferencias no tocan ingreso/gasto ni neto; sumas por centavos (sumCents/centsOf) en totales de mes, semana, anual y presupuesto; money()/roundHalfAway sin «-$0»; semanas 1-7/8-14/15-21/22-fin con Feb 29 y Dic→Ene correctas; fechas civiles y DST tratados con Date.UTC/T00:00:00Z o Math.round (sin desfase por medianoche ni por 8-mar/1-nov/14-mar); negativos rechazados al escribir.
- No verificado / pendiente: paycheck.js y disponibilidad completa (curva de saldos hoy≤semana≤mes), simulador de deudas (financeSimulator.js), allocateNamedPayments/earlyPayments con homónimos, movimientosStats/categoriasStats/movimientoCajas, proyección anual (forecast/slope) con meses faltantes, cierres patrimonioMensual tardíos (usan valores actuales de inversiones/deudas para meses pasados — documentado, no evaluado), UI real en navegador. Semana 4 de 7-10 días con límites semanales iguales: diseño, no reportado. `equity.productive` y `patrimonialSummary.assets` suman en flotante (solo visualización, sin efecto visible) — no reportado.

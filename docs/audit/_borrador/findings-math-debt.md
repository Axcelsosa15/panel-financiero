# Findings — math-debt (deudas, interés, amortización, cheque, flujo, metas)

### Simulador y plazos proyectan desde el saldo antes del pago del mes: un pago registrado no cambia la fecha de salida
- Categoría: Integración entre módulos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/finance.js:907-912 (simulate con `model.debts` crudos), server/finance.js:605-619 (balanceAfter), src/debtPayment.js:13-16 (el pago no toca currentBalance), src/simuladorScenarios.js:37-40, src/simple/deudasEncabezado.js:61, src/simuladorEscenarios.js:170; páginas Simulador, Pasivos (encabezado), Escenarios
- Evidencia: script /tmp/audit-math-debt/scripts/pay2.mjs (deuda Visa saldo 1000, APR 24%, mínimo 50, día 20; movimiento «deuda» de $900 el 2026-12-10).
  - hoy 2026-12-16 → `balanceAfter: 100` pero `simulator.months: 26`, `interest: 289.88`, `freeLabel: Feb-2029`, `rows[0].balance: 1000`.
  - Independiente: saldo 100 desde Ene-2027 con 50/mes a 2%/mes → 3 meses (Mar-2027), interés ≈ $3.03.
  - hoy 2027-01-05 (mismo modelo, mes siguiente) → `balanceAfter: 1000`, `actualPaymentThisMonth: 0`, `monthsToPayoff: 25.8`: el pago de $900 deja de restarse en cualquier vista hasta que la persona edite el saldo a mano (DeudaSaldoSugerido solo lo sugiere y con ancla implícita pide confirmar primero).
- Actual vs esperado: Pasivos dice «balance después $100» y el Simulador/encabezado dicen «26 meses, Feb-2029, $289.88 de interés» a la vez. Esperado: la proyección arranca del saldo tras los pagos efectivos ya registrados (el mismo `balanceAfter` cuando es conocido), o avisa explícitamente que usa el saldo sin el pago del mes.
- Causa raíz: `currentBalance` es del usuario y los pagos no lo bajan (decisión de diseño), pero `simulate()` y todos sus llamadores reciben `model.debts`/`state.debts.rows` y leen `currentBalance`, no `balanceAfter`.
- Impacto: fecha de salida, interés total, «ahorro» y comparación de estrategias inflados después de cualquier abono grande; y al cambiar de mes el abono desaparece de todo cálculo. Además `monthlyInterest` (server/finance.js:632) y por tanto «Interés mensual» y cubreInteres se calculan sobre el saldo previo: en el ejemplo muestran $20/mes cuando sobre $100 serían $2. Condiciones: cualquier pago registrado sin editar luego el saldo.
- Arreglo recomendado: pasar a simulate una copia de las deudas con `currentBalance = balanceAfter` cuando `balanceAfter != null` (en computeState, previewSimulation, extraScenarios, encabezadoDeudas, simuladorEscenarios); o, si se quiere conservar la regla, mostrar en el Simulador «saldo sin el pago de $X de este mes» y el botón de usar saldo sugerido.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): toca verify-simulador / verify-deudas-encabezado; hay que no duplicar si el usuario ya bajó el saldo (ancla). M.
- Criterio de aceptación + prueba que lo verificaría: con el modelo del script, `simulator.rows[0].balance === 100` y `simulator.months === 3` el 2026-12-16; prueba unitaria nueva en verify-simulador.js.
- Puntuación (0-100 each): financiero 75, integridad 60, funcional 70, frecuencia 70, UX 65

### «Meses para liquidar» de Pasivos usa el pago de este mes como si se repitiera cada mes (abono puntual o pago parcial)
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: server/finance.js:633-639 (`payoffPayment = actualPaymentThisMonth > 0 ? actualPaymentThisMonth : minPayment`), server/finance.js:56-67; también cubreInteres src/deudasStats.js:289 (`expected = paid > 0 ? paid : min`)
- Evidencia: mismo modelo de pay2.mjs: saldo 1000, abono único $900 → `monthsToPayoff: 1.13`, `payoffBasis: "pago del mes"`, `projectedInterest: 21.36` (supone $900 todos los meses sobre $1000). Con pago parcial $5 y mínimo $50 (interés $20): `monthsIfConstantPayment(1000,.24,5)` → `"pago no cubre interés"` aunque el mínimo sí lo cubre (fórmula independiente n = −ln(1−P·r/A)/ln(1+r) con A=50 → 25.8 meses).
- Actual vs esperado: un abono extra de una vez se proyecta como pago permanente (plazo 1.1 meses en vez de ~3 tras el abono); un pago parcial menor que el mínimo hace que la deuda aparezca como «no cubre interés». Esperado: proyectar desde el saldo tras el pago con el mínimo como cuota recurrente (o max(min, pago)), o calcularlo con simulate.
- Causa raíz: se reutiliza el monto del mes como cuota constante en la fórmula cerrada, con el saldo previo al pago.
- Impacto: plazo/interés por deuda engañosos en Pasivos y aviso rojo falso de «no cubre interés». Condiciones: cualquier mes con un pago distinto al mínimo.
- Arreglo recomendado: `monthsIfConstantPayment(balanceAfter ?? owedNow, apr, minPayment)` + contar el pago del mes aparte; o usar `Math.max(min, pagoDelMes)` como mínimo razonable.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-deudas-detalle; S.
- Criterio de aceptación + prueba que lo verificaría: saldo 1000, APR .24, mínimo 50, pago del mes 5 → monthsToPayoff numérico ≈ 25.8 (o el plazo tras el pago), nunca «pago no cubre interés».
- Puntuación (0-100 each): financiero 50, integridad 30, funcional 50, frecuencia 55, UX 50

### Atraso, pago sugerido y reserva de Cheque no se limitan al saldo: sugiere pagar $200 de una deuda de $30 y deja «balance después» negativo
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/finance.js:113-128 (`overdueAmount = min×meses − pagado`, sin tope por saldo), src/debtPayment.js:54-69 (`montoSugerido` devuelve overdueAmount o mínimo sin tope), src/paycheck.js:174-183 (`overdueAmt = minPayment × monthsOverdue`), server/finance.js:605 (balanceAfter sin piso); Pasivos › Pagar, Cheque, Hoy
- Evidencia: /tmp/audit-math-debt/scripts/od1.mjs — deuda «Vieja» saldo $30, mínimo $50, 4 meses de atraso; deuda «Casi» saldo $30, mínimo $50:
  - `montoSugerido(Vieja) → "200"`, `montoSugerido(Casi) → "50"`.
  - Tras registrar el pago sugerido de $200: `balanceAfter: -170`.
  - /tmp/audit-math-debt/scripts/pc1.mjs: Cheque con cobro 2026-12-18 → `due: 200`, `available: 800` (lo realmente exigible antes del cobro es como mucho $30 + interés).
- Actual vs esperado: el monto atrasado, el pago propuesto y la reserva deberían ser `min(saldo + interés del ciclo, mínimo×meses − pagado)`; nunca más de lo que se debe. Hoy propone pagar 6.7× el saldo y Cheque aparta $170 de más.
- Causa raíz: ninguna de las tres fórmulas mira `currentBalance`; balanceAfter tampoco se acota en 0 (owedBalance sí lo hace en otras rutas).
- Impacto: dinero de más enviado a un acreedor (crédito a favor inmovilizado), margen de Cheque/Para gastar subestimado. Condiciones: deuda casi liquidada con mínimo ≥ saldo, sobre todo con meses de atraso anotados.
- Arreglo recomendado: tope `Math.min(overdueAmount, owedNow)` en debtOverdue; en montoSugerido limitar a `currentBalance`; en obligations() usar el overdueAmount ya acotado; mostrar balanceAfter con piso 0 y «saldo a favor» aparte.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-pago-deuda, verify-paycheck; S.
- Criterio de aceptación + prueba que lo verificaría: con el fixture de od1.mjs, `montoSugerido` = "30" para ambas, `overdueAmount` = 30, Cheque `due` ≤ 30.
- Puntuación (0-100 each): financiero 70, integridad 45, funcional 60, frecuencia 35, UX 55

### Cheque/pronóstico reservan el mínimo de cada deuda 13 meses seguidos aunque la deuda se liquide antes
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: src/paycheck.js:291-334 (`expandBillSlots`: i = 0..12 para toda factura no `once`), src/paycheck.js:185-193 (slot de deuda con `amount: minPayment`); afecta planPaycheck horizontes 30/90/365, src/cashForecast.js y src/liquidityTimeline.js (consumen paycheckCashSchedule)
- Evidencia: /tmp/audit-math-debt/scripts/pc1.mjs — «Tienda» saldo $60, mínimo $50, APR 20%: eventos reservados para Tienda = 65000 centavos ($650 = 13 × $50). Independiente: $60 → pago 1 $50 (+$1.00 interés) → pago 2 $11.18 ≈ $61.18 en total. Con «Vieja» ($30 saldo) se reservan $850. Horizonte 365 días de planPaycheck: `-400` con caja inicial $1000 y sin otros gastos; lo correcto ≈ +$909.
- Actual vs esperado: la reserva por deuda debería parar al liquidarse (saldo + interés) — por ejemplo usando el mismo calendario de `payoffCalendar`/simulate con extra 0 — en vez de repetirse 13 veces.
- Causa raíz: las deudas se tratan como gastos fijos perpetuos; no se usa el saldo.
- Impacto: margen a 30/90/365 días, «primer faltante» y avisos de liquidez falsamente negativos para quien está por terminar deudas (justo el caso de Pasivos con pago extra). Condiciones: cualquier deuda cuyo saldo/mínimo < 13 meses.
- Arreglo recomendado: en obligations() pasar un tope `remainingCents = saldo proyectado` y en expandBillSlots cortar slots cuando la suma reservada ≥ saldo + interés estimado (o usar las cuotas por mes de payoffCalendar con extra 0).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-paycheck, verify-cash-forecast; M.
- Criterio de aceptación + prueba que lo verificaría: fixture pc1.mjs → total reservado para Tienda ≤ $61.18, horizonte 365 ≥ $900.
- Puntuación (0-100 each): financiero 65, integridad 40, funcional 65, frecuencia 55, UX 55

### Pronóstico 30/60/90 y Cheque no apartan el pago extra mensual que el Simulador da por hecho
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/cashForecast.js:179-330 (buildCashForecast: solo `paycheckCashSchedule`, planes, ingresos; ninguna referencia a `settings.extraPayment`), src/paycheck.js:109-193 (obligations reserva solo el mínimo); frente a server/finance.js:907-912 y src/simple/deudasEncabezado.js:46-61 que proyectan la fecha de salida con mínimos + extra; únicamente src/simuladorEscenarios.js:131-136 (`salidasDelExtra`) lo trata como salida
- Evidencia: `grep -rn extraPayment src` → solo aparece en Simulador, Pasivos (encabezado), DebtExitPlan, simuladorEscenarios y clientStore; nunca en cashForecast.js, liquidityTimeline.js ni paycheck.js. Con extraPayment = $200 y mínimos $545 (fixture de /tmp/audit-math-debt/scripts/sim2.mjs) el Simulador promete salir en 25 meses (vs 37) pagando $745/mes, mientras el pronóstico de liquidez descuenta $545/mes: sobrestima el efectivo libre en $200 cada mes. Reproducción directa /tmp/audit-math-debt/scripts/cf1.mjs (Visa $4200, 26.99%, mínimo $120, banco $3000): `extra 0 → sim months 70, forecast 90d closing 7840`; `extra 200 → sim months 16, forecast 90d closing 7840` (idéntico; con cheque neto $500 y gasto semanal $100 guardados. Solo descuenta 3 × $120 de mínimo; con el plan del Simulador saldrían $600 más en 90 días).
- Actual vs esperado: un plan de pago extra guardado debería aparecer como salida mensual en el pronóstico (como ya hace `salidasDelExtra` en Escenarios), o el pronóstico debería avisar «no incluye el pago extra de $X/mes».
- Causa raíz: el extra vive solo en el motor de deudas; los motores de efectivo no lo leen.
- Impacto: la persona ve margen positivo para gastar el mismo dinero que el plan de deudas ya comprometió. Condiciones: extraPayment > 0.
- Arreglo recomendado: en paycheckCashSchedule/buildCashForecast añadir eventos «Pago extra a deudas» el día 1 de cada mes mientras `simulate().months` no termine (reutilizar `salidasDelExtra`).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-cash-forecast, verify-paycheck (Cheque debe decidir si el extra cae antes del cobro); M.
- Criterio de aceptación + prueba que lo verificaría: con extraPayment 200 el pronóstico a 30 días baja 200 respecto a extraPayment 0.
- Puntuación (0-100 each): financiero 55, integridad 30, funcional 50, frecuencia 50, UX 45

### Con APR empatado, «Mayor APR · conviene pagarla primero» señala otra deuda distinta de la que ataca el Simulador
- Categoría: Lógica de negocio
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: server/finance.js:129-139 (`ranks`: empate = mismo rango), server/finance.js:764 (`highest = first with avalancheRank===1`), server/financeSimulator.js:30-33 (desempate por menor saldo); src/pages/Deudas.jsx:469-470, src/panoramaSignals.js:212-231
- Evidencia: /tmp/audit-math-debt/scripts/tie.mjs — «Grande» $5000 y «Chica» $300, ambas 25%: `highest: Grande`, ranks ambos 1, `sim first: Chica` (Chica liquida en mes 3, Grande en 33).
- Actual vs esperado: Pasivos/Panorama dicen «Foco Grande» mientras el Simulador manda el extra a Chica. Esperado: mismo desempate (saldo, luego fila) en `ranks`/`highest` que en `orderDebts`, o tomar `highest` de `orderDebts(...,"Avalancha")[0]`.
- Causa raíz: dos implementaciones del orden avalancha con reglas de empate distintas.
- Impacto: mensaje contradictorio sobre a quién pagar el extra. Condiciones: dos o más deudas con el mismo APR máximo.
- Arreglo recomendado: `highest = orderDebts(model.debts,"Avalancha")[0]` (con APR conocido).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: fixture tie.mjs → highest.name === "Chica".
- Puntuación (0-100 each): financiero 15, integridad 10, funcional 25, frecuencia 20, UX 35

### Plazo de Pasivos (57.5 meses) y del Simulador (58 meses) no coinciden para la misma deuda con solo el mínimo
- Categoría: Matemática y cálculos financieros
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: server/finance.js:56-67 (fórmula cerrada continua n = −ln(1−P·r/A)/ln(1+r), devuelve meses fraccionarios), src/ui.jsx:393-396 (redondea a 1 decimal), frente a server/financeSimulator.js (cuenta pagos enteros con interés redondeado al centavo)
- Evidencia: /tmp/audit-math-debt/scripts/sim1.mjs — saldo 5000, APR 24.99%, mínimo 150: `closedForm: 57.479` (Pasivos muestra «57.5 meses»), `simMonths: 58`, `minimumMonths: 58`; amortización independiente a centavos: 58 pagos, $3,622.26 de interés (Pasivos `projectedInterest` = 3,621.91). APR 0%: 1000/30 → Pasivos «33.4 meses», Simulador 34.
- Actual vs esperado: mismo escenario (solo mínimo) da dos plazos distintos en dos pestañas. Esperado: número entero de pagos (ceil) o usar `simulate` para la fila.
- Causa raíz: dos fórmulas para el mismo plazo.
- Impacto: menor, confusión; el interés difiere centavos.
- Arreglo recomendado: `Math.ceil(months)` en monthsIfConstantPayment o calcular la fila con simulate de una sola deuda.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-deudas-detalle; S.
- Criterio de aceptación + prueba que lo verificaría: saldo 5000/24.99%/150 → Pasivos 58 meses = Simulador «Solo mínimo».
- Puntuación (0-100 each): financiero 10, integridad 15, funcional 20, frecuencia 60, UX 30

### Simulador: cuando un mínimo no cubre el interés, «Solo mínimo» y «Ahorro» dan una razón equivocada
- Categoría: UI/UX y calidad visual
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/pages/Simulador.jsx:171-176 y :184-185; server/financeSimulator.js:128-130
- Evidencia: /tmp/audit-math-debt/scripts/msg.mjs — «Usura» $3000, 30% APR (interés $75/mes), mínimo $60; «Auto» $2000, 7%, $100. `minimumMonths: null`, `noMinimum: []`. La tarjeta muestra «No se puede calcular el interés total» y la de ahorro «Se compara cuando todas las deudas tengan pago mínimo», aunque ambas tienen mínimo; la causa real es que $60 < $75 de interés (con el plan + rollover sí sale en 53 meses).
- Actual vs esperado: mensaje explícito «El mínimo de Usura ($60) no cubre su interés (~$75): con solo mínimos nunca se paga», y el ahorro podría compararse contra «nunca» o explicarlo.
- Causa raíz: el texto solo distingue «sin mínimo»; no hay caso para mínimo < interés (finance.js sí lo calcula como «pago no cubre interés»).
- Impacto: la persona no entiende por qué falta la comparación; justo el caso más peligroso (deuda que crece) queda sin aviso claro. Condiciones: algún mínimo ≤ saldo × APR/12.
- Arreglo recomendado: calcular `noCubre = rows con minPayment ≤ monthlyDebtInterest(balance, apr)` en simulationDataQuality y usarlo en ambos textos.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-simulator-quality-browser; S.
- Criterio de aceptación + prueba que lo verificaría: fixture msg.mjs → texto menciona «Usura» y «no cubre el interés».
- Puntuación (0-100 each): financiero 25, integridad 5, funcional 30, frecuencia 25, UX 55

### Día de cobro sugerido cae en feriado bancario (vie 1-ene-2027, vie 25-dic-2026) sin ajuste ni aviso
- Categoría: Lógica de negocio
- Severidad propuesta: P3
- Estado: Sospecha
- Dónde: src/paydayReference.js:5-9 («strictly the next Friday»), usado por src/paycheck.js:74-85, src/cashForecast.js:124-133 y :195 (serie semanal +7 desde ese viernes), src/liquidityTimeline.js:123
- Evidencia: hoy 2026-12-30 → `nextPaydayReference("2026-12-30") = "2027-01-01"` (feriado federal, sin ACH). Para 2026-12-21 → "2026-12-25". No hay calendario de feriados en el repo (`grep -rni "feriado\|holiday" src server` sin resultados de cálculo).
- Actual vs esperado: si el depósito llega el día hábil siguiente (lunes 4-ene), el pronóstico cuenta el cheque 3 días antes y puede ocultar un faltante en esos días; si llega antes (jueves), es solo conservador. Esperado: al menos un aviso «tu cobro cae en feriado, confirma la fecha», o mover al día hábil anterior/siguiente según una preferencia.
- Causa raíz: la referencia es un viernes calendario fijo.
- Impacto: menor; afecta 2-3 semanas al año. Condiciones: viernes feriado y depósito que se retrasa.
- Arreglo recomendado: lista corta de feriados bancarios de EE. UU. (Fed) y aviso en Cheque/pronóstico; la persona ya puede editar la fecha.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: hoy 2026-12-30 → aviso visible o fecha sugerida 2026-12-31/2027-01-04 según preferencia.
- Puntuación (0-100 each): financiero 20, integridad 5, funcional 20, frecuencia 15, UX 30

## Cobertura
- Leído (rangos): server/financeSimulator.js (completo), server/financePrimitives.js, server/finance.js (36-140 monthsIfConstantPayment/nextDue/cycleDue/debtOverdue/ranks, 340-410, 626-720 filas de deuda, 750-770 resumen, 895-912 simulador), src/debtPayment.js, src/debtPaymentSubmission.js, src/debtPaymentDisplay.js, src/debtBalanceAnchor.js (1-80), src/debtScenarios.js (completo), src/DebtExitPlan.jsx (1-80), src/deudasStats.js (1-100, 150-346), src/paycheck.js (1-30, 74-654), src/paycheckScenario.js (1-150), src/paycheckConfidence.js, src/paydayReference.js, src/cashForecast.js (completo), src/liquidityTimeline.js, src/simuladorEscenarios.js, src/simuladorScenarios.js, src/simulatorVolatility.js, src/strategicScenarios.js, src/planMonths.js, src/etapas.js (grep), server/recurring.js (24-100, 255-285), server/subscriptionSchedule.js (completo), server/subscriptionPlanBridge.js (1-120), src/simple/metasResumen.js (125-309), src/simple/deudasEncabezado.js (40-75), src/panoramaSignals.js (205-235), src/pages/Simulador.jsx (150-250), server/paycheckSettings.js.
- Escenarios ejecutados (scripts en /tmp/audit-math-debt/scripts): sim1 (una deuda vs amortización independiente a centavos: 24.99%/0%/30% con mínimo < interés/pago > saldo — simulate coincide al centavo), sim2 (4 deudas, Avalancha/Bola de nieve/Híbrida, extra 0/200/1000 vs simulador independiente con rollover — coincide en meses y fechas por deuda, ±1 centavo por mi redondeo float), pay2/pay3 (pago registrado vs simulador y plazo), od1 (sobrepago/atraso), pc1 (reserva Cheque 13 meses), cf1 (extra en pronóstico), tie (empate APR), liq1 (riesgo por cuenta en Liquidez: **descartado**, funciona), pan (campo months en Panorama: **descartado**, el resumen lo renombra), msg (texto Solo mínimo), sub1 (suscripciones: 31→fin de mes, 29-feb anual, cada 2 semanas, trimestral, referencia semanal→mensual 52/12: todo correcto).
- Verificado correcto (sin hallazgo): APR→tasa mensual APR/12 exacta en BigInt con redondeo half-up; interés antes del pago; pago mínimo acotado al saldo (sin saldo negativo en simulate); 0% APR; mínimo < interés termina a 360 meses con «Más de 30 años» (sin bucle infinito); rollover de mínimos liberados; Híbrida; compareDebts (abono único); payoffCalendar = simulate (matchesEngine); recurrentes semanales/quincenales con 3 y 5 ocurrencias por mes y día 29-31 en meses cortos (clampDay); vencimientos de deudas día 31 en febrero (cycleDue/nextDue/expandBillSlots); metas: semanas restantes ceil(días/7), meta ya cumplida, fecha pasada (late) y reparto exacto en centavos; desviación semanal (varianza muestral y raíz entera con redondeo correcto).
- No verificado / pendiente: UI en navegador (no se levantó la app ni Playwright); importación/sincronización de APR como texto (num() trataría "0.24" como 0, pero la validación/normalización parece garantizar números — no lo seguí hasta Supabase); server/subscriptionActions.js y subscriptionBookMerge.js (solo calendario y puente leídos); plansJournal «apartar» y días de fondo en detalle; earlyPayments/installments (partsFor/applyCredit) y planes de cuotas de deudas; interés diario real de tarjetas (el motor usa APR/12 mensual, convención declarada, no lo marco como error); Cheque solo admite cobro semanal (decisión de diseño; quincenal/semimonthly no soportado, no listado como hallazgo).

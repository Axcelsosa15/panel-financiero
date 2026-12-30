# Auditoría matemática II — agente A (copia en /tmp/aud-a/repo, solo lectura)

Todos los hallazgos se reprodujeron importando los módulos reales con datos sintéticos. Los scripts están en `/tmp/aud-a/scripts/` (`h.mjs` es el arnés común: `seedToModel(initialData())` + `compute`). Ninguno repite lo de `/tmp/aud/known.txt`.

### «Promedio de N meses» de Movimientos/Detalle no es el promedio de Anual: mete el mes en curso (y meses futuros o con importes por confirmar)
- Categoría: matemática / consistencia entre páginas
- Severidad: P2
- Estado: Confirmado
- Archivo: src/movimientosStats.js:20-27 (trendTotals), src/pages/Detalle.jsx:59 y 293-300; compárese con server/finance.js:956-957 (average solo con meses cerrados y confirmados)
- Evidencia: `node /tmp/aud-a/scripts/p1-promedios.mjs`. Sep, Oct y Nov cerrados (ingreso 2000, renta 1000). Diciembre en curso solo tiene la renta.
  ```
  Detalle (trendTotals): meses 4 promedio flujo 500 ingreso 1500
  Anual (annual.average): meses 3 promedio flujo 1000 ingreso 2000
  Esperado (meses cerrados Sep-Nov): flujo 1000, ingreso 2000
  ```
- Causa raíz: `trendTotals` promedia toda fila con `hasData` de `annual.rows` (planTotals). Eso incluye el mes en curso a medias, los meses futuros con movimientos con fecha futura y los meses con filas `pending`. `compute` ya calcula `annual.average` con la regla buena (meses cerrados, sin pendientes), pero Detalle no lo usa.
- Impacto: dos «promedios» del mismo hogar en dos pantallas. Al inicio de cada mes el promedio de Detalle cae porque ya está la renta pero todavía no hay sueldo. Esto sesga las decisiones («sobrante promedio» de $500 cuando el real es $1000).
- Solución propuesta: que Detalle muestre `state.annual.average` (con `months`/`provisional`), o que `trendTotals` filtre igual que `compute` (mes < actual, sin `pending`). Además, renombrar la fila para que diga si cuenta el mes en curso.
- Esfuerzo: S
- Criterio de aceptación: con el escenario del script, Detalle y Anual muestran el mismo promedio (flujo 1000, ingreso 2000, 3 meses). Una prueba en verify-movimientos lo fija.

### «Presupuesto diario del plan» (Detalle) baja con cada gasto de hoy; Hoy usa otra fórmula y no
- Categoría: matemática / consistencia entre páginas
- Severidad: P2
- Estado: Confirmado
- Archivo: server/finance.js:997-1001 y 1100-1101 (dailyBudget/dailyFree); fórmula correcta en src/simple/hoyResumen.js:186-200 (presupuestoRitmo, «lo que había al amanecer»)
- Evidencia: `node /tmp/aud-a/scripts/p3-diario.mjs`. Límite 3100, gastado 1000 hasta ayer, 16-dic (quedan 16 días contando hoy). Luego un gasto de $100 hoy:
  ```
  Hoy · por día: 131.25 (dias 16 )
  Detalle · Presupuesto diario del plan (antes del gasto de hoy): 131.25 remaining 16
  Detalle · Presupuesto diario del plan (después): 125
  Esperado misma regla que Hoy: (3100-1000)/16 = 131.25
  ```
- Causa raíz: `dailyBudget = budgetLeft / remaining`. `budgetLeft` ya restó lo gastado hoy, pero `remaining` sigue contando hoy. Es justo el error que `presupuestoRitmo` documenta y corrige («Sin eso… el día se encogía con cada gasto»). Detalle tampoco aparta los fijos pendientes (`reservado`) como hace Hoy. `dailyFree` tiene el mismo problema.
- Impacto: dos «presupuesto por día» distintos para el mismo día. El de Detalle castiga dos veces el gasto de hoy.
- Solución propuesta: que `compute` exponga el ritmo con la misma función (`presupuestoRitmo` con `left + gastadoHoy`), o que Detalle lea el ritmo de Hoy. Si hace falta conservar el «sin reservas», etiquetarlo así.
- Esfuerzo: S
- Criterio de aceptación: después de anotar un gasto variable con fecha de hoy, Detalle y Hoy muestran el mismo presupuesto diario. Una prueba fija el escenario del script.

### «¿Alcanza el saldo?» (Presupuesto por cuenta) da «sí» aunque un gasto ya anotado con fecha futura vaya a dejar la cuenta en negativo
- Categoría: lógica de negocio (disponible vs comprometido)
- Severidad: P2
- Estado: Confirmado
- Archivo: src/simple/topes.js:307-317 (saldoCuentaHoy usa balanceToday), 347 (gastado incluye lo anotado a futuro), 356 (alcanza); UI src/simple/Organizar.jsx:704-705
- Evidencia: `node /tmp/aud-a/scripts/p11-alcanza.mjs` (el estado lleva `settings`, como hace `statePayload`). Banco con apertura $500 y renta de $1000 anotada para el 28-dic, ligada al banco. Hoy es 16-dic:
  ```
  Banco: balanceToday 500 previsto -500
  { nombre: 'Banco', saldo: 500, limite: 1000, gastado: 1000, queda: 0, alcanza: true }
  ```
- Causa raíz: `queda = límite − gastado`, donde `gastado` ya incluye la renta con fecha futura. `saldo` es el de hoy, que todavía no la descontó. Se compara `saldo ≥ queda` (500 ≥ 0) y el compromiso futuro se cae de las dos partes.
- Impacto: no aparece el aviso «no alcanza» justo cuando la cuenta va a quedar en −$500 (saldo previsto). Da una falsa seguridad sobre el dinero disponible.
- Solución propuesta: comparar `saldo_hoy ≥ queda + (gastado con fecha > hoy cargado a esa cuenta)`, o usar el saldo previsto (`balance`) contra `queda`. Mostrar aparte «comprometido con fecha futura».
- Esfuerzo: M
- Criterio de aceptación: con el escenario del script, `alcanza === false` y la fila dice «no alcanza». Sin gastos a futuro, el resultado no cambia.

### Fondo de exactamente 13 semanas sale «13.0 / 13 semanas · pendiente» (coma flotante) y el objetivo del fondo no está en centavos
- Categoría: matemática (redondeo)
- Severidad: P2
- Estado: Confirmado
- Archivo: src/etapas.js:69, 72, 128, 143; src/simple/metasResumen.js:108, 116-117; prueba que fija la fórmula en flotante: server/verify-resumen-metas.js:123
- Evidencia: `node /tmp/aud-a/scripts/p8-fondo13.mjs` usa `financialStages` y `resumenMetas` reales. Son 4 semanas vie–jue de $500.05 de gasto y un fondo de $6500.65 (= 13 × 500.05):
  ```
  semanas de gasto $300-$1000: 11413/70000 casos con reserva EXACTA de 13 semanas dan <13
  gasto semanal 500.05 reserva 6500.65 = 13 × 500.05 → reserveWeeks 12.999999999999998 criterio: pending · 13.0 / 13 semanas
  Resumen de metas: objetivo 6500.650000000001 falta 9.094947017729282e-13 progreso 0.9999999999999999
  ```
- Causa raíz: `reserveWeeks = reserve / weeklySpend` y `target = weeklySpend * 13` se calculan en dólares flotantes y se comparan con `>= 13` sin tolerancia ni centavos. Rompe la regla del repo de manejar el dinero en centavos.
- Impacto: en ~16 % de los importes semanales realistas, quien tiene justo 13 semanas no pasa la etapa «Protección». El detalle dice «13.0 / 13» y el criterio sigue pendiente. Resumen de metas no llega al 100 %.
- Solución propuesta: comparar en centavos enteros: `reserveCents * 400 >= 13 * spendingCents` (y `>= spendingCents` para 1 semana). El objetivo se calcula como `ceil(13 * spendingCents / 4)` centavos. Hay que cambiar la aserción de verify-resumen-metas:123 para que compare centavos.
- Esfuerzo: S
- Criterio de aceptación: con 500.05/6500.65 el criterio queda «ok» y el progreso en 1. Una prueba recorre los k de 30000 a 100000 centavos sin fallos.

### Etapas: el gasto semanal (y con él las semanas de fondo) se anula si alguna de las 4 semanas no tiene ingreso; quien cobra quincenal o mensual nunca tiene «Fondo equivalente a N semanas»
- Categoría: lógica de negocio
- Severidad: P2
- Estado: Confirmado
- Archivo: src/etapas.js:69 (`weeklySpend` exige `recorded === 4`), 126-128, 143; src/simple/metasResumen.js:105-123 (hereda el null); la prueba server/verify-etapas.js:66 fija este acoplamiento como intencional
- Evidencia: `node /tmp/aud-a/scripts/p12-quincenal.mjs`. Sueldo cada dos viernes, gasto de $400 todas las semanas, fondo de $5200:
  ```
  cobro quincenal: semanas con ingreso 2 /4 · gasto semanal null · semanas de fondo null
    Estabilidad · Fondo equivalente a 1 semana de gasto → unknown · Sin datos
    Protección · Fondo equivalente a 13 semanas de gasto → unknown · Sin datos
  Resumen de metas · fondo: objetivo null días null progreso null
  ```
- Causa raíz: el promedio de gasto, que solo necesita gastos verificados, depende de que haya ingreso en cada semana. Además, «4 semanas completas con ingreso» y «4 semanas sin déficit» nunca se cumplen con cobro quincenal o mensual: la semana sin cobro siempre sale en déficit.
- Impacto: para cobros no semanales, la hoja de ruta se queda para siempre en «Estabilidad». La cobertura del fondo (Etapas, Resumen de metas y días de fondo) sale «Sin datos» aunque los gastos estén completos.
- Solución propuesta: calcular `weeklySpend` con `unverified === 0` y 4 semanas transcurridas, sin exigir ingreso. Evaluar el «sin déficit» sobre la ventana completa (suma de las 4 semanas) o según la frecuencia de cobro. Hay que actualizar verify-etapas:66 con la nueva regla.
- Esfuerzo: M
- Criterio de aceptación: con cobro quincenal y gastos verificados, `weeklySpend = 400` y `reserveWeeks = 13`. Con cobro semanal, las pruebas actuales siguen en verde.

### «Meta principal» (widget, notificaciones y sobrante «a tu meta») elige metas pausadas o provisionales, y descarta una meta al 99.6 %
- Categoría: lógica de negocio / consistencia
- Severidad: P2
- Estado: Confirmado
- Archivo: src/ritmoSnapshot.js:117-127 (metaPrincipal); la usan src/ritmoSnapshot.js:223 (snapshot del widget/push) y src/simple/controlDiario.js:196 → Hoy.jsx:312-313. Las reglas buenas están en src/simple/metasResumen.js:182-205
- Evidencia: `node /tmp/aud-a/scripts/p4-meta-principal.mjs`
  ```
  metaPrincipal (widget / sobrante «meta»): { nombre: 'Carro (pausada)', pct: 90, falta: 100 }
  Resumen: scopeIncomplete true progress null | metaPrincipal: { nombre: 'Viaje', pct: 40, falta: 600 }
  Laptop 996/1000 → Resumen done: false | metaPrincipal: null
  ```
- Causa raíz: `metaPrincipal` usa su propio filtro. No mira `paused`, ni `scopeIncomplete`/`targetInvalid` (valoraciones por confirmar), y descarta con `pct<100` después de redondear (0.996 → 100).
- Impacto: el widget y Hoy dicen «sobran $X para tu meta Carro (90 %)» con una meta que la persona pausó. Muestran un % que Resumen de metas no confirma. Una meta a $4 de cumplirse desaparece como meta principal.
- Solución propuesta: sacar la meta principal de `resumenMetas(state).metas.rows`, excluyendo `paused`, `pauseUnknown`, `done`, `progress == null` y `scopeIncomplete`. Filtrar por `remaining > 0` y no por el % redondeado.
- Esfuerzo: S
- Criterio de aceptación: los tres casos del script devuelven, en ese orden, «Fondo hijo», null (o la marca de provisional) y «Laptop». Una prueba en verify-control-diario o en la del snapshot lo fija.

### Mismo renglón, dos semáforos: Presupuesto avisa al 90 % (y también en fijos); Organizar/Topes avisa al 80 % (y nunca en fijos)
- Categoría: lógica de negocio / consistencia entre páginas
- Severidad: P3
- Estado: Confirmado
- Archivo: server/finance.js:404-409 (budgetStatus, «Cuidado» ≥ 90 %); src/simple/topes.js:277-282 (nivelBarra, «apretado» ≥ 80 %, fijo solo «pasado»/«bien»)
- Evidencia: `node /tmp/aud-a/scripts/p7-umbral.mjs`
  ```
  variable Comida gastado 85 de 100 → Presupuesto: "OK" | Organizar/Topes: apretado
  fijo Luz gastado 95 de 100 → Presupuesto: "Cuidado" | Organizar/Topes: bien
  ```
- Causa raíz: hay dos clasificadores para el mismo dato. El comentario de `nivelBarra` dice «igual que los topes de Hoy», pero Presupuesto usa otro umbral.
- Impacto: la misma categoría sale «OK» en Presupuesto y «apretado» en Hoy/Organizar. Un fijo sale «Cuidado» en una pantalla y «bien» en la otra.
- Solución propuesta: un solo clasificador compartido (umbral y regla de fijos), usado por `compute` y por `nivelBarra`.
- Esfuerzo: S
- Criterio de aceptación: para 85/100 y 95/100, en variable y en fijo, ambas pantallas dan el mismo nivel. Una prueba recorre los umbrales.

### Tope de día/semana y tope del mes cuentan distinto el mismo gasto cuando la sección no coincide
- Categoría: lógica de negocio / consistencia
- Severidad: P3
- Estado: Confirmado
- Archivo: src/simple/topes.js:62 y 87 (día/semana por `section:nombre` exactos); server/finance.js:185 (el mes reasigna a otra sección con el mismo nombre)
- Evidencia: `node /tmp/aud-a/scripts/p13-topes-grupo.mjs`. Línea fija «Luz» con tope de día $20; se anota «Luz» $30 como variable hoy:
  ```
  Presupuesto línea fijo Luz gastado: 30
  Topes Luz · mes 30 / 100 | día 0 / 20 over false | semana 0 / 50
  ```
- Causa raíz: `assignToBudget` asigna el gasto a la línea fija si no hay línea variable con ese nombre. `gastosPorCategoria` solo suma cuando `txn.section === tope.seccion`.
- Impacto: el mismo gasto de $30 cuenta en el tope del mes y no en el de día (que debería marcar «pasado»).
- Solución propuesta: que día y semana usen la misma asignación que el mes (la línea que recibió el gasto en `assignToBudget`), o marcar el periodo como provisional cuando hay gastos con ese nombre en otra sección.
- Esfuerzo: M
- Criterio de aceptación: en el escenario, día = 30/20 con `over: true` (o provisional), igual que el mes.

### Cambiar la cadencia o el monto de un recurrente deja los borradores pendientes de la regla vieja (5 «semanales» en una regla mensual)
- Categoría: integridad
- Severidad: P3 (la UI hoy solo expone Pausar; cadencia y monto se cambian por la API PATCH, `server/index.js:1405`, y `clientApi.patchRecurring`)
- Estado: Confirmado
- Archivo: server/recurring.js:223-249 (updateRecurring no toca `recurringDrafts`), 285-334 (proposeDrafts no retira los que ya no corresponden); src/clientStore.js:1427-1431
- Evidencia: `node /tmp/aud-a/scripts/p2-recurrente-cadencia.mjs`
  ```
  semanal propone: 5
  mensual propone: 0
  pendientes en Dic para una regla MENSUAL: 5 2026-12-01, 2026-12-08, 2026-12-15, 2026-12-22, 2026-12-29 total $ 200
  ocurrencias reales de la regla en Dic: [ '2026-12-01' ]
  regla ahora $ 950 → borrador pendiente de Dic: $ [ 900 ]
  ```
- Causa raíz: los borradores pendientes quedan congelados con la fecha y el monto de cuando se propusieron. Ninguna edición de la regla los vuelve a reconciliar.
- Impacto: al confirmar quedan $200 de borradores en vez de $40, o la renta con el monto viejo. Es fácil confirmar ocurrencias que ya no existen.
- Solución propuesta: en `updateRecurring` (o en su llamador), cuando cambian cadencia, monto o `active`, quitar o recalcular los borradores `pending` de esa regla que no coincidan con `occurrencesInMonth`. Nunca tocar los confirmados ni los saltados.
- Esfuerzo: S
- Criterio de aceptación: tras pasar de semanal a mensual, Dic tiene 1 pendiente. Tras cambiar el monto, el pendiente lleva el monto nuevo. Los confirmados no cambian.

### «Semana» significa cinco cosas distintas; solo Presupuesto/Movimientos usa la unidad base 1-7/8-14/15-21/22-fin
- Categoría: lógica de negocio / consistencia
- Severidad: P3
- Estado: Confirmado
- Archivo: server/financePrimitives.js:68-83 (unidad base); src/simple/topes.js:45-52 (Topes: lunes–domingo); src/etapas.js:22-28 (viernes–jueves); src/simple/Organizar.jsx:322-327 («Esta semana» = últimos 7 días, cortados al mes activo); src/simple/controlDiario.js:58-67 (próximos 7 o lun–dom)
- Evidencia: `node /tmp/aud-a/scripts/p9-semanas.mjs` para el 16-dic-2026:
  ```
  Presupuesto/Movimientos (unidad base): semana 3 2026-12-15 → 2026-12-21
  Topes de la semana (Hoy): { desde: '2026-12-14', hasta: '2026-12-20' }
  Etapas (4 semanas cerradas): 2026-11-13→2026-11-19 | ... | 2026-12-04→2026-12-10
  ```
  En Organizar, «Esta semana» el 2-dic muestra solo el 1 y el 2 de dic: filtra `ledger` del mes activo con `txn.date >= hoy-6`.
- Causa raíz: cada vista define su propia semana. AGENTS fija la semana 1-7/8-14/15-21/22-fin como unidad financiera base.
- Impacto: un «Límite por semana» de Presupuesto (semana 3) y un «Tope de semana» de Organizar para la misma categoría miden periodos distintos. Lo gastado el lunes 14 cuenta en el tope semanal pero en la semana 2 del presupuesto. «Esta semana» de Movimientos pierde los días del mes anterior.
- Solución propuesta: decidir (con Axcel) cuáles deben ser la unidad base. Como mínimo, que Topes de semana y «Esta semana» usen `weekOf`/`weekRange`, y que la etiqueta de cada vista diga el rango. Etapas puede quedarse en vie–jue si es «semana de cobro», pero con su propio nombre.
- Esfuerzo: M
- Criterio de aceptación: para una misma fecha, el tope semanal y el límite semanal de Presupuesto cubren el mismo rango (o la UI dice explícitamente que son distintos). Hay una prueba por vista.

## Cobertura

- **Leído:** AGENTS.md, src/weekly.js, src/budgetTiming.js, src/simple/topes.js, src/presupuestoStats.js, src/simple/controlDiario.js (y ritmoDisponible/presupuestoRitmo/estadoRitmoHoy de hoyResumen.js), server/topesSettings.js, server/goalProgress.js, src/simple/metasResumen.js, src/simple/goalLinks.js, metaPrincipal (ritmoSnapshot.js), vistaMetas/graficaMetas (hoyCatalogo.js), server/installments.js, server/installmentChanges.js, server/partialPlanLinks.js, server/recurring.js (reglas, ocurrencias, borradores, confirmar), server/subscriptionSchedule.js, src/patrimonioMensual.js, src/etapas.js, server/finance.js (assignToBudget, budgetWeeks, slope/forecast/average/observedStreak/ytd, kpis, alertas; rangos 140-210, 335-440, 760-1130, 1255-1300), server/financeBalances.js (cuentas y metas), src/monthReport.js, src/movimientosStats.js, src/categoriasStats.js, src/financialHealth.js, y los usos de UI en Detalle.jsx, Anual.jsx, Weekly.jsx, TopesWidget.jsx y Organizar.jsx (rangos).
- **Corrido:** las suites verify de weekly, topes, presupuesto(-centavos/-coherente), control-diario, etapas, goal-progress, installment-changes, installments-generated, partial-plan-links, recurring, patrimonio-mensual, month-report, movimientos, categorias(-centavos), resumen-metas y anual-mes: todas en verde en la copia. También los scripts p1–p13 de /tmp/aud-a/scripts.
- **Verificado sin hallazgo:**
  - subscriptionForecast contra fuerza bruta en 4000 contratos aleatorios: semanal/mensual/anual, día 31, 29-feb, ventanas de hasta 800 días; 0 diferencias (p5).
  - occurrencesInMonth semanal/quincenal contra fuerza bruta con TZ=America/New_York y Pacific/Auckland: 0 diferencias (p6). El día 31 y el bisiesto en mensual ya están probados.
  - installments: plantillas con fin de mes, revisePart, splitRemaining, applyCredit y el contrato de suma.
  - partialPlanLinks: exceso aceptado con el reviewedRemaining exacto.
  - weekly.distribute/forecast/simulate: cobertura de déficit, quinto cobro, viabilidad.
  - budgetTiming: la partición por fecha suma igual que budgetSpent y budgetWeeks.spent, incluso con renglones repetidos.
  - historialPatrimonio: el efectivo se reconstruye por fecha de corte y un gasto sin fecha lo vuelve provisional (p10).
  - goalContributionSummary (ritmo de dos meses, linaje de correcciones), forecast/slope de Anual (extrapolación lineal correcta con huecos), monthReport (mes no activo reasigna con assignToBudget) y categoryUsage.
- **No verificado:**
  - El constructor del timeline de Cheque (paycheck.js), que alimenta forecast/simulate.
  - unirPatrimonioMensual en conflictos reales entre dos aparatos.
  - mergeGoalContributions con tres versiones divergentes.
  - Las pantallas en navegador e iPhone (solo se leyó el JSX).
  - Que la ruta PATCH /api/recurring se llame hoy desde algún cliente aparte de Pausar.

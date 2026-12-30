# Integridad financiera · Panel Financiero

- **Commit auditado:** `main` `a8a6fb86b0ffdd4f01b08573503414f7c6066248` (30 dic 2026).
- **Qué es:** la parte de la auditoría dedicada a la matemática y a la consistencia del dinero. El detalle de cada problema, con evidencia y criterios de aceptación, está en [`master-audit-100.md`](master-audit-100.md) (114 hallazgos); aquí van el mapa de fuentes de verdad, lo que se comprobó que está bien y el análisis por tipo de error.
- **Método:** cada cálculo se rehízo por separado (fórmulas propias en Node, centavo por centavo) y se comparó con lo que devuelven los módulos reales sobre hogares inventados. Cuando una misma cifra sale en varias pantallas, se calculó por cada camino sobre el mismo hogar y se compararon los resultados. No se usaron datos reales.

## 1. Conclusión

**La aritmética de base es correcta; lo que falla es qué número entra en cada fórmula.** Las sumas del mes, de la semana, del año y del presupuesto se hacen en centavos y no se encontró ningún error de redondeo en totales. El simulador de deudas, comparado con una amortización independiente, da los mismos meses y fechas en todas las estrategias, con el interés igual o a 1 ¢. Los problemas aparecen alrededor:

1. **El saldo de una deuda es un dato escrito a mano que los pagos no tocan** (`currentBalance`). Solo Pasivos calcula el «saldo tras el pago» (`balanceAfter`), y solo con los pagos del mes activo. Patrimonio, Balance, el Simulador, el interés mensual y los plazos leen el saldo viejo. Es el único P0 (PF-AUDIT-001) y está detrás de varios más.
2. **Varias cifras tienen dos o tres fórmulas distintas según la pantalla** (semana, plazo, promedio mensual, mínimos, día impulsivo, deuda a atacar primero). Ver la sección 5.
3. **Lo que se liga por nombre** (deuda ↔ categoría ↔ renglón ↔ movimiento) cambia cifras cuando se renombra o se borra algo.

Mientras PF-AUDIT-001, 004, 005, 008 y 093 sigan abiertos, **el patrimonio neto que muestra el panel no es confiable** en cualquier mes con pagos de deuda, ahorros anotados, pagos de tarjeta por transferencia o reembolsos en tarjeta.

## 2. Fuentes de verdad de cada dato

| Dato | De dónde sale | Fuente única | Observación |
|---|---|---|---|
| Saldo de una cuenta | Saldo de apertura + efecto de cada movimiento (`server/financeBalances.js`) | Sí | En cuentas tarjeta, un ingreso suma a lo que se debe en vez de restar (PF-AUDIT-008). |
| Transferencias | Dos patas con el mismo grupo; no son ingreso ni gasto | Sí | Comprobado neutras en ingreso, gasto y patrimonio. No cuentan como pago de deuda (PF-AUDIT-004). |
| Saldo de una deuda | `currentBalance` escrito a mano; `balanceAfter` resta los pagos del mes (`server/finance.js:605-619`) | **No** | Dos cifras; cada pantalla elige una (PF-AUDIT-001). |
| Pagos de una deuda | Movimientos de sección `deuda` con el nombre de la deuda, más pagos sueltos | **No** | Se liga por nombre y sin mirar la sección (PF-AUDIT-010, 003, 020). |
| Patrimonio neto | Líquido + ahorros + inversiones − deudas (`server/finance.js:1315-1319`) | Sí, pero con entradas equivocadas | Usa `currentBalance` (PF-AUDIT-001). Los ahorros son cajas a mano que no reciben los movimientos «Ahorro» (PF-AUDIT-005). |
| Presupuesto y límites | Renglones (`budgetLines`) + movimientos con el mismo nombre | **No** | Renombrar el renglón deja sus gastos sueltos (PF-AUDIT-009). |
| Semana | Semanas 1-7, 8-14, 15-21 y 22 al final del mes (`src/weekly.js`) | **No** | El ajuste «Lunes a domingo» solo lo usa Gasto rápido (PF-AUDIT-031). |
| Disponible | `src/disponibilidad.js`: saldo − gastos guardados hasta el cobro − reservas | Sí | Resta dos veces lo planeado que ya anotaste (PF-AUDIT-018). |
| Cheque | `src/paycheck.js`: lo que entra hasta el cobro menos lo que hay que pagar | Sí | Reserva 13 meses de mínimos (PF-AUDIT-023), no limita al saldo (PF-AUDIT-028), no aparta atrasos con cuotas (PF-AUDIT-011). |
| Pronóstico 30/60/90 | `src/cashForecast.js` | Sí | No resta el pago extra que el Simulador da por hecho (PF-AUDIT-026). |
| Simulador | `server/financeSimulator.js` | Sí | Correcto en sí; recibe el saldo antes del pago (PF-AUDIT-001). |
| Metas y apartados | `server/plansJournal.js` | Sí | «Previsto», «Ya apartado» y «Falta apartar» miden universos distintos (PF-AUDIT-055). |
| Fondeo | `src/propFirmsStats.js` | Sí | Un pago cobrado solo cuenta mientras el estado sea «pagada» (PF-AUDIT-007). |
| Widget y aviso push | `src/ritmoSnapshot.js` | **No** | Recalcula «deuda que vence» sin mirar los pagos (PF-AUDIT-015) y la semana sin el ajuste (PF-AUDIT-031). |

## 3. Lo que se comprobó y está bien

Comprobado con datos inventados sobre los módulos reales. Sirve de línea base: estas cosas no deben romperse al corregir lo demás.

- **Transferencias entre cuentas de banco:** no cambian ingreso, gasto ni patrimonio; borrar una quita las dos patas.
- **Totales en centavos:** mes, semana, año y presupuesto. `money()` nunca muestra «-$0».
- **Lectura de montos:** 2,000,000 montos aleatorios de 2 decimales hasta $100,000,000 se leen exactos, incluido 99999999.99. Los negativos se rechazan al guardar.
- **Límites de semana:** 1-7, 8-14, 15-21 y 22 al final del mes, incluidos el 29 feb y el paso de diciembre a enero.
- **Medianoche y cambio de horario** (8 mar 2026, 1 nov 2026, 14 mar 2027): sin días corridos, porque se usa aritmética UTC o redondeo.
- **Simulador de deudas:** avalancha, bola de nieve y pago extra coinciden con una amortización independiente: mismos meses y fechas, interés igual o a 1 ¢. Con APR 0 % y con mínimos que no cubren el interés se detiene a los 360 meses, sin ciclo infinito.
- **Recurrencias:** días 29, 30 y 31 en meses cortos, 29 feb, meses con 3 cobros quincenales o 5 semanales.
- **Suscripciones (lógica sin pantalla):** calendario con el 31, el 29 feb, quincenal, prueba gratis y cambio de precio.
- **Metas:** apartado por semana, metas ya cubiertas y fechas vencidas.
- **Pronóstico anual:** maneja meses que faltan o están fuera de orden. El reporte del mes y la vista Anual dan las mismas cifras que `finance.js`.
- **Cierres de mes tardíos:** no escriben valores de hoy en meses pasados.
- **Dos deudas con el mismo nombre:** el pago va a la de vencimiento más cercano, y los empates quedan sin asignar y con aviso.
- **Cuotas a medida** (`partsFor`, `applyCredit`, `splitRemaining`) y pagos adelantados: correctos en sí. El problema está en Cheque, que se salta el atraso (PF-AUDIT-011).
- **Flujo bancario y Liquidez:** parten del mismo saldo que Cuentas.

## 4. Problemas por tipo

| Tipo de error | Hallazgos |
|---|---|
| Doble conteo | PF-AUDIT-001 (el pago resta del banco y la deuda no baja), PF-AUDIT-018 (lo planeado y lo anotado), PF-AUDIT-010 (un gasto con el nombre de la deuda cuenta como pago), PF-AUDIT-085 (un cargo que el banco asienta 4 días o más después de anotarlo entra otra vez) |
| Dinero que desaparece | PF-AUDIT-093 (cambiar el tipo de una tarjeta convierte su deuda en dinero), PF-AUDIT-005 (el ahorro sale del banco y no entra en ningún activo), PF-AUDIT-007 (pago de Fondeo), PF-AUDIT-004 (pago de tarjeta por transferencia) |
| Signo equivocado | PF-AUDIT-008 (reembolso en tarjeta), PF-AUDIT-108 (aviso de Conciliación que suma ingresos y gastos con el mismo signo), PF-AUDIT-096 (sobregiro mostrado como $0), PF-AUDIT-012 (pagos y reembolsos de extractos Chase descartados) |
| Disponible frente a comprometido | PF-AUDIT-011 (no aparta un atraso), PF-AUDIT-106 (pagar la mitad de un atraso lo deja en $0 y Cheque deja de apartar el resto), PF-AUDIT-023 y PF-AUDIT-028 (aparta de más), PF-AUDIT-026 (no aparta el pago extra), PF-AUDIT-018 |
| Bordes de periodo | PF-AUDIT-031 (inicio de semana), PF-AUDIT-098 (Semana 4 de 10 días comparada con una de 7), PF-AUDIT-095 (borrar el mes elegido deja el panel sin mes), PF-AUDIT-021 (el promedio incluye el mes abierto), PF-AUDIT-030 (fondo de emergencia con pocos días de gasto), PF-AUDIT-053 (semana de la renta), PF-AUDIT-062 (corte de las 5 AM), PF-AUDIT-089 («Esta semana» corta en el día 1 del mes) |
| Editar o borrar sin recalcular bien | PF-AUDIT-001 (el pago se olvida al cambiar de mes), PF-AUDIT-014 (id reutilizado), PF-AUDIT-020 (borrar deuda), PF-AUDIT-016 (borrar cuenta de inversión), PF-AUDIT-003 y 009 (renombrar) |
| Supuestos de proyección | PF-AUDIT-001, PF-AUDIT-027 (el pago del mes como si se repitiera), PF-AUDIT-023, PF-AUDIT-026, PF-AUDIT-056 |
| Datos viejos en cálculos nuevos | PF-AUDIT-015 (widget y push), PF-AUDIT-024 (mínimos de deudas saldadas) |
| Redondeo | PF-AUDIT-064 (comparación en coma flotante, solo con gasto exactamente igual al ingreso), PF-AUDIT-110 (el widget redondea el avance de una meta antes de decidir si está cumplida). En totales no se encontró ninguno. |
| Tipos | PF-AUDIT-050 (montos y APR en texto si llegan así de una copia vieja o de un JSON editado a mano) |
| Totales que no cuadran en la misma pantalla | PF-AUDIT-099 («Lo que más se pasó» ignora las líneas por semana), PF-AUDIT-055 (Planificar), PF-AUDIT-054 (gráfica de Anual), PF-AUDIT-060 (total de Capital) |

## 5. Fórmulas duplicadas con resultados distintos

| Cifra | Caminos | Ejemplo medido | Hallazgo |
|---|---|---|---|
| Lo que debes en una deuda | `currentBalance` (Patrimonio, Balance, Simulador) frente a `balanceAfter` (Pasivos) | $200.00 frente a $50.00 tras pagar $150.00 | PF-AUDIT-001 |
| Meses para liquidar | Pasivos (pago del mes como cuota fija, fracciones) frente al Simulador (amortización) | 57.5 frente a 58 meses; 1.13 meses tras un abono puntual | PF-AUDIT-027 |
| Presupuesto de la semana | Hoy (7 días), Gasto rápido (ajuste de semana) y widget | $513.33, $273.33 y $493.33 el mismo día | PF-AUDIT-031 |
| Promedio mensual | Movimientos (incluye el mes abierto) frente a Anual (solo meses cerrados) | $266.67 frente a $500.00 | PF-AUDIT-021 |
| Suma de mínimos | Ratio deuda/ingreso (incluye deudas saldadas) frente a Pasivos | 37 % con alerta frente a $50.00 reales | PF-AUDIT-024 |
| Día impulsivo | Patrones (emoción del gasto) frente a Hábito y la marca del Cierre | Un día marcado «planeado» con un gasto «Feliz» sale con 0 días impulsivos, aunque el gasto sí cuenta como impulso | PF-AUDIT-051 |
| Deuda a atacar primero | `debts.highest` frente al orden del Simulador | Con APR empatado o con «Bola de nieve» guardada, señalan deudas distintas | PF-AUDIT-059, PF-AUDIT-038 |
| Gastos del año | Gráfica de Anual (fijo + variable) frente a su tabla (incluye deuda) | $1,430.00 frente a $1,930.00 | PF-AUDIT-054 |

## 6. Trazabilidad

La app tiene un rastreo de cifras (`src/trazaCuentas.js`, «de dónde sale este número»). Funciona, pero reproduce el mismo error que la cifra que explica: en el caso de PF-AUDIT-001, el rastreo del patrimonio también da $650.00. Rastrear sirve para ver de dónde sale un número, no para validarlo. Por eso cada arreglo de esta lista debe venir con una prueba que fije la cifra correcta calculada a mano, como dice cada «Prueba para verificar la corrección».

## 7. Lo que no se pudo verificar

- Las cifras tal como se ven en pantalla en un navegador o en el iPhone: este entorno no permite descargar Chromium.
- Datos reales de Supabase: fuera del alcance por las reglas de la auditoría.
- Suscripciones dentro de Próximos, Cheque y presupuesto: todavía no tienen pantalla ni entran en esos cálculos.
- El servidor local SQLite se revisó leyendo el código y con algunas pruebas de paridad, no con todos los escenarios.

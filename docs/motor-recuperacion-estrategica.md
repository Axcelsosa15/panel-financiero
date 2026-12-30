# P. Finance — Recuperación financiera estratégica

**Decisión de producto (29 dic 2026):** resolver problemas financieros pequeños y grandes mediante datos, matemáticas, restricciones y planificación adaptable. La interfaz existente conserva su identidad; la inteligencia complementa los flujos, no exige otro registro financiero.

## Contrato del motor inicial

- `server/strategicRecovery.js` consume únicamente el pronóstico canónico de caja (`src/cashForecast.js`). No consulta ni modifica almacenamiento, cuentas, movimientos o Supabase.
- `buildCashForecast(...).recovery` adjunta diagnóstico de solo lectura: mínimo, primer déficit, primer incumplimiento del colchón y capital mínimo acumulado requerido antes de cada fecha. No cambia las cifras previas.
- `analyzeStrategicRecovery(forecast, { maxWeeklyCut, maxExtraPerPaycheck })` calcula un escenario opcional en centavos, con límites monetarios proporcionados explícitamente. Los límites por defecto son cero. El gasto semanal se reduce como máximo por el monto efectivamente modelado; los ingresos adicionales se aplican únicamente en fechas de cheque modeladas.
- La política es lexicográfica: si se puede cubrir el colchón dentro de ambos límites, minimiza primero ingreso adicional y luego reducción de gasto. Si no, muestra el alivio máximo dentro de esos límites y la necesidad residual. No afirma que esa reducción sea viable en la vida real.
- Una salida que vence en la misma fecha que un cheque se evalúa antes del depósito. Un ingreso que ocurre después de un déficit no corrige retrospectivamente el problema.
- `requiredUpfront` es el capital adicional que debería estar disponible desde el inicio para que el mínimo del modelo respete el colchón. `milestones` reparte ese importe por fechas límite; no son pagos ni instrucciones de financiación.
- Pronóstico provisional => diagnóstico provisional; datos desconocidos, importes inválidos o un contrato aritmético inconsistente => indisponible. Nunca se promete una salida real ni una precisión que los datos no sostienen.

## Responsabilidades compartidas, no motores duplicados

| Responsabilidad | Reutilizar y conectar antes de extender |
|---|---|
| Obligaciones y recurrencias | `server/recurring.js`, pagos fijos y calendario de Cheque |
| Caja y riesgo de liquidez | `src/cashForecast.js`, `src/liquidityTimeline.js`, `src/paycheck.js` |
| Deuda | `server/financeSimulator.js`, escenarios del simulador y calendario de liquidación |
| Metas | `server/goalProgress.js`, evidencia de aportes |
| Planificación supervisada | `server/assistedPlanning.js` y sus revisiones de coincidencias |
| Trazabilidad | evidencia y enlaces existentes; ledger como fuente de movimientos realizados |
| Recuperación estratégica | este módulo de solo lectura |

## Próximas entregas independientes

1. Conectar alternativas estratégicas con el planificador asistido: sólo borradores explícitamente revisados, no cambios automáticos de datos.
2. Extender el análisis de sensibilidad a fechas/retrasos y límites de gastos confirmados, con comparación de escenarios y déficit no oculto.
3. Conectar escenarios de deuda y metas mediante un presupuesto de efectivo único y separar simulación futura de datos realizados.
4. Evolucionar suscripciones sobre recurrencias existentes, conciliación explícita e integración con Cheque/Presupuesto/Calendario. Evitar duplicar obligaciones.
5. Auditar confianza, incertidumbre y consistencia de cada cifra en todos los módulos; validar compatibilidad offline, conflictos y recuperación antes de cualquier escritura nueva.
6. La futura interfaz sólo expone resultados y decisiones pertinentes usando componentes y diseño ya existentes. No necesita revelar el funcionamiento interno.

No se crean migraciones, cuentas ni transacciones en esta entrega. Las siguientes entregas requieren sus propios criterios de aceptación, suites registradas y revisiones. Un PR verde no sustituye una autorización de merge ni de publicación.

# P. Finance — capacidad estratégica compartida

Este contrato complementa el motor de recuperación del PR #691. La deuda, las metas y las compras compiten por **el mismo efectivo**, no por saldos independientes.

## Entrada
`buildStrategicPlan(state, requests, { days, allowProvisionalPreview })` usa el mismo pronóstico de caja guardado que Cheque y Presupuesto, sin reemplazar saldo, ingresos ni gastos con supuestos implícitos. Un plan contiene propuestas incrementales **no incluidas previamente en el pronóstico**, con identidad de solicitud única, tipo, importe positivo en centavos, fecha dentro del horizonte, prioridad explícita y autorización de cálculo parcial.

## Regla matemática
Una nueva salida hipotética en la fecha D reduce cada mínimo diario posterior (incluida D) por ese importe. Su techo es el mínimo del margen posterior respecto al colchón, tras descontar las propuestas ya asignadas. El orden es prioridad descendente, fecha ascendente e identidad estable. Para una solicitud divisible, toma hasta el techo; una indivisible se difiere si no cabe completa. No se trata de una optimización global de utilidad: refleja exactamente la prioridad definida por el usuario.

El margen del día se calcula antes de las entradas inciertas del mismo día. No se promete dinero después del horizonte (máximo 90 días). Si el pronóstico base ya incumple el colchón, se prioriza resolver la brecha y no se asigna efectivo adicional. Si es provisional, se bloquea por defecto; la vista hipotética explícita se marca provisional.

## Integridad
- No introduce gastos ni transferencias, ni registra pagos de deudas ni aportes a metas. Un aporte planeado no cambia patrimonio ni progreso realizado.
- No crea un ledger alternativo, no presupone que los activos de inversión sean efectivo, no deduplica por nombres.
- El campo incremental exige confirmar explícitamente que la propuesta es nueva; identificación y conciliación de la obligación real deberán pasar por el planificador y las reglas de escritura existentes.
- La proyección es de caja agregada, no garantía de saldo en la cuenta específica; están pendientes las restricciones por cuenta y el vínculo con IDs de deudas/metas.
- El motor devuelve opciones, no toma decisiones financieras externas. No cambia diseño, sincronización ni Supabase.

Verificación: casos sintéticos ligados a la suite existente de plan de salida de deudas; oráculo independiente de 484 escenarios sobre prioridades y centavos.

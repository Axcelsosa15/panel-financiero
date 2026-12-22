# P. Finance — PDR de producto · Patrimonial + V3 compacta

**Candidato a revisión, sin despliegue ni migración de datos.** La semana de cobro es la unidad de decisión; el mes y el año son unidades de contabilidad y observación. El producto no es un presupuesto estático: debe permitir registrar, anticipar, decidir y reconciliar, sin sacrificar ninguna operación existente.

## Objetivo de producto

Ayudar a una persona que cobra semanalmente, tiene varias cuentas y acreedores, y necesita tomar cinco decisiones repetidas:

1. ¿Cuánto tengo realmente disponible antes de cobrar?
2. ¿Qué obligaciones debo reservar primero y cuándo?
3. ¿Qué salió, entró, se movió entre mis cuentas o sigue pendiente?
4. ¿Cómo cambia mi patrimonio y cuánto debo?
5. ¿Qué meta es viable, y qué debo corregir esta semana?

La calidad se mide por decisiones correctas, capacidad de recuperación y claridad, no por la cantidad de widgets.

## Arquitectura y contratos

- **Actual**: permanece como opción, con sus operaciones y preferencias existentes.
- **Patrimonial**: diseño opcional completo, lectura densa, navegación por seis áreas, tablas de detalle y flujos de trabajo. No sustituye al motor financiero.
- **V3 compacta**: diseño diario opcional, acciones de captura y revisión visibles, densidad de datos y navegación táctil.
- **Una sola selección de cada layout en Ajustes**. Los enlaces a funciones y los enlaces profundos siguen disponibles; no se usan promociones duplicadas en Patrimonial.
- **Un estado financiero, distintas presentaciones.** Cambiar layout no crea, elimina, transforma ni sincroniza preferencias del otro diseño. La cuenta, la fecha y el contexto de trabajo siguen visibles.
- **Datos desconocidos no equivalen a cero.** Patrimonio, balance y resumen diario distinguen ausencia, provisionalidad y cero registrado. La tarjeta no es efectivo; su deuda debe conciliarse con Acreedores sin contarla dos veces.
- **Contabilidad:** montos en centavos, tasas de interés conservan precisión. Una previsión no es pago. Simulador, resumen diario y cabecera deben marcar el plazo como estimado/provisional si falta información, sin prometer condiciones reales de un acreedor. Una transferencia tiene dos patas vinculadas y no es ingreso/gasto. Un pago parcial se acredita una sola vez; reprogramarlo no cambia el vencimiento contractual ni pagos históricos.

## Navegación por intención

| Área | Pregunta | Vistas principales | Acción dominante |
|---|---|---|---|
| Hoy | ¿Qué hago ahora? | Resumen diario, captura, cierre, rutina | Registrar o revisar pendiente |
| Presupuesto | ¿Qué cabe antes de cobrar? | Cheque, Mes, Movimientos, Límites | Planificar el siguiente cheque |
| Deudas | ¿Qué acreedor necesita atención? | Acreedores, pagos, simulador | Revisar saldo, abonar o planificar |
| Metas | ¿Cómo avanzo? | Etapas, próximos, anual, apartar | Definir una acción con fecha |
| Patrimonio | ¿Cuál es mi posición registrada? | Panorama, Cuentas, Balance, Mapa, Capital, Fondeo | Completar o conciliar cifras |
| Herramientas | ¿Cómo controlo la herramienta? | Ajustes, Categorías, Guía | Configurar, respaldar, recuperar |

El inventario exhaustivo de destinos, funciones y recorridos está en PATRIMONIAL-FEATURES.md. Las rutas internas no deben renombrarse de forma destructiva; los enlaces ya guardados continúan funcionando.

## Flujos y manejo de estados

| Flujo | Camino normal | Excepción y respuesta |
|---|---|---|
| Cheque | Neto → obligaciones del período → gastos esenciales → reserva → margen | Importe/fecha desconocidos o confirmaciones en conflicto: margen provisional. Salida futura reservada una sola vez; no se confunde con efectivo libre. |
| Registrar | Tipo → monto → cuenta → fecha → guardar → revisar | Doble toque se ignora. Si falla un lote, salen las filas confirmadas; quedan las pendientes. No crear otro movimiento al reintentar. |
| Conciliar | Detectar dudoso → ver registros → distinguir/excluir/restaurar | Dos confirmaciones offline se conservan, etiquetan y requieren decisión. Nunca descartar automáticamente una evidencia financiera. |
| Cuota | Ver pendiente → elegir fecha/partes dentro del ciclo → revisar → confirmar | Mantener abonos, vencimiento contractual y otros meses. Conflicto de dispositivos conserva propuestas; cancelar no escribe. |
| Patrimonio | Revisar neto → abrir cuenta/deuda → completar valor → volver | Sin cifras no afirmar patrimonio cero. Los saldos de tarjetas no son efectivo; conciliar con pasivos. |
| Respaldo | Descargar o ensayar → revisar importación → confirmar | Validar modelo completo antes de reemplazar. Si respaldo no cabe, detenerse. Borrar hogar exige frase; no equivale a borrar cuenta o respaldos. |
| Edición en curso | Editar → guardar/cancelar → cambiar vista | No perder borrador al cambiar de día/actualización. Si falla el guardado, conservar texto marcado como no guardado y opción reintentar/Escape. Si el valor cambió, preguntar. Deshacer de otra pestaña no puede revertir un guardado posterior. |

## Metas medibles y criterios de aceptación

Estas son **metas de producto**, no resultados de usabilidad declarados sin observar a una persona.

| ID | Objetivo | Cómo medir y aprobar |
|---|---|---|
| G1 | Comprender el siguiente cheque en menos de 10 s desde la apertura | Prueba cronometrada humana: identificar margen, falta, fecha de próximo ingreso y obligación prioritaria en primer viewport móvil. Objetivo ≥4/5 tareas correctas sin ayuda; medir línea base Actual primero. |
| G2 | Registrar un gasto normal en <30 s | Desde Hoy, un monto, una cuenta y confirmación; verificar registro, saldo y transacción única. Meta de 0 duplicados en doble toque/reintento. |
| G3 | Reprogramar el saldo de una cuota en <60 s | Elegir fecha, ver antes/después y confirmar o cancelar. 0 cambios de serie accidental, 0 pérdida de abonos. Móvil/táctil alternativa sin arrastre. |
| G4 | Entender patrimonio en <15 s sin confundir cero y desconocido | Encontrar activo, deuda y valor neto. Si faltan datos, identificar causa y enlace a completar. 0 cifras desconocidas rotuladas como cero verificado. |
| G5 | Confiar en la recuperación | Ensayar un archivo correcto y rechazar uno truncado; agotar cuota del navegador; reset local y restaurar datos de prueba. 100% invariantes y recuperación de los datos confirmados. |
| G6 | Conservar todas las funciones de ambos diseños | Destinos completos y diarios, navegación a 320/390/768/1024/1440, teclado y foco, comparación de saldos y acciones. Sin desborde del documento ni errores de ejecución en fixtures de aceptación. |
| G7 | Rendimiento del libro | Preservar límites existentes en 360 transacciones, escala de miles de movimientos, no quitar filas del DOM ni falsear las cifras. Diagnóstico 8× CPU separado del gate obligatorio. |

## Integración y control de calidad

1. Congelar la revisión y el diff sobre un SHA concreto de main. Si hay PRs nuevos de Claude u otro agente, rebasar y verificar solapamientos antes de aplicar.
2. Revisar demo local, capturas y tareas G1–G4 con datos sintéticos exclusivamente.
3. Ejecutar las suites originales y el gate manual Patrimonial; verificar el resultado del candidato exacto. Los tests de estrés opcionales no se ejecutan continuamente en CI.
4. Validar las migraciones/RLS mediante CI desechable; no abrir datos o ejecutar scripts de migración sobre producción.
5. Solo con aprobación del propietario, integrar una rama de revisión y hacer smoke test en una cuenta separada. Dejar Actual como valor inicial al no existir elección previa.
6. Si hay regresión, revertir código y preferencias de presentación, no restaurar/borrar el hogar real.

## Decisiones pendientes para una siguiente versión (no bloquean la demo)

- El libro existente divide el mes en cuatro bloques (1–7, 8–14, 15–21 y 22–fin). Cheque usa fechas reales de cobro, pero un mes con cinco cobros no tiene cinco bloques de libro. Un calendario de períodos de pago de siete días independiente del mes merece una especificación y migración propias; no modificar la semántica actual sin aprobación.
- Conciliación explícita tarjeta↔acreedor y garantías de no duplicación de pasivos: definir la relación de datos y tratamiento de balances negativos, no inferir por nombres.
- Certificar Safari/iOS nativo y sincronización real en una cuenta QA descartable. Las pruebas de Chromium móvil no equivalen a Safari ni a la nube real.
- Medir las metas de tiempo con Axcel (no inferirlas a partir del renderizado automatizado). Priorizar los flujos con errores o pasos innecesarios.

**Decisión recomendada:** aprobar el diseño y la experiencia a partir de la demo; no publicar hasta aceptar los criterios y el CI del commit integrado.

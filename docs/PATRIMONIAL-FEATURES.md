# Inventario de funciones y recorridos

Este inventario sirve para comprobar que Patrimonial no sustituye ni reduce el producto. Las rutas son identificadores internos ya existentes. La configuración por diseño no cambia las operaciones.

## Panel completo (19 destinos)
| Grupo | Página | Funciones que deben preservarse |
|---|---|---|
| Hoy | /hoy | Resumen diario, captura rápida, acceso al modo diario y cierre/rutina. |
| Presupuesto | /cheque | Escenario semanal ligado al hogar, próximos pagos, margen, reserva, horas extra, simulador de compra, proyección, auditoría. |
| Presupuesto | /mes | Libro editable, mes/semana/día, filtros y búsqueda, ingresos/gastos, cuenta, hora, método, notas, pagos, selección masiva, exportación, deshacer. |
| Presupuesto | /detalle | Movimientos, conciliación, asignar cuentas/fechas, coincidencias, excluir/restaurar, métricas. |
| Presupuesto | /presupuesto | Los cinco grupos de presupuesto, límites semanales, revisión y fechas de fijos. |
| Deudas | /deudas | Acreedores, saldos manuales, APR, mínimos, vencimientos/atrasos, cobranza, anotación de pago, plan de cuotas y simulación relacionada. |
| Deudas | /simulador | Comparar estrategias y pago extra, interés y plazo, no ejecutar pagos. |
| Metas | /etapas | Etapas, criterios, avance, emergencia/estabilidad/crecimiento. |
| Metas | /proximos | Vencimientos, calendario, registrar, editar serie, saldo de cuota, fraccionar y resolver conflictos. |
| Metas | /anual | Flujo mensual, comparaciones, resúmenes de ingresos/egresos y ahorro. |
| Patrimonio | /panorama | Patrimonio registrado, composición, cuentas, obligaciones, detalle de salud, recorridos. |
| Patrimonio | /cuentas | Cuentas y saldos, agregar/editar, transferencias en dos patas, gestión segura de vínculos. |
| Patrimonio | /balance | Activos menos pasivos, composición, trayectoria, exportación y vínculos. |
| Patrimonio | /mapa-financiero | Calendario mensual/semanal, eventos previstos/realizados, conexiones entre cuentas, saldo estimado, liquidez diaria; mover previstos o saldo de cuota solo con confirmación. |
| Patrimonio | /equity | Cuentas de inversión, posiciones, valor/coste, ahorro, metas de inversión, desvincular sin borrar activos. |
| Patrimonio | /prop-firms | Evaluaciones, coste, estado, payouts y fondeo, sin duplicar ingreso. |
| Herramientas | /ajustes | Preferencias, diseño independiente, paleta, densidad, tamaños, vistas guardadas, nube, actualizaciones, datos, respaldos, empezar de cero. |
| Herramientas | /categorias | Crear, renombrar por grupo, revisar uso y remover sin afectar homónimos. |
| Herramientas | /ayuda | Guía, exportar/importar, ensayar/restaurar respaldo, enlace a zona de riesgo. |

## Modo diario (33 rutas)
- **Hoy (6):** resumen, anotar, cierre, rutina, patrones, retos.
- **Presupuesto diario (6):** varios, pendientes, presupuesto, mes, movimientos, cheque.
- **Deudas (3):** pasivos, pagos fijos, simulador.
- **Metas (6):** resumen, previstos, apartar, ideas, anual, etapas.
- **Patrimonio (5):** cuentas, balance, capital, fondeo, panorama.
- **Herramientas (3):** categorías, ajustes, guía.
- **Vistas de detalle / Más (4):** mapa financiero, presupuesto completo, próximos completos, más.

Los parámetros de mes, semana, día y ancla siguen resolviendo dentro del mismo diseño. La elección de diseño completo y diario son independientes.

## Recorridos prioritarios
1. **Semana:** planificar cheque → revisar próximos pagos → registrar → conciliar → ajustar límites.
2. **Deuda:** acreedores → simular → programar saldo pendiente. Una cuota reprogramada no altera el vencimiento contractual.
3. **Metas:** revisar etapa → progreso anual → siguientes compromisos.
4. **Patrimonio:** actualizar saldos → medir → conectar cuentas → inversiones → fondeo.
5. **Herramientas:** categorías → preferencias → guía y respaldos.

## Estados que deben verse sin ambigüedad
- Datos inexistentes, importe desconocido, cero real, negativo, vencido, parcial, pagado, previsto no confirmado.
- Sin cuenta, sin fecha, duplicado sospechoso, conflicto de dos confirmaciones, conciliado, excluido reversible.
- Proyección de deuda estimada/provisional, sin saldo conocido, saldo cero liquidado, sin pago mínimo; no prometer fecha exacta.
- Pantalla cargando, sin internet, pendiente de sincronización, conflicto de distintos calendarios, error de una operación, error de una pantalla, confirmación de una operación destructiva.
- Cambio de diseño, cambios de apariencia locales, modo compacto, formulario sin guardar, actualización disponible.

La verificación de diseño no sustituye una auditoría contable. Todas las pruebas del laboratorio usan datos sintéticos.

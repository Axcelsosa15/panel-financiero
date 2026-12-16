# Panel financiero · guía para Cursor y colaboradores

## Qué se está construyendo

La unidad de decisión es el cheque semanal. El panel debe responder cuánto se puede gastar antes del próximo cobro, cuándo faltará liquidez y cuánto cambia la deuda si se paga un extra. Los escenarios se calculan en memoria. No hacen transferencias, registran pagos ni cambian la estrategia del hogar.

## Integración

1. El PR #34 incorpora el almacenamiento privado y la recuperación. Su rama es codex/phase1-private-panel. Ya incluye la navegación del PR #38. El PR #46 parte de esa rama y agrega Mi cheque. Revisar la diferencia de #46 contra #34 para aislar los cambios de planificación.
2. Si se integra #34 primero, comprobar la base de #46 y comparar contra main antes de integrar. Si hubo squash, reaplicar solo los cambios de planificación sobre la base integrada. No publicar datos de prueba personales en Git, capturas, logs o comentarios.
3. La configuración de Pages publica desde main. Los PR no representan la versión publicada. Las verificaciones locales y las pruebas de RLS con usuarios ficticios no demuestran que el login o la migración personal hayan finalizado.

## Desde la edición hasta el cálculo

- src/api.js elige entre SQLite local y cliente estático con VITE_CLIENT_STORE. server/index.js y src/clientStore.js implementan operaciones equivalentes. server/finance.js transforma el modelo con compute(model, fecha) y devuelve las vistas calculadas. No asumir que compute siempre incluye settings. El fondo calculado está en state.kpis.emergencyFund.
- SQLite escucha en loopback. server/txnBatch.js valida selección, conserva las dos patas de una transferencia y usa una transacción para evitar escrituras parciales. Las ediciones masivas de Día, Semana y Mes producen un único guardado.
- En Pages, src/Cloud.jsx controla Supabase Auth con sesión en memoria. src/panelRemote.js lee la última revisión e inserta la siguiente. La migración de supabase/migrations otorga lectura e inserción con RLS y propietario derivado de auth.uid(). La clave compuesta impide sobrescribir una revisión simultánea. Se conservan diez revisiones por usuario. El cuerpo del modelo completo viaja en cada guardado.
- src/clientStore.js guarda primero una copia de trabajo. Solo sustituye el estado confirmado cuando la inserción termina bien. Un conflicto requiere sincronizar y revisar la edición. La pestaña visible consulta metadatos cada minuto. La recarga del modelo es explícita para proteger formularios. lockStore invalida respuestas tardías al cerrar sesión.
- Las copias antiguas del navegador no se suben solas. Cómo usar permite descargar, comparar e importar JSON. Una restauración agrega una revisión completa. Las validaciones cubren IDs, importes, cuentas y transferencias. El historial Git anterior y el almacenamiento local heredado no quedan protegidos por el login.

## Mi cheque

- Ruta #/cheque en src/App.jsx. src/navGroups.js define la marca Ch dentro de Flujo. Mantener el acceso desde Resumen y los términos de búsqueda de src/commandItems.js. No duplicar el panel lateral ni guardar importes en preferencias de navegación.
- src/pages/Paycheck.jsx conserva el escenario temporal. src/paycheck.js usa centavos enteros. Sugiere solo banco y efectivo. Verificar el saldo con movimientos futuros o sin cuenta. El viernes siguiente es editable entre mañana y siete días. Si ya se cobró hoy, ese dinero debe figurar en el saldo inicial.
- Disponible antes del depósito = efectivo inicial − gastos previos − extra único − mínimo protegido − vencimientos hasta el día de cobro inclusive. Si es negativo se muestra el faltante. A igual fecha se descuentan facturas antes del depósito. Los gastos semanales se reservan al cobrar. Horas extra × tarifa neta adicional solo modifica el primer depósito.
- La proyección usa los fijos y mínimos con fecha, independientemente de la ventana de Próximos. Resta lo pagado en la primera ocurrencia, ajusta el día al fin de mes y vuelve al día nominal en meses largos. Las ventanas de 7, 30, 90 y 365 días incluyen hoy. El mínimo intradía puede estar bajo la reserva aunque el cierre sea positivo.
- src/debtScenarios.js utiliza orderDebts y simulate en server/finance.js. Se eliminó el corte de 15 saldos. Avalancha prioriza APR, nieve prioriza saldo y la híbrida comienza por la más pequeña y sigue por APR. Se reparte un pago único y se conserva la suma inicial de mínimos mensuales en cada alternativa. El ahorro se mide contra la misma estrategia sin pago único. APR cero es válido. Un resultado sin liquidar en 360 meses no tiene ahorro total comparable.
- src/financialHealth.js reutiliza el calendario sin depósitos y mantiene el gasto semanal. El primer saldo estrictamente negativo termina la cobertura. El fondo y el efectivo se evalúan por separado porque pueden solaparse. En emergencia se puede consumir el saldo protegido. La meta suma los gastos de las primeras 4, 8, 13 o 26 semanas. El margen anual normalizado usa 52 cheques habituales menos 365 días de gastos. La carga de mínimos usa 12 meses divididos por 52 cheques netos. No equivale a un DTI bancario.
- src/FinancialHealth.jsx presenta la cobertura y la auditoría. Los duplicados se señalan sin eliminarlos. Revisar movimientos futuros, falta de cuenta o fecha, deudas incompletas, fijos y partidas por encima de presupuesto. Los gastos sin fecha y atrasos deben incorporarse manualmente al escenario.

## Pruebas y revisión cruzada

Ejecutar con Node 22 o superior desde la raíz del repositorio.

~~~sh
npm ci
npm test
npm run test:client
npm run build
npm run build:pages
~~~

- server/verify-paycheck.js cubre fechas, cobros, tarjetas y meses cortos. server/verify-scenarios.js cubre 24 saldos sintéticos, centavos, APR cero y horas extra. server/verify-health.js verifica el fondo y la auditoría. El resto de pruebas incluye navegación, cálculos, lotes, sesión y almacenamiento.
- Caso sintético reproducible de verify-health.js. El 16 de diciembre de 2026 hay 250 de efectivo, un fondo registrado de 250, gastos inmediatos de 50, un mínimo de 100 el 18 y gastos semanales de 100 desde el 18. Sin ingresos quedan 0 el 18 y falta efectivo el 25. La cobertura es 9 días. Cuatro semanas cuestan 550 y faltan 300 para la meta. Sumar el fondo al efectivo falsificaría el resultado.
- Revisión solicitada a Cursor. Buscar discrepancias con pagos futuros ya registrados, fijos homónimos y fechas de fin de mes. Validar el menú contraído y el móvil. Responder en #46 con archivo, pasos, resultado esperado y real. Usar datos ficticios y evitar ediciones paralelas durante la revisión.
- Limitaciones conocidas. El calendario mantiene mínimos recurrentes aunque la simulación amortice saldos. El fondo es un importe declarado y no una conciliación bancaria. Las pruebas de renderizado no sustituyen una sesión real en móvil.

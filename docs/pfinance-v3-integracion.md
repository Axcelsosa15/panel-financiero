# P. Finance V3 en la aplicación real: inventario de paridad
Este PR lleva la capa visual del prototipo al marco existente. No incluye el TSX
de ejemplo, las cifras ficticias ni otro motor de deudas/presupuesto. El panel
clásico sigue disponible desde «Panel completo» y las rutas actuales no cambian.

| Flujo existente | Funcionalidades que permanecen |
| --- | --- |
| Hoy | Mi día, Anotar, Cierre, Rutina, Patrones, Retos, selección de widgets, avisos, captura rápida y edición de movimientos. |
| Presupuesto | Varios gastos, Pendientes, Límites, Mes/Semana/Día, Movimientos, Cheque, transferencias, edición y deshacer, asignaciones, topes, comparadores y simulación de compra. |
| Deudas | Pasivos, Pagos fijos, Simulador; acreedores, APR, pagos parciales, mínimos, estados y fechas. |
| Metas | Resumen, Próximos, Apartar, Ideas sin fecha, Anual, Etapas. |
| Patrimonio | Cuentas, Balance, Capital, Fondeo, Panorama, Mapa financiero completo. |
| Herramientas | Categorías, Ajustes y Guía; respaldos, historial, conexiones, preferencias y reinicio protegido. |

Las 29 pestañas y 3 vistas completas se derivan del mismo FLOWS / FULL_VIEWS,
no de un mapa nuevo. Los aliases, navegación en el marco, comandos de búsqueda
y preferencias de última pestaña siguen usando los mismos módulos. Se añade
una lectura del motor existente planPaycheck, únicamente si hay un escenario
guardado y datos suficientes; si no hay datos, muestra un enlace a Cheque
en vez de presentar una cifra ficticia. La fecha del cheque es sugerida y
la tarjeta avisa de estimación provisional cuando faltan datos.

## Criterio de publicación
- Las suites vigentes de dominio, persistencia, edición, navegación y navegador
  deben pasar sin reducir sus umbrales.
- La prueba de navegador recorre las 29 pestañas y 3 vistas completas junto
  con las rutas históricas; comprueba el menú de escritorio, el cheque de
  muestra sin escrituras y la barra móvil de 390/360 px.
- No cambiar esquemas, persistencia, cálculos, credenciales ni datos reales.

## Revisión compacta aprobada
Axcel aprobó la demo V3 Compacta y pidió integrarla. Después Axcel solicitó que V3 sea una versión opcional. El diseño Actual se
mantiene predeterminado. En Herramientas → Ajustes → Versión del diseño se
puede elegir V3 compacta o volver a Actual; la elección se guarda por dispositivo.
En V3, el control de densidad permite comparar los dos espaciados, y el panel
completo sigue accesible.
Se reutiliza el formulario Gasto rápido para las dos acciones de Hoy
(Salida y Entrada), y TxnEditList para Hoy/últimos siete días/mes actual.
La cifra principal y los paneles de distribución y agenda provienen del
mismo escenario Cheque y de sus eventos pendientes. El calendario visual
distingue los vencimientos del depósito sugerido; no muestra cifras ficticias.
El presupuesto mensual, cierres, topes, respaldo, señales, preferencias y
todas las demás páginas siguen presentes.

La hoja de estilos V3 está acotada a la clase s-v3-layout. Sin esa clase, el marco
Actual conserva su estilo, navegación y orden de widgets previos. Las dos
versiones renderizan las mismas tarjetas editables y el mismo estado; cambiar
de diseño no llama al backend ni guarda datos financieros. La prueba de
navegador confirma el diseño predeterminado, el cambio desde Ajustes, la recarga
y la vuelta reversible sin alterar el modelo.

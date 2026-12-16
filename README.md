# Panel financiero

Panel personal con dos modos independientes. Node 22 o superior.

## Pages con Supabase

El build estático requiere correo y contraseña de un usuario de **Authentication → Users** en el proyecto Supabase del panel. Crea un usuario confirmado antes del despliegue. La contraseña del dashboard de Supabase no sirve para entrar al panel. La app no incluye registro. Para uso personal desactiva las altas públicas en la configuración de Auth del proyecto una vez creado el usuario.

- Las credenciales de sesión quedan en memoria. Al recargar, vuelve a iniciar sesión. Cierra la sesión al terminar.
- Primera entrada sin movimientos. Cada cambio confirmado agrega una versión a la cuenta. Al volver a entrar se carga la última. Mientras el panel está visible, se comprueba la versión cada minuto y al regresar a la pestaña. Pulsa **Sincronizar** para cargar los cambios sin cerrar sesión. No hay cola offline.
- Si dos dispositivos editan la misma versión, solo se guarda el primero. Pulsa Sincronizar, revisa los datos y repite la edición descartada.
- En **Cómo usar** puedes exportar JSON, importar una copia, restaurar una de las últimas 10 versiones y revisar posibles duplicados. Cada guardado desplaza la versión más antigua al superar el límite. Los JSON y Excel descargados no están cifrados.
- Para migrar desde Pages, abre la misma URL en el navegador y perfil originales. Inicia sesión y descarga la copia local desde Cómo usar. Después revisa tu correo de cuenta y pulsa **Cómo usar → Revisar datos de este navegador** o importa el JSON. Compara los saldos, deudas y movimientos en la vista previa antes de guardar. La importación reemplaza el modelo completo y no combina dispositivos. Comprueba saldos antes de retirar copias antiguas. El almacenamiento anterior sigue en el navegador y no queda protegido por el nuevo login.
- La primera versión de la app incluía datos en Git. El nuevo build no borra el historial, forks, copias de terceros ni despliegues anteriores.

Para otra instalación aplica la migración de supabase/migrations en un proyecto vacío y sustituye URL y clave **publicable** en src/Cloud.jsx. Nunca uses una clave secreta en el cliente. Las políticas RLS separan las cuentas. Límite de 4 MB por versión JSON normalizada. El flujo de Pages ejecuta las pruebas y publica desde main.

## Desarrollo local

Ejecuta npm ci y npm run dev. Abre http://127.0.0.1:5173. La API de SQLite escucha en 127.0.0.1:8787 sin autenticación. Mantén privados los puertos de Codespaces. Las bases existentes se conservan. No publiques data/ ni copies tus movimientos al repositorio.

- npm test ejecuta las pruebas de SQLite, cálculo e interfaz.
- npm run test:client verifica la persistencia con almacenamiento simulado.
- npm run build y npm start sirven la versión SQLite.
- npm run build:pages genera la versión estática para /panel-financiero/.

## Mi cheque

Abre Flujo → Mi cheque o #/cheque. El escenario es temporal y no registra movimientos. El saldo inicial sugerido suma banco y efectivo. Verifica el saldo conciliado, especialmente si registraste movimientos futuros o sin cuenta.

El próximo cobro comienza en el siguiente viernes y se puede mover dentro de siete días. Introduce el neto previsto, los gastos pendientes hasta cobrar y el gasto semanal posterior. Incluye manualmente atrasos, pagos sin fecha, ahorros previstos y otras salidas que no sean fijos o mínimos ya computados.

Disponible = saldo inicial menos gastos previos, pago extra, vencimientos hasta el día del depósito inclusive y reserva protegida. Los cobros se aplican después de los vencimientos del mismo día. Los escenarios de 7, 30, 90 y 365 días repiten el cheque y los gastos semanales, además de los importes mensuales. No amortizan las deudas. Para créditos que terminan dentro del plazo, las salidas proyectadas pueden ser mayores que las reales.

### Escenarios de deuda y horas extra

En Mi cheque, el neto habitual se repite semanalmente. Las horas extra se multiplican por la tarifa neta adicional que introduzcas y se suman solo al primer depósito. No cambian el disponible antes del cobro.

El comparador aplica el pago único a los saldos actuales y compara cada estrategia con su propia versión sin ese pago. Mantiene la suma inicial de mínimos como presupuesto mensual, reasignando los importes liberados. La híbrida comienza por la deuda más pequeña y continúa por APR descendente. No hay límite de quince filas. Una tasa cero es válida. Si falta saldo, tasa o mínimo de una deuda activa, el comparador pide completar los datos.

La simulación empieza el próximo mes, con interés mensual y un horizonte máximo de 360 meses. Los ahorros quedan sin estimar si no se alcanza la liquidación dentro del horizonte. No incorpora comisiones, nuevas compras ni cambios de tasa. La vista de liquidez conserva los vencimientos previstos, incluso si el escenario de amortización extingue una deuda. Los escenarios no efectúan pagos.

## Mantenimiento

[Guía de integración, fórmulas y pruebas](docs/panel-coordination.md)

# Panel financiero

Panel personal con dos modos independientes. Node 22 o superior.

## Pages con Supabase

El build estático requiere correo y contraseña de un usuario de **Authentication → Users** en el proyecto Supabase del panel. Crea un usuario confirmado antes del despliegue. La contraseña del dashboard de Supabase no sirve para entrar al panel. La app no incluye registro. Para uso personal desactiva las altas públicas en la configuración de Auth del proyecto una vez creado el usuario.

- Las credenciales de sesión quedan en memoria. Al recargar, vuelve a iniciar sesión. Cierra la sesión al terminar.
- Primera entrada sin movimientos. Cada cambio confirmado agrega una versión a la cuenta. Al volver a entrar se carga la última. Mientras el panel está visible, se comprueba la versión cada minuto y al regresar a la pestaña. Pulsa **Sincronizar** para cargar los cambios sin cerrar sesión. No hay cola offline.
- Si dos dispositivos editan la misma versión, solo se guarda el primero. Pulsa Sincronizar, revisa los datos y repite la edición descartada.
- En **Cómo usar** puedes exportar JSON, importar una copia, restaurar una de las últimas 10 versiones y revisar posibles duplicados. Cada guardado desplaza la versión más antigua al superar el límite. Los JSON y Excel descargados no están cifrados.
- Para migrar desde Pages, abre la misma URL en el navegador y perfil originales. Descarga la copia local desde la pantalla de entrada. Inicia sesión, revisa tu correo de cuenta y pulsa **Cómo usar → Revisar datos de este navegador** o importa el JSON. Compara los saldos, deudas y movimientos en la vista previa antes de guardar. La importación reemplaza el modelo completo y no combina dispositivos. Comprueba saldos antes de retirar copias antiguas. El almacenamiento anterior sigue en el navegador y no queda protegido por el nuevo login.
- La primera versión de la app incluía datos en Git. El nuevo build no borra el historial, forks, copias de terceros ni despliegues anteriores.

Para otra instalación aplica la migración de supabase/migrations en un proyecto vacío y sustituye URL y clave **publicable** en src/Cloud.jsx. Nunca uses una clave secreta en el cliente. Las políticas RLS separan las cuentas. Límite de 4 MB por versión JSON normalizada. El flujo de Pages ejecuta las pruebas y publica desde main.

## Desarrollo local

Ejecuta npm ci y npm run dev. Abre http://127.0.0.1:5173. La API de SQLite escucha en 127.0.0.1:8787 sin autenticación. Mantén privados los puertos de Codespaces. Las bases existentes se conservan. No publiques data/ ni copies tus movimientos al repositorio.

- npm test ejecuta las pruebas de SQLite, cálculo e interfaz.
- npm run test:client verifica la persistencia con almacenamiento simulado.
- npm run build y npm start sirven la versión SQLite.
- npm run build:pages genera la versión estática para /panel-financiero/.

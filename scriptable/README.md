# Widget de tu ritmo en la pantalla de inicio (Scriptable)

Tu presupuesto de hoy, cuánto te queda y cómo vas, sin abrir el panel.
Sin cuenta Apple Developer: usa [Scriptable](https://scriptable.app),
gratis en la App Store.

Lo honesto primero: es un widget de verdad en tu pantalla, pero el
refresco lo decide iOS (típicamente cada 15–30 minutos, sin garantía) y
no es Live Activity. Si los datos son de ayer, el widget lo dice en vez
de enseñar cifras viejas.

## Instalación (5 minutos, una sola vez)

1. **Genera tu token.** En el panel: **Más → Notificaciones y widget →
   Generar token del widget**. Te enseña un bloque de configuración de
   tres líneas; cópialo. El token solo puede leer tu snapshot de ritmo
   (totales, sin conceptos ni cuentas) y se guarda en Supabase solo como
   hash. No se vuelve a enseñar: si lo pierdes, genera otro.
2. **Instala Scriptable** desde la App Store.
3. **Crea el script.** En Scriptable toca **+**, borra lo que haya y pega
   todo el contenido de `PanelRitmoWidget.js`. Donde el script dice
   «Pega aquí tu bloque de configuración», reemplaza las tres constantes
   con tu bloque copiado. Ponle nombre, por ejemplo «Mi ritmo», y ejecútalo
   una vez con ▶ para ver la vista previa con tus números.
4. **Agrega el widget.** Mantén presionada la pantalla de inicio → **+**
   → busca **Scriptable** → tamaño mediano (o pequeño) → Agregar widget.
   Mantén presionado el widget nuevo → **Editar widget** → Script:
   «Mi ritmo». También funciona en la pantalla de bloqueo (rectangular).

Tocar el widget abre el panel en Hoy.

## Revocar o cambiar el token

En el panel: Más → Notificaciones y widget → **Revocar token** apaga el
widget al instante. **Generar token nuevo** revoca el anterior; hay que
pegar el bloque nuevo en el script.

## Si algo se ve mal

- **«Sin conexión con tu panel»**: token revocado o mal pegado, o sin
  internet. Revisa las tres constantes del script.
- **«Datos de ayer. Abre el panel.»**: el snapshot se publica al guardar
  con sesión; abrir el panel y anotar algo lo refresca.
- **«Pon tus límites en el panel»**: aún no tienes límites mensuales, así
  que no hay ritmo que enseñar.

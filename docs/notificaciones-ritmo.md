# Ritmo fuera de la app: snapshot, notificación inteligente y widget

El panel publica un **snapshot de ritmo** (presupuesto de hoy, cuánto queda
hoy, % del día usado, próximos 7 días y restante del mes) cada vez que la
sincronización con Supabase confirma un guardado. Con ese snapshot:

- la **notificación inteligente** (Web Push) avisa al cruzar el 80 % y el
  100 % de tu día, si el mes se pasa, y con un resumen a las 8:00 AM;
- el **widget de Scriptable** enseña tu ritmo en la pantalla de inicio.

Sin cuenta Apple Developer y sin Mac. Lo que esta ruta NO puede: Live
Activity / Dynamic Island (solo app nativa). El refresco del widget lo
decide iOS (típicamente cada 15–30 min).

## Piezas

| Pieza | Dónde |
| --- | --- |
| Productor del snapshot | `src/ritmoSnapshot.js` + `src/sync/ritmoSnapshotSync.js` |
| Tablas y token del widget | migración `20261220033000_ritmo_snapshot_push.sql` |
| PWA (manifest, iconos, service worker: precarga + push) | `public/` + `index.html` |
| Activar notificaciones y generar token | Más → Notificaciones y widget |
| Envío | Edge Function `supabase/functions/ritmo-push/` |
| Widgets | `scriptable/PanelRitmoWidget.js`, `PanelHoyWidget.js`, `PanelBloqueoWidget.js`, `PanelMetaWidget.js` |

La fórmula es la misma función que usa Hoy: presupuesto de hoy = lo que
había del mes al amanecer ÷ días que quedan contando hoy; queda hoy = ese
presupuesto − lo gastado hoy; semana = ritmo × 7 sin pasar de lo que había.
El presupuesto del día no se mueve mientras gastas. El estado también es el
de Hoy: apretado desde el 80 %, pasado por encima del 100 %. Sin límites
mensuales no se inventan cifras. Ojo con una decisión conocida:
`hoy.gastado` incluye fijos, deuda y ahorro (el criterio actual del
panel), así que el día que se paga la renta el % del día salta. Si se
quiere un ritmo solo de gasto variable, se cambia el productor.

## Reglas de notificación y anti-spam

| Regla | Cuándo | Defecto |
| --- | --- | --- |
| `manana` | 8:00 AM local por defecto (selección 7–11 AM por aparato): «De tu presupuesto quedan $X para hoy» | encendida |
| `umbral-80` | el % del día cruza 80 hacia arriba | encendida |
| `umbral-100` | gastas más que tu día, aunque sea un centavo | encendida |
| `manana-baja` | 9:00 PM por defecto, recordatorio si el cierre está pendiente; informa si mañana baja ≥ 20 % vs hoy. Con snapshot antiguo aplica solo la segunda condición. | encendida |
| `mes-exceso` | el restante del mes cruza a negativo | encendida |
| `gasto-grande` | un gasto de hoy cruza el 80 % de tu día | encendida |
| `meta-cerca` | tu meta principal cruza el 90 % | encendida |
| `deuda-vence` | 8:00 AM, deuda que vence en 3 días | encendida |
| `racha-7` | llegas a 7 días seguidos dentro del ritmo | encendida |

- Máximo **3 notificaciones al día por aparato**; prioridad: mes-exceso > deuda-vence >
  umbral-100 > gasto-grande > umbral-80 > meta-cerca > manana-baja >
  racha-7 > manana. Lo que sobra se descarta, no se encola.
- **Silencio 10:00 PM – 7:00 AM** locales (zona guardada en la
  suscripción); lo que caiga ahí se descarta, salvo mes-exceso, que espera
  a las 7:00 AM (si ayer no se avisó ya, aunque no abras el panel). Solo el
  cierre programado explícitamente a las 10 u 11 PM puede salir durante el silencio.
- Una petición rechazada explícitamente por el servicio push no gasta el cupo del aparato. Con resultado de red ambiguo, la reserva se mantiene para no enviar dos veces; no se afirma entrega.
- Cada regla, **una vez por día local y aparato** (tabla `notificaciones_enviadas`, reserva atómica), aunque
  borres un gasto y vuelvas a cruzar el umbral.
- Sin presupuesto no se avisa del ritmo. Un cierre pendiente confirmado por el diario sí puede recibir el recordatorio en la hora elegida.
- Interruptores por regla en Más → Notificaciones y widget.

## Puesta en marcha (pasos del dueño, una sola vez)

El código entra por PR y la migración se aplica sola al unir a `main`
(integración de GitHub de Supabase; ver `supabase/README.md`). Quedan
estos pasos manuales, en orden:

### 1. Generar las llaves VAPID (desde el panel, sin terminal)

En el panel: **Más → Notificaciones y widget → Llaves VAPID → Generar
llaves**. El par se genera en tu propio navegador (WebCrypto, ECDSA
P-256, mismo formato que `npx web-push generate-vapid-keys`): el par se
enseña junto en la misma sección, con botón para copiar cada clave, y la
pública además se rellena sola en su campo de la tarjeta. La privada se
enseña **una sola vez**. No se
guarda en el aparato ni en Supabase: cópiala en ese momento y pégala solo
como secreto en el paso 2. **La privada no va en el repo ni en chats.**
La pública es pública por diseño y sí puede compartirse.

Si ya había una clave pública puesta, la tarjeta avisa antes de generar
otro par: las suscripciones anteriores dejan de servir y cada aparato
debe activar las notificaciones de nuevo con la clave nueva (y los
secretos de Supabase deben ser los del par nuevo).

Alternativa con terminal, si la prefieres: `npx web-push
generate-vapid-keys` y pegar la pública en la tarjeta a mano.

### 2. Secretos y despliegue de la Edge Function

En Supabase → Edge Functions → Secrets, crear:

- `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`: las del paso 1.
- `VAPID_SUBJECT`: `mailto:` + tu correo.

Y desplegar la función, de una de estas dos formas:

- **Desde el dashboard** (sin terminal): Supabase → Edge Functions →
  Deploy a new function → Via Editor, nombre exacto `ritmo-push`. La
  función son dos archivos de este repo, `supabase/functions/ritmo-push/
  index.ts` y `reglas.js` (el primero importa el segundo con
  `./reglas.js`): súbelos/crea ambos en el editor conservando esos
  nombres, o arrastra un zip de la carpeta `ritmo-push` al editor, y
  pulsa Deploy. Deja la verificación de JWT **activada** (la función
  además exige que el token sea del propio usuario o service role).
- **Con la CLI** de Supabase, desde este repo:

  ```bash
  supabase functions deploy ritmo-push
  ```

(`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta la plataforma.)

### 3. Clave pública en el panel

Si generaste las llaves en la tarjeta (paso 1), la pública ya quedó
puesta sola. Si las generaste con terminal, pégala una vez en Más →
Notificaciones y widget → «Clave pública VAPID». Queda guardada en este
aparato y en tu suscripción, así que tus otros aparatos la leen de ahí.
(Opcionalmente también puede venir del build como `VITE_VAPID_PUBLIC_KEY`;
si está, manda esa.) Sin clave, la tarjeta dice exactamente que falta y
no pide permiso de notificaciones.

### 4. Reloj: horarios por aparato, deuda por vencer y cierre configurable

Los umbrales se evalúan solos al guardar (el panel avisa a la función).
El resumen de mañana y el aviso de cierre necesitan un reloj que
llame a la función cada hora con `{"modo":"reloj"}`; la función decide por
la zona horaria de cada suscripción si toca mandar algo. Con `pg_cron` +
`pg_net` en Supabase (SQL editor), guardando la service role key en Vault:

```sql
-- Una sola vez: extensiones y guardar la clave en Vault.
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- (pegar la service role key de Settings → API; no va en el repo ni en chats)
select vault.create_secret('<SERVICE_ROLE_KEY>', 'ritmo_push_key');

select cron.schedule(
  'ritmo-reloj',
  '5 * * * *',
  $$
  select net.http_post(
    url := 'https://<proyecto>.supabase.co/functions/v1/ritmo-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'ritmo_push_key')
    ),
    body := '{"modo":"reloj"}'::jsonb,
    -- 20 s: con la función y la base en frío, los 5 s por defecto no bastan.
    timeout_milliseconds := 20000
  );
  $$
);
```

Si este paso se salta, los cruces (80/100 %, gasto grande, meta cerca,
racha, mes-exceso) funcionan igual al guardar. El resumen 8 AM, el aviso
de deuda a 3 días y el cierre (9 PM por defecto) necesitan el reloj: sin él no llegan
con el panel cerrado. El resumen usa el snapshot de hoy o, si aún no has
abierto el panel, el de ayer del mismo mes: manda el «mañana» que ayer
quedó calculado y dice «Con lo anotado hasta ayer». Con dos días sin abrir,
el día 1 o con el mes ya pasado no hay resumen. Si a la hora elegida algo falla, el resumen se reintenta durante las dos horas siguientes, sin repetirse. La deuda conserva su ventana independiente 8–10 AM;
el resumen tardío no sale si ese día ya abriste el panel. El cierre solo
se evalúa durante la hora local configurada. El snapshot aditivo incluye `cierreCompletado` solo si el diario conoce el estado de la fecha. Si está cerrado no se avisa; si está pendiente se puede recordar, sin exigir que mañana baje. Los snapshots anteriores conservan la regla de ritmo original. Contrato de las preferencias:
- La suscripción guarda `reglas["hora-manana"]` (7–11 AM, defecto 8) y `reglas["hora-cierre"]` (7 AM–11 PM, o nulo para seguir el horario del hogar). Son horas enteras en la zona IANA registrada de cada dispositivo. Se actualiza la zona cuando activas o guardas preferencias. El cron horario puede ejecutar dentro de la hora, no necesariamente en el minuto cero.
- `settings.cierrePorDia` sigue siendo el horario de cierre del hogar (siete horas, lunes a domingo, 7–23, defecto 21). El dispositivo sin hora propia lo hereda por snapshot. La configuración diaria global para la tarjeta de Hoy no cambia al elegir un horario push individual.
- Cada aparato puede elegir y recibir en horarios diferentes. El límite de tres y la deduplicación son por aparato/día local (no se consume el cupo del otro aparato). El nuevo RPC privado de service_role reserva atómicamente usando el hash SHA-256 del endpoint registrado, sin guardar el endpoint en el registro anti-spam. Conserva registros históricos globales como reserva conservadora en el día de transición; no se migran ni borran filas.
- El reloj evalúa solo el snapshot confirmado (hoy para cierre; hoy o ayer dentro del mes para resumen). Si el cierre fue completado sin conexión y aún no se sincronizó, el servidor no puede conocerlo. Si el snapshot de hoy no está confirmado, no se presume pendiente. El widget y el resumen no afirman entrega. Avisos de prueba son explícitos al aparato registrado.
- El proveedor puede entregar tarde o no entregar: los TTL limitan vigencia; la app no puede garantizar silencio tras aceptación de un servicio push. No se reintenta un resultado de red ambiguo, que pudo ser aceptado. El cruce de ritmo superior prevalece sobre el aviso redundante de gasto grande cuando ambos están habilitados.
- Despliegue futuro: primero migración aditiva `20261229090000_ritmo_claim_aparato.sql` aprobada y backend verde; luego Edge Function y web coordinadas. No es seguro volver a la versión antigua de la función durante el mismo día local (el ledger antiguo desconoce las nuevas reservas por aparato), por lo que se pausa el reloj/avisos y se corrige hacia adelante antes de reanudar. La migración no modifica el hogar ni otorga permisos a clientes.
Tras unir este cambio hay que redesplegar la función `ritmo-push` para que
el horario configurable corra en Supabase (paso 2 de esta guía). Si la base no
responde, la función devuelve 500 en vez de «0 enviadas». Para apagar el reloj:
`select cron.unschedule('ritmo-reloj');`

### 5. En el iPhone: instalar y activar

1. Abrir el panel en Safari → Compartir → **Agregar a pantalla de inicio**.
   Sin este paso iOS no entrega Web Push (iOS 16.4+).
2. Abrir el panel **desde el icono nuevo**, entrar a tu cuenta y ir a
   **Más → Notificaciones y widget → Activar notificaciones**. iOS pide el
   permiso ahí, desde ese toque.
3. Tocar **Enviar aviso de prueba**: solicita únicamente al aparato registrado que usas. Si el servicio acepta, eso no confirma entrega; verla en el aparato sí. Un servicio antiguo no admite el modo individual y debe actualizarse antes de reintentar. Si
   no llega, revisa los secretos y el despliegue del paso 2.
4. Ajustar los interruptores por regla si quieres.

### 6. Widgets de Scriptable (cuatro, mismo token)

1. Instalar **Scriptable** (gratis, App Store).
2. En el panel: Más → Notificaciones y widget → **Generar token del
   widget**. Se enseña una sola vez un bloque de configuración; copiarlo.
3. En Scriptable: crear un script nuevo por widget, pegar el archivo que
   quieras (`PanelRitmoWidget.js` mediano configurable,
   `PanelHoyWidget.js` pequeño, `PanelBloqueoWidget.js` rectangular de
   bloqueo, `PanelMetaWidget.js` pequeño de meta) y pegar el bloque de
   configuración donde cada script lo indica. El token solo puede leer tu
   snapshot (ritmo, meta principal, deuda próxima, gasto grande y racha);
   revocarlo es el botón «Revocar token» en el panel y apaga los cuatro.
4. Mantener presionada la pantalla de inicio → + → Scriptable → el tamaño
   de la tabla en `scriptable/README.md` → mantener presionado el widget
   → Editar widget → Script: el que creaste.

## Qué pasa si algo falta

- **Migración sin aplicar**: el panel no se rompe; el snapshot simplemente
  no se publica y la tarjeta de Más lo dice.
- **Función sin desplegar o sin secretos**: no llegan notificaciones; el
  panel y el widget siguen funcionando. Al enviar la prueba, la tarjeta
  dice el motivo preciso: qué secreto falta (`faltan-secretos-vapid`),
  cuál está mal formado (`vapid-invalido`: subject sin `mailto:`, clave
  incompleta o par que no encaja) o si el servicio push rechazó la firma
  (`envio-rechazado`, típico cuando el par de secretos no es el de la
  suscripción: generar par nuevo, actualizar secretos y reactivar).
  Ojo: unir un PR **no** redespliega la función en Supabase; si cambia
  `supabase/functions/ritmo-push/`, hay que volver a desplegarla como en
  el paso 2 (dashboard o CLI). La función responde con cabeceras CORS y
  atiende el preflight `OPTIONS`: sin eso el navegador ejecuta el envío
  pero no puede leer la respuesta, y el panel enseñaba un falso error
  aunque la notificación sí llegaba.
- **Suscripción vencida** (404/410 al enviar): la función la borra sola.
- **Snapshot de ayer**: el widget dice «Datos de ayer. Abre el panel.» en
  vez de enseñar cifras viejas como si fueran de hoy.

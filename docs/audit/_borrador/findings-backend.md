# Hallazgos — backend (Supabase, integridad, seguridad, privacidad)

Base: main a8a6fb86. Migraciones aplicadas a un PostgreSQL 16 local desechable (test_bootstrap.sql + las 17 migraciones en orden, igual que backend-check.yml); los 12 verify_*.sql y los 2 .sh de concurrencia pasan en verde antes de las pruebas propias.

### Un fallo con origen «trazabilidad» bloquea la subida de TODO el registro de fallos a la nube
- Categoría: Testing y manejo de errores
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/CifraTraza.jsx:22, src/TrazaHoja.jsx:39, src/Disponibilidad.jsx:21 (anotarError(error,"trazabilidad")); supabase/migrations/20261223030000_panel_errors.sql:9 (check origen in ('pantalla','codigo','promesa','sync')); src/registroErrores.js:90-105 (subirErrores inserta la cola entera en un solo insert y, si falla, `return` sin quitar nada)
- Evidencia: en la base local, como authenticated:
  `insert into public.panel_errors(ocurrio_at,origen,mensaje,veces) values (now(),'sync','fallo real de sync',1),(now(),'trazabilidad','fallo traza',1);`
  → `ERROR: new row for relation "panel_errors" violates check constraint "panel_errors_origen_check"`. PostgREST manda el array como un solo INSERT, así que se rechaza el lote completo. El JSDoc de anotarError declara `"pantalla"|"codigo"|"promesa"|"sync"`, pero tres llamadores pasan "trazabilidad".
- Actual vs esperado: actual — tras el primer fallo de trazabilidad, cada subirErrores() falla y ningún fallo (tampoco los de sync o pantalla) llega a panel_errors; la fila mala no sale de la cola hasta que entren 20 fallos distintos más nuevos (MAX_COLA) — repetirla solo suma `veces`. Esperado: o el origen se acepta, o se normaliza/descarta en el cliente, y una fila inválida no bloquea a las demás.
- Causa raíz: valor nuevo de `origen` añadido en el cliente sin migración ni normalización; subida todo-o-nada sin aislar filas inválidas.
- Impacto: se pierde la observabilidad remota (Más › fallos recientes de la nube y la tabla) justo cuando hay fallos de cifras; sin pérdida de datos financieros. Condiciones: cualquier excepción dentro de una traza de cifra (CifraTraza/TrazaHoja/Disponibilidad).
- Arreglo recomendado: en anotarError mapear origen desconocido a "codigo" (o agregar 'trazabilidad' con una migración aditiva `alter table ... drop constraint ...; add constraint ... check (origen in (...,'trazabilidad'))`); en subirErrores, si el insert devuelve 23514, reintentar fila por fila y descartar la inválida.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; la opción migración requiere la etiqueta migracion-aprobada.
- Criterio de aceptación + prueba que lo verificaría: verify_panel_errors.sql inserta un lote con un fallo de trazabilidad y uno de sync y ambos quedan (o el cliente lo normaliza); verify-registro-errores.js comprueba que anotarError(e,"trazabilidad") produce un origen permitido.
- Puntuación (0-100 each): financiero 0, integridad 20, funcional 45, frecuencia 40, UX 25

### La redacción de fallos deja pasar montos enteros, nombres y tokens no-JWT; en `pila` el mensaje va casi sin tapar
- Categoría: Seguridad y privacidad
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/registroErrores.js:20-27 (limpiar), :63-64 (el `\d{3,}`→[n] solo se aplica a `mensaje`, no a `pila`)
- Evidencia: `node /tmp/audit-backend/scripts/redact.mjs` importando el módulo real:
  - "No alcanza: saldo 3400 y pago 1250" → sin cambios
  - "pago de 45 a Chase Sapphire" → sin cambios (nombre de cuenta/deuda y monto)
  - "monto 1.234,56 no válido" → sin cambios; "1250.505 excede" → sin cambios
  - token de 64 hex (formato del token de Scriptable) → sin cambios; "refresh_token v1.MjAy…" → sin cambios; "sb_publishable_…" → sin cambios
  - URL con `#access_token=abc.def&refresh_token=xyz` → sin cambios (solo se quita lo que va tras «?»)
  Y con un Error real en V8 (Chrome/Android, que es donde corre la app): `mensaje: No alcanza: saldo [n] y pago [n] a Chase Sapphire` pero `pila: Error: No alcanza: saldo 3400 y pago 1250 a Chase Sapphire` — la primera línea de `error.stack` repite el mensaje y en `pila` no se aplica `\d{3,}`.
- Actual vs esperado: SECURITY.md:16 promete que se «tapan montos, correos, claves»; en la práctica se tapan solo montos con `$`, con coma de miles o con 1–2 decimales, emails y JWT. Esperado: pila con la misma limpieza que mensaje (o pila sin la línea del mensaje), y patrones para enteros ≥3 cifras fuera de `file:line:col`, hex/base64 largos y fragmentos `#…token=`.
- Causa raíz: lista negra de patrones incompleta; dos limpiezas distintas para mensaje y pila.
- Impacto: datos financieros de la persona (montos, nombres de cuentas/deudas que aparecen en mensajes de error) quedan en panel_errors y en logs de PostgREST; RLS solo deja verlos al dueño, así que el riesgo es moderado (soporte/capturas, logs del proveedor). Condiciones: cualquier excepción cuyo texto incluya cifras o nombres.
- Arreglo recomendado: en anotarError: `pila: limpiar(quitarPrimeraLinea(stack)).replace(/(?<![:\w])\d{3,}(?![\d:)])/g,"[n]")`; ampliar limpiar con `/\b[a-f0-9]{32,}\b/gi`, `/\b[A-Za-z0-9_-]{24,}\b/` (con cuidado de no comerse nombres de archivo), `/[#&](access|refresh)_token=[^&\s]*/`, y `/\b\d+([.,]\d+)+\b/`. Opción más segura: subir solo nombre del error + `file:line:col` de la pila, nunca texto libre.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; ajustar server/verify-registro-errores.js:17-21.
- Criterio de aceptación + prueba que lo verificaría: casos de arriba agregados a verify-registro-errores.js dan "[monto]/[n]/[clave]" tanto en mensaje como en pila, y "at f (index-AbC.js:12:3450)" sigue intacto.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 10, frecuencia 35, UX 10

### Restaurar una versión guardada anterior a una suscripción (o a un pago parcial vinculado) falla siempre, con un mensaje que manda a «actualizar»
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: supabase/migrations/20261229173607_panel_protect_subscription_book.sql:33-35 y :172-193 (libro de suscripciones solo-crece: no puede desaparecer ni perder contratos); supabase/migrations/20261229085000_panel_protect_partial_evidence.sql:43-56 (partialLinks solo-crece); public.panel_restore_revision → panel_commit (UPDATE dispara los triggers); src/sync/cloud.js:967-1013 (restoreCloudVersion) y :544 (mensaje)
- Evidencia: script /tmp/audit-backend/scripts/restore_test.sql en la base local: commit rev1 sin `settings.subscriptionsV1`, commit rev2 con un contrato, `panel_restore_revision(owner,2,1)` → `ERROR: panel_subscription_book_update_required … protect_subscription_book_on_write() line 33`. El estado queda en rev 2 (no hay daño), pero la versión listada en «Versiones guardadas › Volver a esta» no se puede restaurar nunca. Lo mismo pasa con cualquier versión cuyo plan aún no tenía partialLinks que hoy sí tiene (prior→entry null → raise).
- Actual vs esperado: actual — la lista (listPanelSnapshots, hasta 60) ofrece versiones irrestaurables; al elegir una, la sincronización pasa a estado "error" con «La nube protegió el historial de Suscripciones. Actualiza P. Finance…», que sugiere que actualizar la app lo arregla (no lo arregla). Esperado: el cliente marca/deshabilita esas versiones o restaura «todo menos el libro de suscripciones/evidencia» (fusionando el libro actual en el modelo restaurado), con un mensaje honesto.
- Causa raíz: las guardas de solo-crecer se añadieron para clientes viejos, sin excepción ni fusión para la ruta deliberada de restauración; docs/RESTAURAR.md y BACKEND.md:45 describen la restauración como siempre posible.
- Impacto: la red de seguridad «volver a una versión de hace días» deja de existir para todo lo anterior al primer contrato o pago parcial vinculado; el usuario queda con solo el respaldo JSON local (que tampoco puede reimportar si omite el libro: clientStore.js:694 lo rechaza). Sin pérdida de datos. Condiciones: haber creado al menos una suscripción o un vínculo parcial después de la versión elegida.
- Arreglo recomendado: en panel_restore_revision, antes de llamar a panel_commit, injertar en saved_model el `settings.subscriptionsV1` actual y los partialLinks actuales de los planes con la misma identidad (jsonb_set), o hacerlo en el cliente con subscriptionBookMerge antes de un commit normal; y en la UI filtrar/avisar. Ajustar el texto de cloud.js:544 para la ruta de restaurar.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M; migración aditiva (create or replace) con etiqueta migracion-aprobada, o cambio solo-cliente.
- Criterio de aceptación + prueba que lo verificaría: nuevo verify_restore_after_subscription.sql: rev1 sin libro, rev2 con contrato, restore(1) aplicado = true y el contrato sigue en el estado; prueba de navegador: la versión irrestaurable se muestra deshabilitada o se restaura conservando el libro.
- Puntuación (0-100 each): financiero 10, integridad 35, funcional 50, frecuencia 20, UX 45

### Al cerrar sesión el aparato sigue suscrito a los avisos push de la cuenta anterior, y otra cuenta no puede activar avisos en ese aparato
- Categoría: Seguridad y privacidad
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/sync/cloud.js:365-404 (signOut no llama a desactivarNotificaciones ni borra la fila de push_subscriptions); src/pushClient.js:175-195 (select por endpoint + upsert onConflict "endpoint"); supabase/migrations/20261220033000_ritmo_snapshot_push.sql (endpoint `unique` global + políticas «solo lo mío»)
- Evidencia: en la base local:
  1) como usuario A: `insert into push_subscriptions(user_id,endpoint,...) values (A,'https://fcm.googleapis.com/fcm/send/E1',...)` → INSERT 0 1
  2) como usuario B (mismo navegador → mismo endpoint, mismo VAPID): `select count(*) … where endpoint=E1` → 0 (RLS lo oculta, así que pushClient cree que no existe)
  3) `insert … values (B,E1,…) on conflict (endpoint) do update …` (lo que hace supabase-js upsert) → `ERROR: new row violates row-level security policy (USING expression) for table "push_subscriptions"`.
  Como signOut solo hace `auth.signOut({scope:"local"})`, la fila de A sigue apuntando a ese navegador y el cron `reloj` (ritmo-push/index.ts:268-302) sigue enviando a ese aparato los avisos de A, cuyo cuerpo lleva montos y nombres (reglas.js:76-147: «Te quedan $X…», «<deuda> vence en 3 días… Mínimo $Y»).
- Actual vs esperado: actual — tras «Salir» en un aparato prestado o compartido, ese aparato sigue mostrando en la pantalla de bloqueo los totales y deudas de la cuenta anterior; si otra persona entra y activa avisos, falla con «base-sin-respuesta». Esperado: al salir se borra la suscripción de ese endpoint (y/o se hace `unsubscribe()`), y el alta resuelve un endpoint ya tomado por otra cuenta (por ejemplo con una RPC security definer que reasigne el endpoint al que presenta la suscripción viva, o borrando y volviendo a suscribir).
- Causa raíz: el ciclo de vida de la suscripción push no está ligado a la sesión; unicidad global del endpoint más RLS por dueño.
- Impacto: privacidad (cifras de una cuenta visibles en el aparato de otra) y función (la segunda cuenta no puede tener avisos). Condiciones: aparato usado por dos cuentas, o «Salir» en un aparato que no es tuyo — justo el caso que el mensaje de signOut prevé («Si este aparato no es tuyo…»).
- Arreglo recomendado: en signOut, antes de auth.signOut, `await desactivarNotificaciones(supabase).catch(()=>{})` (borra la fila por endpoint y hace unsubscribe); en activarNotificaciones, si el upsert devuelve 42501, `unsubscribe()` y suscribir de nuevo (endpoint nuevo).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; prueba de navegador de cierre de sesión.
- Criterio de aceptación + prueba que lo verificaría: prueba con supabase falso: activar avisos como A, signOut, comprobar que se pidió `delete … eq(endpoint)` y `unsubscribe()`; activar como B en el mismo navegador termina en ok.
- Puntuación (0-100 each): financiero 0, integridad 10, funcional 35, frecuencia 15, UX 35

### La guardia de migraciones no ata el sí a un contenido: tras poner «migracion-aprobada», commits nuevos al mismo PR pasan sin nueva revisión; y el filtro de destructivas no ve UPDATE masivo, DELETE con WHERE trivial, ni aflojar RLS
- Categoría: Backend y Supabase
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: server/migration-guard.js:106-145 (revisarMigraciones solo mira si la etiqueta existe), :86-99 (sentenciasDestructivas); .github/workflows/migration-guard.yml:9-11 (re-corre en `synchronize`, pero la etiqueta sigue puesta)
- Evidencia: `node /tmp/audit-backend/scripts/guard.mjs` con la función real:
  `pass update public.panel_state set model = '{}'::jsonb;` · `pass delete from public.panel_revisions where true;` · `pass delete from public.panel_state where 1=1;` · `pass alter table public.panel_state disable row level security;` · `pass drop policy … ; create policy x … using (true);` · `pass grant all on public.panel_state to anon;` · `pass drop function public.panel_commit(...)` · `pass alter table public.panel_state rename to panel_state_old;` (solo `drop table`, `truncate`, `delete` sin where y `alter … type` se marcan). Y main() no compara HEAD_SHA con el commit en que se puso la etiqueta: cualquier push posterior al PR etiquetado vuelve a dar «Aprobada para unir».
- Actual vs esperado: la etiqueta, que según el propio archivo «se pone solo cuando Axcel dice que sí en palabras», aprueba cualquier SQL futuro de ese PR; y una migración que vacía el hogar de todos los usuarios o abre RLS a anon no pide «migracion-destructiva-ok». Esperado: la aprobación se invalida con cada cambio en supabase/migrations (p. ej. el job quita la etiqueta en `synchronize` si cambió un .sql, o exige que la etiqueta se haya puesto después del último commit que toca migraciones), y el filtro marca `update` sin where o con where trivial, `delete … where true|1=1`, `disable row level security`, `drop policy`, `grant … to anon|public`, `drop function|view|trigger`, `rename`.
- Causa raíz: aprobación por estado (etiqueta) y no por contenido; lista de patrones centrada en borrar tablas.
- Impacto: el único freno antes de que una migración cambie la base REAL (integración GitHub→Supabase) puede saltarse sin querer cuando un agente sigue empujando commits al PR ya aprobado. También: la guardia solo compara la fecha con la base del PR; dos PR abiertos a la vez pueden quedar fuera de orden al unirse si nadie re-ejecuta el check (main sin protección, TD2). Condiciones: PR con migración que recibe commits tras el sí.
- Arreglo recomendado: en el workflow, en `synchronize` con cambios en supabase/migrations, fallar con «la aprobación quedó vieja: vuelve a poner la etiqueta» (usar la API de eventos del PR para la fecha de `labeled` vs. la fecha del último commit que toca migraciones; con `pull-requests: read` basta); ampliar sentenciasDestructivas con los patrones de arriba y casos en verify-migration-guard.js.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M; solo CI.
- Criterio de aceptación + prueba que lo verificaría: verify-migration-guard.js incluye los 8 casos de arriba como destructivos/sensibles; prueba de main(): con etiqueta puesta antes del último commit a migraciones → exit 1.
- Puntuación (0-100 each): financiero 0, integridad 50, funcional 20, frecuencia 15, UX 5

### Cualquier cuenta (registro abierto, A13) puede hacer que la Edge Function `ritmo-push` haga POST a una URL arbitraria y almacenar JSON sin tope en ritmo_snapshot
- Categoría: Seguridad y privacidad
- Severidad propuesta: P3
- Estado: Confirmado (código); el alcance real depende de A13
- Dónde: supabase/functions/ritmo-push/index.ts:198-235 (modo «prueba»: envía a todo `endpoint` guardado por el usuario, sin validar host); supabase/migrations/20261220033000_ritmo_snapshot_push.sql (push_subscriptions.endpoint text sin check; ritmo_snapshot.snapshot jsonb sin tope de tamaño); index.ts:268-272 (`reloj` lee todas las filas de ritmo_snapshot sin paginar); SECURITY.md:27 (registro abierto)
- Evidencia: la tabla acepta `endpoint='http://cualquier-host/ruta'` (solo `not null unique`); web-push.sendNotification hace POST a esa URL con cabecera Authorization VAPID firmada con la clave privada del proyecto. `prueba` no tiene límite de frecuencia (no pasa por notificaciones_enviadas). ritmo_snapshot: authenticated tiene insert/update y no hay check de octet_length.
- Actual vs esperado: esperado — endpoint limitado a https y a los servicios push conocidos (fcm.googleapis.com, *.push.services.mozilla.com, web.push.apple.com, *.notify.windows.com); snapshot con check de tamaño (p. ej. ≤ 64 KB); `prueba` con anti-spam mínimo.
- Causa raíz: confianza en que solo existe la cuenta del dueño, mientras el registro sigue abierto.
- Impacto: un desconocido con la clave publishable (pública en el build) puede usar la función como relay de POST (SSRF ciego hacia Internet), gastar la cuota de invocaciones/egreso del proyecto y engordar la tabla que el cron recorre cada hora. No expone datos del dueño. Condiciones: registro abierto.
- Arreglo recomendado: cerrar A13; además `alter table push_subscriptions add constraint push_endpoint_https check (endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]*push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]*notify\.windows\.com)/')` (verificar antes que las filas actuales cumplen) y `check (octet_length(snapshot::text) <= 65536)` en ritmo_snapshot; misma lista en la función antes de enviar.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; migración con etiqueta migracion-aprobada.
- Criterio de aceptación + prueba que lo verificaría: verify_ritmo.sql: insertar endpoint http://example.com como authenticated → 23514; snapshot de 1 MB → 23514.
- Puntuación (0-100 each): financiero 0, integridad 10, funcional 5, frecuencia 10, UX 0

### `ritmo-push` decide el rol leyendo el JWT sin verificarlo, y no reconoce las claves nuevas `sb_secret_…`: o el reloj queda en 403, o todo depende de un ajuste de despliegue que no está en el repo
- Categoría: Backend y Supabase
- Severidad propuesta: P3
- Estado: Sospecha (depende de cómo esté desplegada la función y qué clave guarde el cron)
- Dónde: supabase/functions/ritmo-push/index.ts:80-91 (llamante: `JSON.parse(atob(token.split(".")[1]))`, sin firma), :186 (`esServicio = role === "service_role"`), :266-267 (reloj exige esServicio); docs/notificaciones-ritmo.md:104-105 y :137 («pegar la service role key de Settings → API»); no hay supabase/config.toml con `verify_jwt` en el repo
- Evidencia: reproduciendo la función en node: `llamante("Bearer sb_secret_AbCd…")` → `{sub:null, role:null}`; `llamante("Bearer x.<base64 {"role":"service_role"}>.sig")` → `{role:"service_role"}`. El proyecto ya usa el formato nuevo de claves (pages.yml: `VITE_SUPABASE_ANON_KEY: sb_publishable_…`), así que la «service role key» que muestra Settings → API puede ser `sb_secret_…`, que no es un JWT.
- Actual vs esperado: si el cron guarda una `sb_secret_…`, cada llamada horaria devuelve 403 «no-autorizado» y nunca llegan el resumen de la mañana, la deuda a 3 días ni el cierre (fallo silencioso: pg_net no avisa). Si alguien despliega sin «Verify JWT» (por ejemplo para aceptar claves nuevas, que es lo que Supabase recomienda con ellas), un token sin firmar con `role: service_role` pasa el chequeo y puede disparar `reloj` o `cruces/prueba` para cualquier `user_id`. Esperado: la función verifica la identidad ella misma (`supabase.auth.getUser(token)` para usuarios; comparar con un secreto propio `RITMO_CRON_SECRET` en una cabecera para el cron) y no depende de `verify_jwt`.
- Causa raíz: autorización delegada a un ajuste de plataforma no versionado y a un formato de clave que está cambiando.
- Impacto: avisos programados que no llegan (función), o, en el peor despliegue, avisos enviados a cuentas ajenas (no lee datos ajenos hacia quien llama). Condiciones: claves nuevas o verify_jwt apagado.
- Arreglo recomendado: añadir supabase/functions/ritmo-push con `config.toml` (`[functions.ritmo-push] verify_jwt = true`) o, mejor, validar dentro: usuarios con `createClient(url, anon, {global:{headers:{Authorization}}}).auth.getUser()`; cron con cabecera `x-ritmo-cron: <secreto>` comparada en tiempo constante contra `Deno.env.get("RITMO_CRON_SECRET")`; documentar en notificaciones-ritmo.md qué clave guardar.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S–M; volver a desplegar la función y actualizar el cron.
- Criterio de aceptación + prueba que lo verificaría: verify-ritmo-push-funcion.js: token sin firmar con role service_role → 403; cabecera de cron correcta → 200; `sb_secret_` sin cabecera → 403 explícito.
- Puntuación (0-100 each): financiero 0, integridad 5, funcional 30, frecuencia 20, UX 15

### La CSP deja conectar a cualquier proyecto `*.supabase.co`, no solo al del panel
- Categoría: Seguridad y privacidad
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: vercel.json:15 y vite.config.js:17-41 (CONTENT_SECURITY_POLICY: `connect-src 'self' https://*.supabase.co wss://*.supabase.co`); SECURITY.md:13 («solo código propio y Supabase») y server/verify-security-headers.js:27 («no deja … mandar datos a otros sitios»)
- Evidencia: el comodín incluye cualquier proyecto Supabase, incluido uno de un tercero; el build de Pages solo habla con `https://mdskrjjchejkifjvcdgr.supabase.co` (pages.yml).
- Actual vs esperado: si algún día entra un script malicioso (dependencia comprometida, XSS), la CSP no frena el envío del hogar a `https://<proyecto-del-atacante>.supabase.co`. Esperado: fijar el host del proyecto en el build (`connect-src 'self' https://${host} wss://${host}`, derivado de VITE_SUPABASE_URL) y mantener el comodín solo para el build sin credenciales/preview.
- Causa raíz: CSP genérica para builds con y sin proyecto.
- Impacto: defensa en profundidad para datos financieros completos. Condiciones: solo si ya hay ejecución de script ajeno.
- Arreglo recomendado: en vite.config.js construir la CSP con `new URL(process.env.VITE_SUPABASE_URL).host` cuando exista; en vercel.json, el host de preview si aplica; ajustar verify-security-headers.js para comprobar que el build de Pages no lleva `*.supabase.co`.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; Edge Functions (`/functions/v1`) usan el mismo host, así que no se rompen.
- Criterio de aceptación + prueba que lo verificaría: `npm run build:pages` con la URL real → la meta CSP contiene el host exacto y no `*.supabase.co`.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 0, frecuencia 5, UX 0

### El token del widget revela nombres y saldos de deudas y metas, aunque la migración y la doc dicen «solo totales»; y el token vive en texto plano en el script, no en el llavero
- Categoría: Seguridad y privacidad
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/ritmoSnapshot.js:124 (`meta: {nombre, actual, objetivo, falta…}`), :136 (`deuda: {nombre, fecha, minimo, balance}`); supabase/migrations/20261220033000_ritmo_snapshot_push.sql comentario de ritmo_snapshot_con_token («El snapshot solo lleva totales de ritmo: ni conceptos, ni cuentas, ni movimientos») y comentario de ritmo_tokens («vive en el llavero de Scriptable»); scriptable/PanelRitmoWidget.js:18-20 (`const TOKEN_WIDGET = "…"` pegado en el código, que Scriptable sincroniza por iCloud Drive)
- Evidencia: las líneas citadas; reglas.js:127-130 usa `deuda.nombre` y `deuda.minimo` del mismo snapshot.
- Actual vs esperado: quien tenga el token (o el archivo .js del widget) lee el nombre y saldo de la próxima deuda y de la meta, además de los totales de presupuesto. Esperado: o la doc dice exactamente qué expone el token, o el snapshot que devuelve ritmo_snapshot_con_token omite `deuda`/`meta` (la Edge Function los lee con service role directamente de la tabla), y el widget guarda el token con `Keychain.set` en el primer uso.
- Causa raíz: el snapshot creció (meta, deuda) después de escribir la garantía de privacidad.
- Impacto: privacidad moderada; el token es de 256 bits y revocable. Condiciones: token filtrado o script compartido.
- Arreglo recomendado: `create or replace function ritmo_snapshot_con_token … select s.snapshot - 'deuda' - 'meta'` si el widget no las usa (comprobar scriptable/PanelMetaWidget.js, que sí usa meta: entonces solo quitar `deuda.balance`), y actualizar el comentario y scriptable/README.md; widget con Keychain.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: verify_ritmo.sql: ritmo_snapshot_con_token no devuelve claves fuera de la lista documentada.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 0, frecuencia 10, UX 0

### Un hogar grande choca con el tope de 4 MB de la nube antes que con el del navegador, sin aviso previo y con un error en inglés
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P3
- Estado: Confirmado (medido); el tamaño real del hogar no lo pude ver
- Dónde: supabase/migrations/20261228013000_panel_recurring.sql (validate_model: `octet_length(p_model::text) > 4000000` → 'Invalid panel model root'); src/sync/cloud.js:534-549 (syncErrorMessage devuelve el texto crudo)
- Evidencia: modelo sintético con 12 000 movimientos: `JSON.stringify` = 2 317 911 bytes; en la base local `octet_length(m::jsonb::text)` = 2 581 926 (+11 %, porque jsonb::text pone espacios tras `:` y `,`). Con ~18 500 movimientos de ese tamaño (≈3,6 MB en el navegador, todavía bajo el límite de localStorage) la nube rechaza cada subida con «Invalid panel model root» y el mismo mensaje del panel. Las revisiones guardan el modelo entero cada vez (hasta 20 + 30 diarias por usuario), así que el uso de la base crece también.
- Actual vs esperado: esperado — el cliente mide el tamaño antes de subir y avisa en español («Tu hogar pesa X MB; la nube acepta hasta 4 MB…»), y la regla de la nube mide el tamaño de verdad (`pg_column_size` o `octet_length(p_model::text)` con un margen documentado) igual que el cliente.
- Causa raíz: límite medido sobre una serialización distinta a la del cliente; sin mapeo del error.
- Impacto: la sincronización se detiene sin explicación (los cambios quedan locales). Condiciones: hogares con muchos años de movimientos o importes bancarios grandes.
- Arreglo recomendado: en cloud.js, antes de commitPanelModel, si `new Blob([JSON.stringify(model)]).size * 1.15 > 4e6` mostrar el aviso; mapear 'Invalid panel model root' en syncErrorMessage.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: verify-sync-offline.js con un modelo de 4,2 MB: mensaje en español y estado «error» sin reintento en bucle.
- Puntuación (0-100 each): financiero 0, integridad 15, funcional 25, frecuencia 5, UX 25

### supabase/README.md no registra las 4 últimas migraciones
- Categoría: Arquitectura y deuda técnica
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: supabase/README.md:5-19 (tabla «Estado (19 dic 2026)» termina en 20261224190000); faltan 20261228013000_panel_recurring, 20261229085000_panel_protect_partial_evidence, 20261229090000_ritmo_claim_aparato, 20261229173607_panel_protect_subscription_book
- Evidencia: `ls supabase/migrations` lista 17; la tabla, 13. El propio syncErrorMessage manda a «verifica las migraciones registradas en supabase/README.md» cuando falta una tabla.
- Actual vs esperado: la tabla de referencia para saber qué está aplicado en el proyecto real está desfasada justo en las migraciones que añaden guardas que rechazan guardados.
- Causa raíz: actualización manual.
- Impacto: diagnóstico más lento ante un rechazo de la nube. Condiciones: siempre.
- Arreglo recomendado: añadir las 4 filas con su estado real (confirmado con list_migrations por quien tenga acceso), o que server/verify-suites-registradas.js compare la tabla con el directorio.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: una prueba que falle si un archivo de supabase/migrations no aparece en la tabla.
- Puntuación (0-100 each): financiero 0, integridad 5, funcional 5, frecuencia 5, UX 0

## Cobertura
- Leído: las 17 migraciones (definiciones vivas volcadas con pg_get_functiondef tras aplicarlas), schema.sql, test_bootstrap.sql, BACKEND.md/README.md de supabase (partes), SECURITY.md, supabase/functions/ritmo-push/index.ts (entero) y reglas.js (cuerpos de avisos), server/migration-guard.js (entero), server/localApiGuard.js, server/index.js (middleware, listen, backups/import/export, rutas), server/dbBackups.js (lookup de id), server/fieldParsers.js (montos/fechas), src/registroErrores.js, src/pushClient.js (alta/baja/token), src/sync/cloud.js (signOut, syncErrorMessage, restoreCloudVersion), src/sync/backend.js (restore), src/clientStore.js (import con libro), src/ritmoSnapshot.js (campos), scriptable/PanelRitmoWidget.js, los 6 workflows + .github/scripts/pages-release-gate.sh, vercel.json, index.html + vite.config.js (CSP).
- Ejecutado: PostgreSQL 16 local desechable; bootstrap + 17 migraciones en el orden de backend-check.yml; los 12 verify_*.sql y los 2 .sh de concurrencia pasan. Pruebas propias: inventario de RLS/grants/SECURITY DEFINER/search_path; restaurar versión anterior al libro de suscripciones (falla); lote de panel_errors con origen «trazabilidad» (falla); upsert de endpoint push entre cuentas (falla por RLS); valid_event_time con fechas límite (coincide con el cliente salvo años 0001–0099, irrelevante); tamaño jsonb vs JSON; redacción (limpiar) con 13 cadenas y con un Error real de V8; sentenciasDestructivas con 12 sentencias; parseo de rol del JWT en ritmo-push.
- Revisado y sin problema: todas las tablas con RLS; vistas security_invoker; funciones SECURITY DEFINER con search_path='' (salvo ritmo_snapshot_con_token con 'public', que es seguro porque pg_catalog va primero y todo está calificado); panel_commit/restore exigen auth.uid()=owner; check_new_txns coincide con fieldParsers (negativos, >1e8, >2 decimales, fechas imposibles); retención de revisiones y de change_log serializada por el lock de fila de panel_state; dos panel_commit concurrentes → exactamente uno aplicado; anon sin permisos de tabla (solo la RPC del widget); pages.yml solo publica push a main con SHA = tip (sin riesgo de workflow_run desde forks); todos los workflows con `contents: read`, sin pull_request_target; localApiGuard bloquea Host/Origin/Sec-Fetch-Site ajenos; restore de copias diarias por id va por lista (sin path traversal); no hay secretos comprometidos (grep de JWT, sk_live, claves privadas, sb_secret).
- Menor, no escrito como hallazgo: `panel_errors_id_seq` conserva rwU para anon/authenticated (PostgREST no expone secuencias); `panel_state.device` sin tope en escrituras directas (el log lo corta a 100).
- No verificado: proyecto Supabase real (prohibido): ajuste real de verify_jwt, formato de la clave del cron, estado de A13, migraciones realmente aplicadas; Postgres 17 de CI (usé 16); comportamiento de PostgREST/supabase-js upsert más allá del SQL equivalente; navegador (push real, Safari stack sin mensaje); auto-despliegue de Edge Functions por la integración de GitHub.

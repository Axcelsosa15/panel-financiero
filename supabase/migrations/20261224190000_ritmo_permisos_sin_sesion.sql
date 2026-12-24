-- Cierra los permisos de tabla que las tablas de ritmo recibieron por los
-- privilegios por defecto de Supabase (anon y authenticated reciben ALL,
-- TRUNCATE incluido, en toda tabla nueva de public). RLS ya bloqueaba
-- leer y escribir filas por la API, pero TRUNCATE no pasa por RLS: mejor
-- que el rol sin sesión no tenga ningún permiso de tabla, como ya hacen
-- panel_state, panel_revisions y panel_errors.
--
-- No cambia la función del widget: ritmo_snapshot_con_token sigue
-- abierta a anon a propósito (Scriptable no tiene sesión) y lee las
-- tablas como su dueña (security definer), así que el widget sigue igual.
--
-- No toca datos. Ojo (supabase/README.md): unir a main el PR que agrega
-- este archivo lo aplica en el proyecto real.

-- Snapshot, suscripciones y tokens: solo el dueño con sesión, y solo lo
-- que el panel usa (los mismos permisos que dio 20261220033000).
revoke all on table public.ritmo_snapshot from public, anon, authenticated;
grant select, insert, update on table public.ritmo_snapshot to authenticated;

revoke all on table public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

revoke all on table public.ritmo_tokens from public, anon, authenticated;
grant select, insert, update, delete on table public.ritmo_tokens to authenticated;

-- Registro anti-spam: solo lo escribe la Edge Function con service role.
-- Ningún cliente, con o sin sesión, necesita permiso de tabla.
revoke all on table public.notificaciones_enviadas from public, anon, authenticated;

-- Deja escrito en la base por qué esta función sí se puede llamar sin
-- sesión (el aviso de Supabase "Public Can Execute SECURITY DEFINER
-- Function" es esperado para ella).
comment on function public.ritmo_snapshot_con_token(text) is
  'Widget de Scriptable sin sesión: devuelve el snapshot de ritmo solo a quien presente un token cuyo hash SHA-256 está en ritmo_tokens (token aleatorio de 256 bits). Abierta a anon a propósito.';

-- Ritmo fuera de la app: snapshot para widget/notificaciones, suscripciones
-- Web Push, registro anti-spam y token personal para el widget de
-- Scriptable. Todo aditivo: no toca panel_state ni los datos del hogar.
-- Mismo patrón RLS "solo lo mío" que panel_state.
--
-- Ojo (supabase/README.md): unir a main el PR que agrega este archivo lo
-- aplica en el proyecto real por la integración de GitHub de Supabase.

-- 1) Snapshot de ritmo: una fila por persona. La escribe el panel web tras
--    cada sincronización confirmada del hogar (src/sync/ritmoSnapshotSync.js).
--    `anterior` guarda el snapshot previo para detectar cruces de umbral
--    (80 % / 100 %) en la Edge Function sin otra tabla de historial.
create table if not exists public.ritmo_snapshot (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  snapshot jsonb not null,
  anterior jsonb,
  updated_at timestamptz not null default now()
);

alter table public.ritmo_snapshot enable row level security;
grant select, insert, update on table public.ritmo_snapshot to authenticated;

drop policy if exists "leer lo mío" on public.ritmo_snapshot;
create policy "leer lo mío" on public.ritmo_snapshot
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "crear lo mío" on public.ritmo_snapshot;
create policy "crear lo mío" on public.ritmo_snapshot
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "cambiar lo mío" on public.ritmo_snapshot;
create policy "cambiar lo mío" on public.ritmo_snapshot
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2) Suscripciones Web Push: una fila por aparato. `reglas` guarda los
--    interruptores por regla ({ "manana": true, "umbral-80": true, ... });
--    la Edge Function respeta lo que haya, con los defectos de
--    docs/notificaciones-ritmo.md.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  zona_horaria text,
  aparato text,
  reglas jsonb not null default '{}'::jsonb,
  -- Clave pública VAPID con la que se creó la suscripción (es pública por
  -- diseño): así otro aparato la lee de aquí sin variables de build.
  vapid_public_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

drop policy if exists "leer lo mío" on public.push_subscriptions;
create policy "leer lo mío" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "crear lo mío" on public.push_subscriptions;
create policy "crear lo mío" on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "cambiar lo mío" on public.push_subscriptions;
create policy "cambiar lo mío" on public.push_subscriptions
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "borrar lo mío" on public.push_subscriptions;
create policy "borrar lo mío" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 3) Registro anti-spam: qué regla ya se mandó qué día a quién.
--    Solo escribe la Edge Function con service role (sin políticas para
--    authenticated: RLS deniega por defecto).
create table if not exists public.notificaciones_enviadas (
  user_id uuid not null references auth.users (id) on delete cascade,
  regla text not null,
  fecha date not null,
  enviada_en timestamptz not null default now(),
  primary key (user_id, regla, fecha)
);

alter table public.notificaciones_enviadas enable row level security;

-- 4) Token personal del widget de Scriptable: se guarda SOLO el hash
--    SHA-256 (hex). El token en claro se enseña una vez en el panel y vive
--    en el llavero de Scriptable en el iPhone. Revocar = borrar la fila.
create table if not exists public.ritmo_tokens (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

alter table public.ritmo_tokens enable row level security;
grant select, insert, update, delete on table public.ritmo_tokens to authenticated;

drop policy if exists "leer lo mío" on public.ritmo_tokens;
create policy "leer lo mío" on public.ritmo_tokens
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "crear lo mío" on public.ritmo_tokens;
create policy "crear lo mío" on public.ritmo_tokens
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "cambiar lo mío" on public.ritmo_tokens;
create policy "cambiar lo mío" on public.ritmo_tokens
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "borrar lo mío" on public.ritmo_tokens;
create policy "borrar lo mío" on public.ritmo_tokens
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Lectura del snapshot con token personal (Scriptable no tiene sesión):
-- security definer, pero solo devuelve el snapshot de quien presente un
-- token cuyo hash coincida. Sin token válido devuelve null, sin decir si
-- el token existe o no. El snapshot solo lleva totales de ritmo: ni
-- conceptos, ni cuentas, ni movimientos.
create or replace function public.ritmo_snapshot_con_token(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select s.snapshot
  from public.ritmo_tokens t
  join public.ritmo_snapshot s on s.user_id = t.user_id
  where t.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  limit 1
$$;

revoke all on function public.ritmo_snapshot_con_token(text) from public;
grant execute on function public.ritmo_snapshot_con_token(text) to anon, authenticated;

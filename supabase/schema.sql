-- Sincronización del panel financiero.
-- Bootstrap legado: para proyectos nuevos usar supabase/migrations/ en orden.
-- No volver a ejecutar SQL de migraciones ya registradas; consultar supabase/README.md.
-- Una fila por persona con todo el hogar; RLS deja que cada quien vea y cambie solo la suya.

create table if not exists public.panel_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  model jsonb not null,
  rev bigint not null default 1,
  device text,
  updated_at timestamptz not null default now()
);

alter table public.panel_state enable row level security;

drop policy if exists "leer lo mío" on public.panel_state;
create policy "leer lo mío" on public.panel_state
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "crear lo mío" on public.panel_state;
create policy "crear lo mío" on public.panel_state
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "cambiar lo mío" on public.panel_state;
create policy "cambiar lo mío" on public.panel_state
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Sin política de borrar: desde el panel no se puede borrar la fila.

-- Registro de fallos de la app (TD7). Aditiva: tabla nueva, no toca datos.
-- Cada aparato sube los suyos; cada persona solo inserta y lee los propios y
-- nadie los edita. Guarda el texto técnico del fallo, nunca el hogar.
create table public.panel_errors (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ocurrio_at timestamptz not null,
  recibido_at timestamptz not null default now(),
  origen text not null check (origen in ('pantalla', 'codigo', 'promesa', 'sync')),
  mensaje text not null check (char_length(mensaje) between 1 and 300),
  pila text check (char_length(pila) <= 1500),
  ruta text check (char_length(ruta) <= 120),
  version text check (char_length(version) <= 60),
  aparato text check (char_length(aparato) <= 40),
  veces integer not null default 1 check (veces between 1 and 100000)
);
create index panel_errors_owner_recent on public.panel_errors (owner_id, id desc);

alter table public.panel_errors enable row level security;
revoke all on public.panel_errors from public, anon, authenticated;
grant select on public.panel_errors to authenticated;
grant insert (ocurrio_at, origen, mensaje, pila, ruta, version, aparato, veces) on public.panel_errors to authenticated;
create policy own_error_reads on public.panel_errors for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_error_writes on public.panel_errors for insert to authenticated
  with check (owner_id = (select auth.uid()));

-- Un fallo en bucle no llena la base: quedan los 200 más recientes por persona,
-- y nada de más de 90 días.
create function panel_private.keep_recent_errors() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.panel_errors e
  where e.owner_id = new.owner_id
    and (
      e.recibido_at < now() - interval '90 days'
      or e.id <= (
        select x.id from public.panel_errors x
        where x.owner_id = new.owner_id
        order by x.id desc offset 200 limit 1
      )
    );
  return new;
end;
$$;
revoke all on function panel_private.keep_recent_errors() from public, anon, authenticated;
create trigger keep_recent_errors after insert on public.panel_errors
  for each row execute function panel_private.keep_recent_errors();

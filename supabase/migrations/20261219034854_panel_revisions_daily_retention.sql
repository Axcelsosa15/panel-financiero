-- Registro duplicado de 20261219030000 (misma función, mismo texto).
-- Al unir el PR #168, la integración de GitHub de Supabase aplicó
-- 20261219030000 sola. Después se aplicó otra vez a mano con la herramienta de
-- migraciones, que la registró como 20261219034854. Este archivo existe para
-- que el repo y el registro remoto coincidan. Es idempotente: create or replace
-- de la misma función; aplicarlo de nuevo no cambia nada.
-- Respaldo con memoria de días, no solo de minutos.
-- Antes: solo las 10 versiones más recientes. Con el guardado automático, 10
-- versiones podían ser 2 minutos de uso, así que una versión buena se perdía
-- antes de que alguien notara el problema.
-- Ahora: las 20 más recientes, y además la última versión de cada día (UTC)
-- de los últimos 30 días. Como mucho ~50 copias por cuenta.
-- Solo cambia la regla de limpieza; no borra ni reescribe nada al aplicarse.
create or replace function panel_private.keep_recent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.panel_revisions r
  where r.owner_id = new.owner_id
    and r.revision < (
      select revision from public.panel_revisions
      where owner_id = new.owner_id
      order by revision desc offset 19 limit 1
    )
    and not (
      r.saved_at >= now() - interval '30 days'
      and r.revision = (
        select max(d.revision) from public.panel_revisions d
        where d.owner_id = r.owner_id
          and (d.saved_at at time zone 'UTC')::date = (r.saved_at at time zone 'UTC')::date
      )
    );
  return new;
end;
$$;
revoke all on function panel_private.keep_recent() from public, anon, authenticated;

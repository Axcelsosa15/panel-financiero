-- La nube deja de aceptar montos y fechas inválidos en movimientos (TD4, M9).
-- Hasta ahora panel_data_issues los marcaba, pero se guardaban igual.
--
-- Se rechaza el guardado entero, así que solo cuenta lo NUEVO: una fila que
-- esta cuenta ya tenía en la nube (ahora o en una versión guardada) pasa. Si
-- no, una sola fila vieja bloquearía toda la sincronización y también volver a
-- una versión anterior.
--
-- Mismas reglas que server/fieldParsers.js. Vacío sigue valiendo en los dos
-- campos. Secciones y semanas raras siguen siendo solo un aviso.
-- No borra ni cambia datos. Para volver atrás: recrear validate_model_on_write
-- como en 20261217190000 y quitar check_new_txns.

create function panel_private.check_new_txns(p_owner uuid, p_old jsonb, p_new jsonb)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  bad record;
begin
  for bad in
    with rows as (
      select t.value->'id' as id, t.value->'amount' as amount, t.value->'date' as day
      from jsonb_array_elements(case when jsonb_typeof(p_new->'txns')='array' then p_new->'txns' else '[]'::jsonb end) t
    ),
    -- Miles de movimientos comparten unos cientos de fechas: se mira cada una una vez.
    bad_days as (
      select d.day from (select distinct day from rows) d
      where jsonb_typeof(d.day) <> 'null' and coalesce(d.day #>> '{}', '') !~ '^\s*$'
        and not (jsonb_typeof(d.day)='string' and char_length(d.day #>> '{}')=10
          and panel_read.valid_event_time(d.day #>> '{}'))
    )
    select r.id, 'amount'::text as field, 'Monto'::text as label, r.amount as value from rows r
    where case jsonb_typeof(r.amount)
      when 'null' then false
      when 'number' then (r.amount #>> '{}')::numeric not between 0 and 100000000
        -- Igual que la app: el ruido de los decimales binarios no cuenta.
        or abs((r.amount #>> '{}')::numeric - round((r.amount #>> '{}')::numeric, 2)) > 0.00000001
      else r.amount is not null end
    union all
    select r.id, 'date', 'Fecha', r.day from rows r where r.day in (select day from bad_days)
  loop
    if p_old->'txns' @> jsonb_build_array(jsonb_build_object('id', bad.id, bad.field, bad.value))
      or exists (select 1 from public.panel_revisions v where v.owner_id = p_owner
        and v.model->'txns' @> jsonb_build_array(jsonb_build_object('id', bad.id, bad.field, bad.value)))
    then continue; end if;
    -- Sin nombre ni monto: este texto queda en los registros del servidor.
    raise exception 'panel_txn_invalid:%:%', bad.field, bad.id
      using errcode = '23514', detail = bad.label || ' no válido en un movimiento nuevo o cambiado.';
  end loop;
end;
$$;
revoke all on function panel_private.check_new_txns(uuid, jsonb, jsonb) from public, anon, authenticated;

create or replace function panel_private.validate_model_on_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform panel_private.validate_model(new.model);
  perform panel_private.check_new_txns(new.user_id, case when tg_op = 'UPDATE' then old.model end, new.model);
  return new;
end;
$$;

-- Reserva atómica por aparato (endpoint hash) y día local. Reusa el registro
-- anti-spam ya cerrado al cliente; no toca el hogar, ni guarda endpoints allí.
-- Registros antiguos por usuario se respetan durante el día de transición.
create or replace function public.ritmo_reservar_aviso_aparato(
  p_user_id uuid, p_subscription_id uuid, p_regla text, p_fecha date
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_endpoint text;
  v_prefix text;
  v_key text;
begin
  if p_regla is null or p_regla not in ('manana','manana-baja','umbral-80','umbral-100',
    'mes-exceso','gasto-grande','meta-cerca','deuda-vence','racha-7') or p_fecha is null then
    return null;
  end if;
  select s.endpoint into v_endpoint from public.push_subscriptions s
    where s.user_id = p_user_id and s.id = p_subscription_id;
  if v_endpoint is null then return null; end if;
  v_prefix := 'aparato:' || pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_endpoint,'UTF8')), 'hex') || ':';
  v_key := v_prefix || p_regla;
  -- Serializa cron y cruces simultáneos incluso al volver a registrar un endpoint.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text || v_prefix, 0));
  if not exists (select 1 from public.push_subscriptions s
      where s.id = p_subscription_id and s.user_id = p_user_id and s.endpoint = v_endpoint) then return null; end if;
  if exists (select 1 from public.notificaciones_enviadas n
      where n.user_id = p_user_id and n.fecha = p_fecha and n.regla in (p_regla,v_key)) then return null; end if;
  if (select count(*) from public.notificaciones_enviadas n
      where n.user_id = p_user_id and n.fecha = p_fecha
        and (n.regla not like 'aparato:%' or n.regla like v_prefix || '%')) >= 3 then return null; end if;
  insert into public.notificaciones_enviadas (user_id,regla,fecha)
    values (p_user_id,v_key,p_fecha) on conflict do nothing;
  if not found then return null; end if;
  return v_key;
end
$$;
revoke all on function public.ritmo_reservar_aviso_aparato(uuid,uuid,text,date) from public,anon,authenticated;
grant execute on function public.ritmo_reservar_aviso_aparato(uuid,uuid,text,date) to service_role;
-- Invoker runs only as service role; grant the exact table privileges it uses.
grant select on table public.push_subscriptions to service_role;
grant select, insert, delete on table public.notificaciones_enviadas to service_role;

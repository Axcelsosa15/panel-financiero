-- Verifica las tablas de ritmo (migración 20261220033000) en la base
-- descartable de CI: RLS "solo lo mío", anti-spam cerrado al cliente y
-- lectura con token personal. Todo dentro de una transacción que se
-- revierte; no deja datos.
begin;

-- Usuario 1 publica su snapshot y su token (hash de 'token-de-prueba').
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';

insert into public.ritmo_snapshot (user_id, snapshot)
values ('10000000-0000-0000-0000-000000000001', '{"version":1,"hoy":{"queda":50.57}}'::jsonb);

insert into public.ritmo_tokens (user_id, token_hash)
values (
  '10000000-0000-0000-0000-000000000001',
  encode(sha256(convert_to('token-de-prueba', 'UTF8')), 'hex')
);

insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
values ('10000000-0000-0000-0000-000000000001', 'https://push.example/1', 'p', 'a');

do $$
begin
  if (select count(*) from public.ritmo_snapshot) <> 1 then
    raise exception 'el dueño debe ver su snapshot';
  end if;
end $$;

-- Usuario 2 no ve nada del usuario 1 ni puede escribir a su nombre.
set local request.jwt.claim.sub = '20000000-0000-0000-0000-000000000002';

do $$
begin
  if (select count(*) from public.ritmo_snapshot) <> 0 then
    raise exception 'RLS: otro usuario no debe ver el snapshot';
  end if;
  if (select count(*) from public.push_subscriptions) <> 0 then
    raise exception 'RLS: otro usuario no debe ver suscripciones';
  end if;
  if (select count(*) from public.ritmo_tokens) <> 0 then
    raise exception 'RLS: otro usuario no debe ver tokens';
  end if;
end $$;

do $$
begin
  begin
    insert into public.ritmo_snapshot (user_id, snapshot)
    values ('10000000-0000-0000-0000-000000000001', '{}'::jsonb);
    raise exception 'RLS: no debe poder escribir a nombre de otro';
  exception when insufficient_privilege then
    null; -- esperado
  end;
  begin
    insert into public.notificaciones_enviadas (user_id, regla, fecha)
    values ('20000000-0000-0000-0000-000000000002', 'umbral-80', current_date);
    raise exception 'anti-spam: el cliente no debe poder escribir el registro';
  exception when insufficient_privilege then
    null; -- esperado: solo service role
  end;
end $$;

-- Scriptable sin sesión: con el token bueno lee, con uno malo no.
set local role anon;
reset request.jwt.claim.sub;

do $$
declare
  v jsonb;
begin
  v := public.ritmo_snapshot_con_token('token-de-prueba');
  if v is null or (v -> 'hoy' ->> 'queda')::numeric <> 50.57 then
    raise exception 'token válido debe devolver el snapshot';
  end if;
  if public.ritmo_snapshot_con_token('token-malo') is not null then
    raise exception 'token inválido debe devolver null';
  end if;
  if public.ritmo_snapshot_con_token('') is not null then
    raise exception 'token vacío debe devolver null';
  end if;
end $$;

-- Sin sesión no hay ningún permiso de tabla (ni TRUNCATE, que RLS no
-- frena), y el registro anti-spam no da permisos a ningún cliente. La
-- función del widget es lo único abierto a anon.
reset role;

do $$
declare
  r record;
begin
  for r in
    select t.tabla, p.priv
    from unnest(array['ritmo_snapshot','push_subscriptions','ritmo_tokens','notificaciones_enviadas']) as t(tabla)
    cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as p(priv)
  loop
    if has_table_privilege('anon', 'public.' || r.tabla, r.priv) then
      raise exception 'anon no debe tener % en %', r.priv, r.tabla;
    end if;
    if r.tabla = 'notificaciones_enviadas' and has_table_privilege('authenticated', 'public.' || r.tabla, r.priv) then
      raise exception 'authenticated no debe tener % en notificaciones_enviadas', r.priv;
    end if;
  end loop;
  if has_table_privilege('authenticated', 'public.ritmo_tokens', 'TRUNCATE')
     or has_table_privilege('authenticated', 'public.ritmo_snapshot', 'TRUNCATE')
     or has_table_privilege('authenticated', 'public.push_subscriptions', 'TRUNCATE') then
    raise exception 'authenticated no debe poder vaciar tablas de ritmo';
  end if;
  if not has_function_privilege('anon', 'public.ritmo_snapshot_con_token(text)', 'EXECUTE') then
    raise exception 'el widget sin sesión debe poder llamar ritmo_snapshot_con_token';
  end if;
end $$;

-- Y anon tampoco lee filas directo aunque pruebe la API de tablas.
set local role anon;

do $$
begin
  begin
    perform 1 from public.ritmo_tokens;
    raise exception 'anon no debe poder leer ritmo_tokens';
  exception when insufficient_privilege then
    null; -- esperado
  end;
  begin
    perform 1 from public.ritmo_snapshot;
    raise exception 'anon no debe poder leer ritmo_snapshot';
  exception when insufficient_privilege then
    null; -- esperado
  end;
end $$;

rollback;

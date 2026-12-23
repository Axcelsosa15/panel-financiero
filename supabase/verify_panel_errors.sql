-- Registro de fallos: permisos, aislamiento entre personas y límite por persona.
-- Solo en una base descartable (CI). Todo dentro de una transacción que se revierte.
begin;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
set local role authenticated;
insert into public.panel_errors (ocurrio_at, origen, mensaje) values (now(), 'codigo', 'mío');
do $$
begin
  if (select count(*) from public.panel_errors) <> 1 then raise exception 'no se lee el fallo propio'; end if;
  begin
    insert into public.panel_errors (owner_id, ocurrio_at, origen, mensaje)
      values ('20000000-0000-0000-0000-000000000002', now(), 'codigo', 'a nombre de otro');
    raise exception 'se pudo escribir a nombre de otra persona';
  exception when insufficient_privilege then null; end;
  begin
    update public.panel_errors set mensaje = 'x';
    raise exception 'se pudo editar';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.panel_errors where true;
    raise exception 'se pudo borrar';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.panel_errors (ocurrio_at, origen, mensaje) values (now(), 'codigo', repeat('a', 301));
    raise exception 'entró un mensaje demasiado largo';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000002', true);
do $$ begin
  if exists (select 1 from public.panel_errors) then raise exception 'otra persona lee fallos ajenos'; end if;
end $$;
insert into public.panel_errors (ocurrio_at, origen, mensaje) select now(), 'sync', 'bucle ' || n from generate_series(1, 230) n;
do $$ begin
  if (select count(*) from public.panel_errors) <> 200 then raise exception 'el límite de 200 no se cumple: %', (select count(*) from public.panel_errors); end if;
  if not exists (select 1 from public.panel_errors where mensaje = 'bucle 230') then raise exception 'se borró el más nuevo'; end if;
end $$;
set local role anon;
do $$ begin
  begin
    perform 1 from public.panel_errors;
    raise exception 'sin sesión se puede leer';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.panel_errors where owner_id = '10000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'el límite de una persona borró lo de otra';
  end if;
end $$;
rollback;
select 'PASS: registro de fallos' as result;

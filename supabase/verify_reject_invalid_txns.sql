-- La nube rechaza montos y fechas inválidos NUEVOS en movimientos, sin bloquear
-- a quien ya tenía uno guardado. Solo en una base descartable (CI); se revierte.
begin;
create function pg_temp.hogar(txns jsonb) returns jsonb language sql as $$
  select jsonb_build_object('household','{"id":1,"name":"Synthetic"}'::jsonb,'settings','{}'::jsonb,
    'categories','[]'::jsonb,'debts','[]'::jsonb,'budgetLines','[]'::jsonb,'manualPayments','[]'::jsonb,
    'months','[{"id":1}]'::jsonb,'txns',txns)
$$;
create function pg_temp.fila(id int, amount jsonb, day jsonb) returns jsonb language sql as $$
  select jsonb_build_object('id',id,'monthId',1,'week',1,'section','variable','amount',amount,'date',day)
$$;
do $$
declare
  owner uuid := '50000000-0000-0000-0000-0000000000d5';
  bien jsonb := pg_temp.fila(1,'19.99','"2026-12-17"');
  vieja jsonb := pg_temp.fila(2,'"50"','"2026-02-30"');
  caso record;
  rev bigint;
  t0 timestamptz;
begin
  insert into auth.users(id) values (owner) on conflict do nothing;
  -- Una cuenta con una fila mala de antes de esta regla.
  alter table public.panel_state disable trigger validate_panel_model_before_write;
  insert into public.panel_state(user_id, model) values (owner, pg_temp.hogar(jsonb_build_array(bien, vieja)));
  alter table public.panel_state enable trigger validate_panel_model_before_write;
  perform set_config('request.jwt.claim.sub', owner::text, true);
  set local role authenticated;

  -- 1. Lo que la app guarda entra: vacío, cero, máximo y ruido de decimales.
  for caso in select * from (values
    ('null'::jsonb,'null'::jsonb), ('0','""'), ('100000000','"2028-02-29"'), ('0.30000000000000004','"2026-12-17"'), ('12.5','"  "')
  ) v(amount, day) loop
    select s.rev into rev from public.panel_state s where s.user_id = owner;
    if public.panel_commit(owner, rev, pg_temp.hogar(jsonb_build_array(bien, vieja, pg_temp.fila(3, caso.amount, caso.day))), 'test')->>'applied' <> 'true' then
      raise exception 'No dejó guardar % / %', caso.amount, caso.day;
    end if;
  end loop;

  -- 2. Lo inválido nuevo no entra, y el error dice qué campo y qué fila.
  for caso in select * from (values
    ('"50"'::jsonb,'"2026-12-17"'::jsonb,'amount'), ('-5','"2026-12-17"','amount'), ('12.345','"2026-12-17"','amount'),
    ('100000001','"2026-12-17"','amount'), ('true','"2026-12-17"','amount'),
    ('1','"2026-02-30"','date'), ('1','"ayer"','date'), ('1','20261217','date'), ('1','"2026-12-17T10:00:00Z"','date')
  ) v(amount, day, field) loop
    select s.rev into rev from public.panel_state s where s.user_id = owner;
    begin
      perform public.panel_commit(owner, rev, pg_temp.hogar(jsonb_build_array(bien, vieja, pg_temp.fila(4, caso.amount, caso.day))), 'test');
      raise exception 'Dejó guardar % / %', caso.amount, caso.day using errcode = 'P0001';
    exception when check_violation then
      if sqlerrm <> 'panel_txn_invalid:' || caso.field || ':4' then raise exception 'Mensaje inesperado: %', sqlerrm; end if;
    end;
  end loop;

  -- 3. La fila vieja no bloquea nada (ya se guardó cinco veces con ella), pero
  --    cambiarla por otro valor malo sí se rechaza.
  select s.rev into rev from public.panel_state s where s.user_id = owner;
  begin
    perform public.panel_commit(owner, rev, pg_temp.hogar(jsonb_build_array(bien, pg_temp.fila(2,'"60"','"2026-02-30"'))), 'test');
    raise exception 'Dejó cambiar un monto malo por otro' using errcode = 'P0001';
  exception when check_violation then null;
  end;

  -- 4. Al corregirla, volver a la versión que la tenía sigue funcionando.
  perform public.panel_commit(owner, rev, pg_temp.hogar(jsonb_build_array(bien)), 'test');
  if public.panel_restore_revision(owner, rev + 1, rev, 'test')->>'applied' <> 'true' then
    raise exception 'No dejó volver a una versión guardada';
  end if;

  -- 5. Un hogar de 5,000 movimientos se revisa sin que se note.
  t0 := clock_timestamp();
  perform public.panel_commit(owner, rev + 2, pg_temp.hogar((select jsonb_agg(pg_temp.fila(i, to_jsonb(i % 500 + 0.25), to_jsonb((date '2024-01-01' + i % 1000)::text))) from generate_series(1,5000) i)), 'test');
  raise notice '5,000 movimientos: % ms', round(extract(epoch from clock_timestamp() - t0) * 1000);
end $$;
rollback;
select 'PASS: la nube rechaza montos y fechas inválidos nuevos sin bloquear los viejos' as result;

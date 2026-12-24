-- panel_data_issues marca contenido raro que ya estaba guardado.
-- Solo en una base descartable (CI). Todo dentro de una transacción que se revierte.
begin;
do $$
declare
  owner uuid := '30000000-0000-0000-0000-0000000000c3';
  fixture jsonb := '{
    "household":{"id":1,"name":"Synthetic"},"settings":{},
    "categories":[],"debts":[],"budgetLines":[],"manualPayments":[],"plans":[],"journal":[],
    "months":[{"id":1}],"accounts":[{"id":1,"name":"Bank"}],
    "txns":[
      {"id":1,"monthId":1,"week":1,"section":"variable","name":"Bien","amount":19.99,"date":"2026-12-17","accountId":1},
      {"id":2,"monthId":1,"week":1,"section":"variable","name":"Sin monto","date":"2026-12-17","accountId":1},
      {"id":3,"monthId":1,"week":1,"section":"variable","name":"Texto","amount":"50","date":"2026-12-17","accountId":1},
      {"id":4,"monthId":1,"week":1,"section":"variable","name":"Negativo","amount":-5,"date":"2026-12-17","accountId":1},
      {"id":5,"monthId":1,"week":1,"section":"variable","name":"Decimales","amount":12.345,"date":"2026-12-17","accountId":1},
      {"id":6,"monthId":1,"week":1,"section":"variable","name":"Enorme","amount":1000000000,"date":"2026-12-17","accountId":1},
      {"id":7,"monthId":1,"week":1,"section":"variable","name":"Fecha","amount":1,"date":"2026-02-30","accountId":1},
      {"id":8,"monthId":1,"week":1,"section":"variable","name":"Fecha texto","amount":1,"date":"ayer","accountId":1},
      {"id":9,"monthId":1,"week":1,"section":"gastos","name":"Sección","amount":1,"date":"2026-12-17","accountId":1},
      {"id":10,"monthId":1,"week":9,"section":"variable","name":"Semana","amount":1,"date":"2026-12-17","accountId":1},
      {"id":11,"monthId":1,"week":1.5,"section":"variable","name":"Semana media","amount":1,"date":"2026-12-17","accountId":1},
      {"id":12,"monthId":1,"week":2,"section":"variable","name":"Sin fecha","amount":0,"date":"","accountId":1}
    ]
  }';
  got text;
begin
  insert into auth.users(id) values (owner) on conflict do nothing;
  -- Estas filas son de antes de 20261224180000, que ya no deja entrar nuevas.
  alter table public.panel_state disable trigger validate_panel_model_before_write;
  insert into public.panel_state(user_id, model) values (owner, fixture);
  alter table public.panel_state enable trigger validate_panel_model_before_write;
  perform set_config('request.jwt.claim.sub', owner::text, true);
  set local role authenticated;

  select string_agg(record_id, ',' order by record_id::int) into got
    from public.panel_data_issues where code = 'invalid_amount';
  if got is distinct from '3,4,5,6' then raise exception 'invalid_amount marcó %', got; end if;
  select string_agg(record_id, ',' order by record_id::int) into got
    from public.panel_data_issues where code = 'invalid_date';
  if got is distinct from '7,8' then raise exception 'invalid_date marcó %', got; end if;
  select string_agg(record_id, ',' order by record_id::int) into got
    from public.panel_data_issues where code = 'invalid_section';
  if got is distinct from '9' then raise exception 'invalid_section marcó %', got; end if;
  select string_agg(record_id, ',' order by record_id::int) into got
    from public.panel_data_issues where code = 'invalid_week';
  if got is distinct from '10,11' then raise exception 'invalid_week marcó %', got; end if;
  if exists (select 1 from public.panel_data_issues
             where code in ('invalid_amount','invalid_date','invalid_section','invalid_week') and severity <> 'warning') then
    raise exception 'Contenido: los códigos nuevos deben ser avisos';
  end if;
end $$;
rollback;
select 'PASS: la nube marca montos, fechas, secciones y semanas raras' as result;

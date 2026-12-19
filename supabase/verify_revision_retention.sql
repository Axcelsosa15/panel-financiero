-- Retención de versiones: 20 recientes + la última de cada día (30 días).
-- Solo en una base descartable (CI). Todo dentro de una transacción que se revierte.
begin;
do $$
declare
  owner uuid := '00000000-0000-0000-0000-0000000000c1';
  fixture jsonb := '{"household":{},"settings":{},"categories":[],"debts":[],"budgetLines":[],"months":[],"txns":[],"manualPayments":[]}';
  d int;
  kept int;
begin
  insert into auth.users(id) values (owner) on conflict do nothing;
  -- 5 días viejos con 3 versiones cada uno, y uno de hace 40 días.
  for d in 1..5 loop
    insert into public.panel_revisions(owner_id, revision, saved_at, model) values
      (owner, d*10+1, (((now() at time zone 'UTC')::date - (d + 1)) + time '10:00') at time zone 'UTC', fixture),
      (owner, d*10+2, (((now() at time zone 'UTC')::date - (d + 1)) + time '11:00') at time zone 'UTC', fixture),
      (owner, d*10+3, (((now() at time zone 'UTC')::date - (d + 1)) + time '12:00') at time zone 'UTC', fixture);
  end loop;
  insert into public.panel_revisions(owner_id, revision, saved_at, model) values (owner, 5, now() - interval '40 days', fixture);
  -- 30 versiones de hoy.
  for d in 100..129 loop
    insert into public.panel_revisions(owner_id, revision, saved_at, model) values (owner, d, now(), fixture);
  end loop;
  select count(*) into kept from public.panel_revisions where owner_id = owner;
  -- 20 de hoy + la última de cada uno de los 5 días viejos.
  if kept <> 25 then raise exception 'Retención: quedaron % versiones, esperaba 25', kept; end if;
  if exists (select 1 from public.panel_revisions where owner_id = owner and revision = 5) then
    raise exception 'Retención: una versión de hace 40 días no debía quedar';
  end if;
  if (select count(*) from public.panel_revisions where owner_id = owner and revision in (13,23,33,43,53)) <> 5 then
    raise exception 'Retención: falta la última versión de algún día';
  end if;
  if exists (select 1 from public.panel_revisions where owner_id = owner and revision in (11,12,21,22)) then
    raise exception 'Retención: quedaron versiones intermedias de un día viejo';
  end if;
end $$;
rollback;
select 'PASS: retención de versiones por día' as result;

-- Database-only test: verifies exact JSON storage and history for account,
-- transaction time and future-payment time, not frontend validation.
-- Requires an existing test state. All fixture writes are rolled back.
-- Fixture ids sit near the top of the valid id range (1..2^53-1), which
-- validate_model enforces, so they never collide with real records.
do $$
declare
  owner uuid;
  original_rev bigint;
  n integer;
  proposed jsonb;
  txn jsonb := jsonb_build_object('id',9007199254740001,'date','2026-12-17','time','10:15','accountId',9007199254740000,'amount',1,'name','DB transactional verification');
  plan jsonb := jsonb_build_object('id',9007199254740001,'dueDate','2026-12-18','dueTime','11:45','accountId',9007199254740000,'amount',1);
  account jsonb := jsonb_build_object('id',9007199254740000,'name','DB verification fixture','kind','credit');
begin
  select user_id,rev,model into strict owner,original_rev,proposed from public.panel_state limit 1;
  proposed := jsonb_set(proposed,'{accounts}', coalesce(proposed->'accounts','[]'::jsonb)||jsonb_build_array(account));
  proposed := jsonb_set(proposed,'{txns}', coalesce(proposed->'txns','[]'::jsonb)||jsonb_build_array(txn));
  proposed := jsonb_set(proposed,'{plans}', coalesce(proposed->'plans','[]'::jsonb)||jsonb_build_array(plan));
  begin
    perform set_config('request.jwt.claim.sub',owner::text,true);
    set local role authenticated;
    update public.panel_state set model=proposed,rev=original_rev+1 where user_id=owner and rev=original_rev;
    get diagnostics n=row_count;
    if n<>1 then raise exception 'Failed to write verification fixture'; end if;
    if not exists(select 1 from public.panel_state s join public.panel_revisions r on r.owner_id=s.user_id and r.revision=s.rev where s.user_id=owner and s.model=proposed and r.model=proposed and r.saved_at=s.updated_at) then raise exception 'Model and snapshot did not preserve exact new payload'; end if;
    raise sqlstate 'P9999' using message='Rollback test fixture';
  exception when sqlstate 'P9999' then null;
  end;
  reset role;
  if not exists(select 1 from public.panel_state where user_id=owner and rev=original_rev) then raise exception 'Rollback did not preserve revision';end if;
  if exists(select 1 from public.panel_state where user_id=owner and model @> jsonb_build_object('txns',jsonb_build_array(txn))) then raise exception 'Test fixture remained';end if;
end $$;
select 'PASS: account, transaction time, planned payment time, exact JSON snapshot, rollback' as result;

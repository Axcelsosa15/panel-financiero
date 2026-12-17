-- Run on a disposable/staging database, or on hosted after migration approval.
-- All attempted writes occur inside a deliberately rolled-back subtransaction.
-- No financial values are returned.
do $$
declare
  owner uuid;
  original_rev bigint;
  returned_rev bigint;
  snapshot_ok boolean;
  n integer;
begin
  if has_table_privilege('anon','public.panel_state','SELECT')
    or has_table_privilege('authenticated','public.panel_state','TRUNCATE')
    or has_table_privilege('authenticated','public.panel_state','DELETE')
    or has_table_privilege('authenticated','public.panel_revisions','INSERT')
    or has_table_privilege('authenticated','public.panel_revisions','UPDATE')
    or has_table_privilege('authenticated','public.panel_revisions','DELETE')
    or has_table_privilege('authenticated','public.panel_revisions','TRUNCATE') then
    raise exception 'Unexpected client table privileges';
  end if;

  select user_id, rev into owner, original_rev from public.panel_state limit 1;
  if owner is null then
    raise exception 'No existing state: use an authenticated test account first';
  end if;
  if not exists (
    select 1 from public.panel_state s join public.panel_revisions h
      on h.owner_id = s.user_id and h.revision = s.rev
    where s.user_id = owner and h.model = s.model and h.saved_at = s.updated_at
  ) then
    raise exception 'Current state has no matching snapshot';
  end if;

  begin
    perform set_config('request.jwt.claim.sub', owner::text, true);
    set local role authenticated;
    select count(*) into n from public.panel_state;
    if n <> 1 then raise exception 'Owner access failed'; end if;

    update public.panel_state set rev = rev + 1, updated_at = '2000-01-01'
      where user_id = owner and rev = original_rev returning rev into returned_rev;
    if returned_rev is distinct from original_rev + 1 then
      raise exception 'Optimistic update failed';
    end if;
    select exists (
      select 1 from public.panel_state s join public.panel_revisions h
        on h.owner_id = s.user_id and h.revision = s.rev
      where s.user_id = owner and h.model = s.model
        and h.saved_at = s.updated_at and s.updated_at > '2000-01-01'
    ) into snapshot_ok;
    if not snapshot_ok then raise exception 'Snapshot or server timestamp failed'; end if;

    update public.panel_state set rev = rev + 1
      where user_id = owner and rev = original_rev;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'Stale revision was not rejected'; end if;

    begin
      update public.panel_state set rev = rev + 2 where user_id = owner;
      raise exception 'Revision jump was accepted';
    exception when check_violation then null;
    end;

    perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000000',true);
    select count(*) into n from public.panel_state;
    if n <> 0 then raise exception 'Another account can read state'; end if;
    select count(*) into n from public.panel_revisions;
    if n <> 0 then raise exception 'Another account can read history'; end if;

    raise sqlstate 'P9999' using message = 'Rollback successful test writes';
  exception when sqlstate 'P9999' then null;
  end;
  reset role;
  if not exists (select 1 from public.panel_state where user_id=owner and rev=original_rev) then
    raise exception 'Test rollback did not preserve original revision';
  end if;
end $$;
select 'PASS: privileges, RLS, CAS, timestamp, snapshot, rollback' as result;

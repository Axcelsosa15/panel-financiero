-- Additive cloud backend. Existing panel_state remains the only write source.
-- No financial data is replaced by this migration. Legacy clients still work.
create function panel_private.validate_model(p_model jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  k text;
  a jsonb;
begin
  if jsonb_typeof(p_model) is distinct from 'object'
     or octet_length(p_model::text) > 4000000
     or jsonb_typeof(p_model->'household') is distinct from 'object'
     or jsonb_typeof(p_model->'settings') is distinct from 'object' then
    raise exception 'Invalid panel model root' using errcode = '23514';
  end if;
  -- Core lists have existed since the original model. Newer lists are optional
  -- for older installations. Preserve extra keys for forward compatibility.
  foreach k in array array['categories','debts','budgetLines','months','txns','manualPayments',
    'accounts','propEvals','investmentAccounts','investments','investmentGoals','savings','plans','journal']
  loop
    a := p_model->k;
    if a is null and k not in ('categories','debts','budgetLines','months','txns','manualPayments') then
      continue;
    end if;
    if jsonb_typeof(a) is distinct from 'array' then
      raise exception 'Invalid panel collection: %', k using errcode = '23514';
    end if;
    if exists (
      select 1 from jsonb_array_elements(a) e
      where jsonb_typeof(e) is distinct from 'object'
        or jsonb_typeof(e->'id') is distinct from 'number'
        or case when jsonb_typeof(e->'id') = 'number' then
          (e->>'id')::numeric < 1 or (e->>'id')::numeric > 9007199254740991
          or trunc((e->>'id')::numeric) <> (e->>'id')::numeric else true end
    ) or exists (
      select 1 from jsonb_array_elements(a) e group by e->'id' having count(*) > 1
    ) then
      raise exception 'Invalid or duplicate record id: %', k using errcode = '23514';
    end if;
  end loop;
end;
$$;
revoke all on function panel_private.validate_model(jsonb) from public, anon, authenticated;

create function panel_private.validate_model_on_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform panel_private.validate_model(new.model);
  return new;
end;
$$;
revoke all on function panel_private.validate_model_on_write() from public, anon, authenticated;
create trigger validate_panel_model_before_write before insert or update of model
  on public.panel_state for each row execute function panel_private.validate_model_on_write();

-- Audit metadata is distinct from the 10 full snapshots. 200 events per owner;
-- no financial amounts or notes duplicated here. A baseline is not fake history.
create table public.panel_change_log (
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0),
  previous_revision bigint,
  saved_at timestamptz not null,
  device text,
  operation text not null check (operation in ('baseline','create','update')),
  changed_keys text[] not null,
  primary key (owner_id, revision)
);
alter table public.panel_change_log enable row level security;
revoke all on public.panel_change_log from public, anon, authenticated;
grant select on public.panel_change_log to authenticated;
create policy own_change_log on public.panel_change_log for select to authenticated
  using (owner_id = (select auth.uid()));

create function panel_private.log_panel_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_model jsonb := '{}'::jsonb;
  before_rev bigint := null;
  changed text[];
begin
  if tg_op = 'UPDATE' then
    before_model := old.model;
    before_rev := old.rev;
  end if;
  select coalesce(array_agg(k order by k), array[]::text[]) into changed
  from (
    select jsonb_object_keys(before_model) as k
    union select jsonb_object_keys(new.model)
  ) keys where before_model->k is distinct from new.model->k;
  insert into public.panel_change_log(owner_id, revision, previous_revision, saved_at, device, operation, changed_keys)
  values (new.user_id, new.rev, before_rev, new.updated_at, left(new.device,100),
    case when tg_op = 'INSERT' then 'create' else 'update' end, changed);
  delete from public.panel_change_log
    where owner_id = new.user_id and revision < (
      select revision from public.panel_change_log where owner_id = new.user_id
        order by revision desc offset 199 limit 1
    );
  return new;
end;
$$;
revoke all on function panel_private.log_panel_change() from public, anon, authenticated;
create trigger log_panel_change_after_write after insert or update on public.panel_state
  for each row execute function panel_private.log_panel_change();

insert into public.panel_change_log(owner_id, revision, saved_at, device, operation, changed_keys)
select user_id, rev, updated_at, left(device,100), 'baseline', array[]::text[] from public.panel_state
on conflict (owner_id, revision) do nothing;

-- Atomic, owner-checked compare-and-swap. Expected revision zero means create.
-- An explicit owner is a safety assertion against account-switch races,
-- not an authorization input; RLS and auth.uid() determine actual access.
create function public.panel_commit(p_owner_id uuid, p_expected_rev bigint, p_model jsonb, p_device text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  current_rev bigint;
  saved_time timestamptz;
  was_applied boolean;
begin
  if auth.uid() is null or auth.uid() is distinct from p_owner_id then
    raise exception 'Panel owner mismatch' using errcode = '42501';
  end if;
  if p_expected_rev is null or p_expected_rev < 0 then
    raise exception 'Invalid expected revision' using errcode = '22023';
  end if;
  if p_expected_rev = 0 then
    insert into public.panel_state(user_id, model, rev, device)
      values (p_owner_id, p_model, 1, left(p_device,100))
      on conflict (user_id) do nothing returning rev, updated_at into current_rev, saved_time;
    was_applied := found;
  else
    update public.panel_state set model = p_model, rev = rev + 1, device = left(p_device,100)
      where user_id = p_owner_id and rev = p_expected_rev
      returning rev, updated_at into current_rev, saved_time;
    was_applied := found;
  end if;
  if not was_applied then
    select rev, updated_at into current_rev, saved_time from public.panel_state where user_id = p_owner_id;
  end if;
  return jsonb_build_object('applied', was_applied, 'revision', current_rev, 'updatedAt', saved_time);
end;
$$;
revoke all on function public.panel_commit(uuid,bigint,jsonb,text) from public, anon, authenticated;
grant execute on function public.panel_commit(uuid,bigint,jsonb,text) to authenticated;

-- A restore never rewinds the revision counter and never overwrites a newer
-- edit. Snapshot availability is subject to the existing 10-revision retention.
create function public.panel_restore_revision(p_owner_id uuid, p_expected_rev bigint, p_source_rev bigint, p_device text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  saved_model jsonb;
begin
  if auth.uid() is null or auth.uid() is distinct from p_owner_id then
    raise exception 'Panel owner mismatch' using errcode = '42501';
  end if;
  if p_expected_rev is null or p_expected_rev <= 0 or p_source_rev is null or p_source_rev <= 0 then
    raise exception 'Invalid restore revision' using errcode = '22023';
  end if;
  select model into saved_model from public.panel_revisions
    where owner_id = p_owner_id and revision = p_source_rev;
  if not found then
    raise exception 'Snapshot no longer available' using errcode = 'P0002';
  end if;
  return public.panel_commit(p_owner_id,p_expected_rev,saved_model,p_device);
end;
$$;
revoke all on function public.panel_restore_revision(uuid,bigint,bigint,text) from public, anon, authenticated;
grant execute on function public.panel_restore_revision(uuid,bigint,bigint,text) to authenticated;

-- Relational read model for the entire panel, without a second writable copy.
-- security_invoker means queries enforce panel_state RLS, including through
-- nested views. No risky casts of legacy strings; malformed lists appear empty.
create view public.panel_records with (security_invoker = true) as
select s.user_id, s.rev as revision, c.collection,
  e.data->>'id' as record_id, e.position, e.data
from public.panel_state s
cross join (values ('categories'),('debts'),('budgetLines'),('months'),('accounts'),
  ('propEvals'),('investmentAccounts'),('investments'),('investmentGoals'),('savings'),
  ('txns'),('manualPayments'),('plans'),('journal'),('cycleHistory'),('reconciliationReviews')) c(collection)
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(s.model->c.collection) = 'array' then s.model->c.collection else '[]'::jsonb end
) with ordinality e(data,position);

create view public.panel_transactions with (security_invoker = true) as
select user_id, revision, record_id, data->>'monthId' as month_id,
  case when jsonb_typeof(data->'week')='number' then (data->>'week')::numeric end as week,
  data->>'date' as transaction_date, data->>'time' as transaction_time,
  data->>'section' as section, data->>'name' as name,
  case when jsonb_typeof(data->'amount')='number' then (data->>'amount')::numeric end as amount,
  data->>'accountId' as account_id, data->>'transferGroupId' as transfer_group_id,
  data->>'transferLeg' as transfer_leg, data->>'paid' as paid,
  coalesce(data->>'section'='transferencia',false) or data->>'transferGroupId' is not null
    or data->>'transfer_group_id' is not null as is_transfer
from public.panel_records where collection='txns';

-- Recorded amounts, not available balance or cash-flow. Keep sections separate
-- and exclude transfers: a card purchase and payoff are NOT added as expense.
create view public.panel_weekly_activity with (security_invoker = true) as
select user_id, revision, month_id, week, section, count(*) as record_count,
  count(amount) as amount_count, sum(amount) as recorded_amount
from public.panel_transactions where not is_transfer and week between 1 and 6
group by user_id, revision, month_id, week, section;

-- Non-destructive data quality warnings (duplicates are candidates, not proof).
create view public.panel_data_issues with (security_invoker = true) as
with t as (select * from public.panel_transactions),
  r as (select * from public.panel_records),
  duplicate_candidates as (
    select t.*, count(*) over (partition by user_id,transaction_date,amount,section,name,account_id) as occurrences
    from t where not is_transfer and amount is not null and transaction_date is not null
  ),
  valid_transfers as (
    select user_id,transfer_group_id from t where transfer_group_id is not null
    group by user_id,transfer_group_id
    having count(*)=2 and count(*) filter(where transfer_leg='in')=1
      and count(*) filter(where transfer_leg='out')=1 and count(amount)=2
      and min(amount)=max(amount) and min(amount)>0 and count(distinct account_id)=2
  )
select user_id, revision, 'missing_account'::text as code, 'txns'::text as collection,
  record_id, 'warning'::text as severity
from t where account_id is null and amount is not null
union all
select t.user_id,t.revision,'invalid_account','txns',t.record_id,'error'
from t where t.account_id is not null and not exists (
  select 1 from r where r.user_id=t.user_id and r.collection='accounts' and r.record_id=t.account_id)
union all
select t.user_id,t.revision,'invalid_month','txns',t.record_id,'error'
from t where not exists (
  select 1 from r where r.user_id=t.user_id and r.collection='months' and r.record_id=t.month_id)
union all
select t.user_id,t.revision,'possible_duplicate','txns',t.record_id,'warning'
from duplicate_candidates t where occurrences>1
union all
select t.user_id,t.revision,'possible_duplicate_debt_payment','txns',t.record_id,'warning'
from t where not t.is_transfer and t.section='deuda' and t.amount is not null and t.transaction_date is not null
  and exists (select 1 from r where r.user_id=t.user_id and r.collection='manualPayments'
    and r.data->>'debtName'=t.name and r.data->>'date'=t.transaction_date
    and case when jsonb_typeof(r.data->'amount')='number' then (r.data->>'amount')::numeric end=t.amount)
union all
select t.user_id,t.revision,'invalid_transfer','txns',t.record_id,'error'
from t where t.is_transfer and (t.transfer_group_id is null or not exists (
  select 1 from valid_transfers g where g.user_id=t.user_id and g.transfer_group_id=t.transfer_group_id
))
union all
select r.user_id,r.revision,'invalid_plan_payment','plans',r.record_id,'error' from r
where r.collection='plans' and r.data->>'paidTxnId' is not null
  and not exists (select 1 from t where t.user_id=r.user_id and t.record_id=r.data->>'paidTxnId');

revoke all on public.panel_records, public.panel_transactions, public.panel_weekly_activity,
  public.panel_data_issues from public, anon, authenticated;
grant select on public.panel_records, public.panel_transactions, public.panel_weekly_activity,
  public.panel_data_issues to authenticated;

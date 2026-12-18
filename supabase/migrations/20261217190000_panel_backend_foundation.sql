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

-- Read-only helpers for the views below. They only read the jsonb they are
-- given, so authenticated may run them; panel_private stays closed.
create schema panel_read;
revoke all on schema panel_read from public, anon, authenticated;
grant usage on schema panel_read to authenticated;

create function panel_read.try_jsonb(p text) returns jsonb
language plpgsql immutable parallel safe set search_path = '' as $$
begin
  return p::jsonb;
exception when others then
  return null; -- malformed evidence must never break a view or hide a row
end;
$$;

-- Same rules as Boolean(x) in the client.
create function panel_read.truthy(p jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select case jsonb_typeof(p)
    when 'boolean' then p = 'true'::jsonb
    when 'number' then (p #>> '{}')::numeric <> 0
    when 'string' then (p #>> '{}') <> ''
    when 'object' then true
    when 'array' then true
    else false end
$$;

-- A positive safe integer id, or null.
create function panel_read.safe_id(p jsonb) returns numeric
language sql immutable parallel safe set search_path = '' as $$
  select case when jsonb_typeof(p) = 'number' then
    case when (p #>> '{}')::numeric between 1 and 9007199254740991
      and trunc((p #>> '{}')::numeric) = (p #>> '{}')::numeric
      then (p #>> '{}')::numeric end
    end
$$;

-- App-generated events use ISO timestamps. Invalid dates or ambiguous imported
-- timestamps fail open: they cannot hide a financial movement.
create function panel_read.valid_event_time(p text) returns boolean
language plpgsql immutable parallel safe set search_path = '' as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2}))?$' then
    return false;
  end if;
  if char_length(p)=10 then
    perform p::date;
  else
    perform p::timestamptz;
  end if;
  return true;
exception when others then
  return false;
end;
$$;

-- Exact compact evidence for the scalar arrays emitted by JSON.stringify.
-- If an imported key contains non-scalar fields or cannot be matched exactly,
-- leave both records visible rather than guessing which one to hide.
create function panel_read.compact_pair_key(p jsonb) returns text
language sql immutable parallel safe set search_path = '' as $$
with pair as (
  select row_data, row_pos
  from jsonb_array_elements(case when jsonb_typeof(p)='array' then p else '[]'::jsonb end)
    with ordinality r(row_data,row_pos)
),
fields as (
  select row_pos, field, field_pos
  from pair cross join lateral jsonb_array_elements(
    case when jsonb_typeof(row_data)='array' then row_data else '[]'::jsonb end
  ) with ordinality f(field,field_pos)
),
packed as (
  select row_pos, '[' || string_agg(
    case when jsonb_typeof(field)='number' then trim_scale((field #>> '{}')::numeric)::text
      else field::text end, ',' order by field_pos) || ']' as row_text
  from fields group by row_pos
  having count(*)=13 and bool_and(jsonb_typeof(field) not in ('array','object'))
)
select case when count(*)=2 and (select count(*) from pair)=2
  then '[' || string_agg(row_text,',' order by row_pos) || ']' end
from packed
$$;

-- Mirrors evidence() in server/reconciliationReviews.js: if any of these
-- fields changed after the decision, the exclusion no longer applies.
create function panel_read.txn_evidence(t jsonb) returns jsonb
language sql immutable parallel safe set search_path = '' as $$
  select jsonb_build_array(
    coalesce(t->'id','null'::jsonb), coalesce(t->'monthId','null'::jsonb),
    coalesce(t->'week','null'::jsonb), coalesce(t->'section','null'::jsonb),
    coalesce(t->'name','null'::jsonb), coalesce(t->'date','null'::jsonb),
    coalesce(t->'amount','null'::jsonb), coalesce(t->'accountId','null'::jsonb),
    coalesce(t->'time','null'::jsonb), coalesce(t->'method','null'::jsonb),
    coalesce(t->'notes','null'::jsonb), to_jsonb(panel_read.truthy(t->'paid')),
    coalesce(t->'sortOrder','null'::jsonb))
$$;

-- Mirrors eligible() in server/reconciliationReviews.js.
create function panel_read.txn_eligible(t jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select t->'section' is distinct from '"transferencia"'::jsonb
    and coalesce(t->'transferGroupId','null'::jsonb) = 'null'::jsonb
    and panel_read.truthy(t->'date')
    and panel_read.truthy(t->'name') and (t->'name' #>> '{}') !~ '^\s*$'
    and coalesce(t->'amount','null'::jsonb) not in ('null'::jsonb, '""'::jsonb)
$$;

-- Duplicate exclusions the app counts as active, recomputed from the stored
-- review history (settings.reconciliationReviews). Mirrors resolveExclusions():
-- reopened, stale, blocked or conflicting decisions exclude nothing.
create function panel_read.reconciliation_exclusions(p_model jsonb)
returns table(record_id text, keep_record_id text, reason text)
language sql immutable parallel safe set search_path = '' as $$
with ev as (
  select e.key as event_id, e.value as v
  from jsonb_each(case when jsonb_typeof(p_model->'settings'->'reconciliationReviews') = 'object'
    then p_model->'settings'->'reconciliationReviews' else '{}'::jsonb end) e
  where e.key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and jsonb_typeof(e.value) = 'object'
    and jsonb_typeof(e.value->'at') = 'string'
    and panel_read.valid_event_time(e.value->>'at')
),
reopens as (
  select v->'targets' as targets from ev
  where v->>'action' = 'reopen' and jsonb_typeof(v->'targets') = 'array'
    and (case when jsonb_typeof(v->'targets') = 'array' then jsonb_array_length(v->'targets') end) > 0
    and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(v->'targets') = 'array'
        then v->'targets' else '[]'::jsonb end) x
      where jsonb_typeof(x) <> 'string'
        or (x #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
),
cancelled as (
  select distinct x #>> '{}' as event_id from reopens, jsonb_array_elements(targets) x
),
decisions as (
  select ev.event_id, ev.v, ev.v->>'action' as action, ev.v->>'key' as key_text,
    panel_read.try_jsonb(ev.v->>'key') as k,
    panel_read.safe_id(ev.v->'ids'->0) as id0, panel_read.safe_id(ev.v->'ids'->1) as id1
  from ev
  where ev.v->>'action' in ('distinct','exclude')
    and jsonb_typeof(ev.v->'key') = 'string'
    and jsonb_typeof(ev.v->'ids') = 'array'
    and (case when jsonb_typeof(ev.v->'ids') = 'array' then jsonb_array_length(ev.v->'ids') end) = 2
    and not exists (select 1 from cancelled c where c.event_id = ev.event_id)
),
valid_decisions as (
  select * from decisions d
  where d.id0 is not null and d.id1 is not null and d.id0 < d.id1
    and (case when jsonb_typeof(d.k)='array' then jsonb_array_length(d.k) end) = 2
    and d.key_text = panel_read.compact_pair_key(d.k)
    and jsonb_typeof(d.k->0) = 'array' and jsonb_typeof(d.k->1) = 'array'
    and (case when jsonb_typeof(d.k->0) = 'array' then jsonb_array_length(d.k->0) end) = 13
    and (case when jsonb_typeof(d.k->1) = 'array' then jsonb_array_length(d.k->1) end) = 13
    and d.k->0->0 = d.v->'ids'->0 and d.k->1->0 = d.v->'ids'->1
    and (d.action = 'distinct' or (
      panel_read.safe_id(d.v->'keepId') in (d.id0,d.id1)
      and panel_read.safe_id(d.v->'excludeId') in (d.id0,d.id1)
      and panel_read.safe_id(d.v->'keepId') <> panel_read.safe_id(d.v->'excludeId')
      and jsonb_typeof(d.v->'reason') = 'string'
      and btrim(d.v->>'reason') <> '' and char_length(d.v->>'reason') <= 300))
),
distinct_keys as (
  select distinct key_text from valid_decisions where action = 'distinct'
),
txns as (
  select x as t from jsonb_array_elements(case when jsonb_typeof(p_model->'txns') = 'array'
    then p_model->'txns' else '[]'::jsonb end) x
),
account_ids as (
  select a->'id' as id from jsonb_array_elements(case when jsonb_typeof(p_model->'accounts') = 'array'
    then p_model->'accounts' else '[]'::jsonb end) a
),
plan_links as (
  select p->'paidTxnId' as txn_id from jsonb_array_elements(case when jsonb_typeof(p_model->'plans') = 'array'
    then p_model->'plans' else '[]'::jsonb end) p
),
excludes as (
  select d.key_text, d.k, d.id0,
    panel_read.safe_id(d.v->'keepId') as keep_id,
    panel_read.safe_id(d.v->'excludeId') as exclude_id,
    min(btrim(d.v->>'reason')) as reason
  from valid_decisions d where d.action = 'exclude'
  group by 1,2,3,4,5
),
checked as (
  select e.*, kt.t as keep, xt.t as excl,
    coalesce(kt.t->'accountId','null'::jsonb) <> 'null'::jsonb
      and exists (select 1 from account_ids a where a.id = kt.t->'accountId') as keep_known,
    coalesce(xt.t->'accountId','null'::jsonb) <> 'null'::jsonb
      and exists (select 1 from account_ids a where a.id = xt.t->'accountId') as excl_known
  from excludes e
  join txns kt on panel_read.safe_id(kt.t->'id') = e.keep_id
  join txns xt on panel_read.safe_id(xt.t->'id') = e.exclude_id
),
valid as (
  select c.* from checked c
  where c.k = case when c.keep_id = c.id0
      then jsonb_build_array(panel_read.txn_evidence(c.keep), panel_read.txn_evidence(c.excl))
      else jsonb_build_array(panel_read.txn_evidence(c.excl), panel_read.txn_evidence(c.keep)) end
    -- isCandidate()
    and panel_read.txn_eligible(c.keep) and panel_read.txn_eligible(c.excl)
    and coalesce(c.keep->'date','null'::jsonb) = coalesce(c.excl->'date','null'::jsonb)
    and coalesce(c.keep->'section','null'::jsonb) = coalesce(c.excl->'section','null'::jsonb)
    and coalesce(c.keep->'amount','null'::jsonb) = coalesce(c.excl->'amount','null'::jsonb)
    and lower(btrim(c.keep->'name' #>> '{}')) = lower(btrim(c.excl->'name' #>> '{}'))
    and (not c.keep_known or not c.excl_known or c.keep->'accountId' = c.excl->'accountId')
    -- exclusionBlocker()
    and c.keep->'name' = c.excl->'name'
    and not (panel_read.truthy(c.excl->'paid') and not panel_read.truthy(c.keep->'paid'))
    and c.keep_known
    and c.keep->'monthId' is not distinct from c.excl->'monthId'
    and c.keep->'week' is not distinct from c.excl->'week'
    and c.excl->>'section' in ('ingreso','fijo','variable','ahorro','deuda')
    and jsonb_typeof(c.excl->'section') = 'string'
    and jsonb_typeof(c.excl->'amount') = 'number'
    and (case when jsonb_typeof(c.excl->'amount') = 'number' then (c.excl->>'amount')::numeric end) > 0
    and not exists (select 1 from plan_links p where p.txn_id = c.excl->'id')
)
-- Decisions that contradict each other exclude nothing until resolved.
select v.excl->>'id', v.keep->>'id', v.reason from valid v
where not exists (select 1 from distinct_keys dk where dk.key_text = v.key_text)
  and not exists (select 1 from valid o where o.keep_id = v.exclude_id)
  and not exists (select 1 from valid o where o.exclude_id = v.keep_id)
  and not exists (select 1 from valid o where o.exclude_id = v.exclude_id and o.keep_id <> v.keep_id)
$$;

revoke all on all functions in schema panel_read from public, anon, authenticated;
grant execute on all functions in schema panel_read to authenticated;

-- Relational read model for the entire panel, without a second writable copy.
-- security_invoker means queries enforce panel_state RLS, including through
-- nested views. No risky casts of legacy strings; malformed lists appear empty.
create view public.panel_records with (security_invoker = true) as
select s.user_id, s.rev as revision, c.collection,
  e.data->>'id' as record_id, e.position, e.data
from public.panel_state s
cross join (values ('categories'),('debts'),('budgetLines'),('months'),('accounts'),
  ('propEvals'),('investmentAccounts'),('investments'),('investmentGoals'),('savings'),
  ('txns'),('manualPayments'),('plans'),('journal'),('cycleHistory')) c(collection)
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(s.model->c.collection) = 'array' then s.model->c.collection else '[]'::jsonb end
) with ordinality e(data,position);

-- Duplicates the person excluded in Conciliación. The rows stay intact; they
-- only stop counting, exactly like the app's effective ledger.
create view public.panel_excluded_transactions with (security_invoker = true) as
select s.user_id, s.rev as revision, x.record_id, x.keep_record_id, x.reason
from public.panel_state s
cross join lateral panel_read.reconciliation_exclusions(s.model) x;

create view public.panel_transactions with (security_invoker = true) as
select p.user_id, p.revision, p.record_id, data->>'monthId' as month_id,
  case when jsonb_typeof(data->'week')='number' then (data->>'week')::numeric end as week,
  data->>'date' as transaction_date, data->>'time' as transaction_time,
  data->>'section' as section, data->>'name' as name,
  case when jsonb_typeof(data->'amount')='number' then (data->>'amount')::numeric end as amount,
  data->>'accountId' as account_id, data->>'transferGroupId' as transfer_group_id,
  data->>'transferLeg' as transfer_leg, data->>'paid' as paid,
  coalesce(data->>'section'='transferencia',false) or data->>'transferGroupId' is not null
    or data->>'transfer_group_id' is not null as is_transfer,
  exists (select 1 from public.panel_excluded_transactions x
    where x.user_id=p.user_id and x.record_id=p.record_id) as is_excluded_duplicate
from public.panel_records p where collection='txns';

-- Recorded amounts, not available balance or cash-flow. Keep sections separate
-- and exclude transfers: a card purchase and payoff are NOT added as expense.
create view public.panel_weekly_activity with (security_invoker = true) as
select user_id, revision, month_id, week, section, count(*) as record_count,
  count(amount) as amount_count, sum(amount) as recorded_amount
from public.panel_transactions where not is_transfer and not is_excluded_duplicate and week between 1 and 6
group by user_id, revision, month_id, week, section;

-- Non-destructive data quality warnings (duplicates are candidates, not proof).
create view public.panel_data_issues with (security_invoker = true) as
with t as (select * from public.panel_transactions),
  r as (select * from public.panel_records),
  duplicate_candidates as (
    select t.*, count(*) over (partition by user_id,transaction_date,amount,section,name,account_id) as occurrences
    from t where not is_transfer and not is_excluded_duplicate and amount is not null and transaction_date is not null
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
from t where not t.is_transfer and not t.is_excluded_duplicate and t.section='deuda' and t.amount is not null and t.transaction_date is not null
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
  public.panel_data_issues, public.panel_excluded_transactions from public, anon, authenticated;
grant select on public.panel_records, public.panel_transactions, public.panel_weekly_activity,
  public.panel_data_issues, public.panel_excluded_transactions to authenticated;


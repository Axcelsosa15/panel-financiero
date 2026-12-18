-- Pairs marked "son distintos" in Conciliación stop counting as possible
-- duplicates in panel_data_issues, exactly as the app does (reviewedPairs in
-- src/reconciliation.js). Read-only: no table, row or stored decision changes.
-- Reopened, stale, malformed or conflicting decisions keep the pair flagged.

-- One reading of the stored review history for both kinds of decision, so the
-- exclusion rules and the reviewed-pair rules cannot drift apart.
create function panel_read.reconciliation_decisions(p_model jsonb)
returns table(kind text, record_id text, keep_record_id text, reason text, pair_key jsonb)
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
select 'exclusion', v.excl->>'id', v.keep->>'id', v.reason, v.k from valid v
where not exists (select 1 from distinct_keys dk where dk.key_text = v.key_text)
  and not exists (select 1 from valid o where o.keep_id = v.exclude_id)
  and not exists (select 1 from valid o where o.exclude_id = v.keep_id)
  and not exists (select 1 from valid o where o.exclude_id = v.exclude_id and o.keep_id <> v.keep_id)
union all
-- Mirrors activeReviewIndex() minus conflictKeys: a "distinct" decision that
-- shares its pair with a live exclusion is a conflict, so it reviews nothing.
select distinct 'distinct', null::text, null::text, null::text, d.k from valid_decisions d
where d.action = 'distinct'
  and not exists (select 1 from valid v where v.key_text = d.key_text)
$$;

-- Same rules and output as before, now read from the shared decisions.
create or replace function panel_read.reconciliation_exclusions(p_model jsonb)
returns table(record_id text, keep_record_id text, reason text)
language sql immutable parallel safe set search_path = '' as $$
  select d.record_id, d.keep_record_id, d.reason
  from panel_read.reconciliation_decisions(p_model) d where d.kind = 'exclusion'
$$;

-- Evidence pairs ([lower id row, higher id row], as pairKey()) marked distinct.
create function panel_read.reconciliation_reviewed_pairs(p_model jsonb)
returns table(pair_key jsonb)
language sql immutable parallel safe set search_path = '' as $$
  select d.pair_key from panel_read.reconciliation_decisions(p_model) d where d.kind = 'distinct'
$$;

revoke all on function panel_read.reconciliation_decisions(jsonb),
  panel_read.reconciliation_reviewed_pairs(jsonb) from public, anon, authenticated;
grant execute on function panel_read.reconciliation_decisions(jsonb),
  panel_read.reconciliation_reviewed_pairs(jsonb) to authenticated;

-- Non-destructive data quality warnings (duplicates are candidates, not proof).
create or replace view public.panel_data_issues with (security_invoker = true) as
with t as (select * from public.panel_transactions),
  r as (select * from public.panel_records),
  duplicate_pool as (
    select t.* from t
    where not is_transfer and not is_excluded_duplicate and amount is not null and transaction_date is not null
  ),
  -- Pairs the person marked "son distintos" and whose evidence still matches.
  reviewed as (
    select s.user_id, x.pair_key from public.panel_state s
    cross join lateral panel_read.reconciliation_reviewed_pairs(s.model) x
  ),
  -- Mirrors reconciliationFindings(): a row stays a candidate while at least
  -- one of its matches has not been reviewed. Dismissing A/B never hides B/C.
  duplicate_candidates as (
    select a.* from duplicate_pool a
    where exists (
      select 1 from duplicate_pool b
      where b.user_id=a.user_id and b.record_id<>a.record_id
        and b.transaction_date=a.transaction_date and b.amount=a.amount
        and b.section is not distinct from a.section and b.name is not distinct from a.name
        and b.account_id is not distinct from a.account_id
        and not exists (
          select 1 from r ra
          join r rb on rb.user_id=ra.user_id and rb.collection='txns' and rb.record_id=b.record_id
          join reviewed rv on rv.user_id=ra.user_id
          where ra.user_id=a.user_id and ra.collection='txns' and ra.record_id=a.record_id
            and rv.pair_key = case
              when panel_read.safe_id(ra.data->'id') < panel_read.safe_id(rb.data->'id')
                then jsonb_build_array(panel_read.txn_evidence(ra.data), panel_read.txn_evidence(rb.data))
              else jsonb_build_array(panel_read.txn_evidence(rb.data), panel_read.txn_evidence(ra.data)) end))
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
from duplicate_candidates t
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

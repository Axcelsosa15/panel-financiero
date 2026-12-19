-- Possible duplicates use the same rule as the app's Conciliación
-- (reconciliationFindings in src/reconciliation.js):
--   * names compare trimmed and case-insensitive ("Uber" = " uber ");
--   * a movement without a valid account can match one on any account;
--   * movements with no name are never candidates.
-- Only the possible_duplicate rows change; every other code and column stays.

create or replace view public.panel_data_issues with (security_invoker = true) as
with t as (select * from public.panel_transactions),
  r as (select * from public.panel_records),
  -- Same rows and match key as the app (eligible + baseKey): a non-empty name,
  -- compared trimmed and case-insensitive. known_account mirrors hasKnownAccount().
  duplicate_pool as (
    select t.*,
      lower(regexp_replace(t.name, '^\s+|\s+$', '', 'g')) as name_key,
      exists (select 1 from r where r.user_id=t.user_id and r.collection='accounts'
        and r.record_id=t.account_id) as known_account
    from t
    where not is_transfer and not is_excluded_duplicate and amount is not null and transaction_date is not null
      and t.name is not null and t.name !~ '^\s*$'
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
        and b.section is not distinct from a.section and b.name_key=a.name_key
        -- Like the app: a row without a valid account can match any account.
        and (not a.known_account or not b.known_account or b.account_id=a.account_id)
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

-- panel_data_issues also flags content the database accepts but the app's rules
-- reject (validate_model only checks shape and ids). All new codes are
-- warnings: they show bad rows, they never block a save or hide a row.
--   * invalid_amount : amount is text, negative, has more than 2 decimals or is
--                      over 100,000,000 (the app's rule in
--                      server/fieldParsers.js optionalAmount).
--   * invalid_date   : date is set but is not a real YYYY-MM-DD day.
--   * invalid_section: section is not one of the app's sections.
--   * invalid_week   : week is set but is not a whole number from 1 to 6.
-- Every existing code and column stays exactly as in 20261219023130.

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
  and not exists (select 1 from t where t.user_id=r.user_id and t.record_id=r.data->>'paidTxnId')
union all
select p.user_id,p.revision,'invalid_amount','txns',p.record_id,'warning'
from public.panel_records p
where p.collection='txns' and p.data ? 'amount' and jsonb_typeof(p.data->'amount') <> 'null'
  and (jsonb_typeof(p.data->'amount') <> 'number'
    or (p.data->>'amount')::numeric < 0
    or (p.data->>'amount')::numeric <> round((p.data->>'amount')::numeric, 2)
    or abs((p.data->>'amount')::numeric) > 100000000)
union all
select t.user_id,t.revision,'invalid_date','txns',t.record_id,'warning'
from t where t.transaction_date is not null and t.transaction_date !~ '^\s*$'
  and not (char_length(t.transaction_date)=10 and panel_read.valid_event_time(t.transaction_date))
union all
select t.user_id,t.revision,'invalid_section','txns',t.record_id,'warning'
from t where t.section is null
  or t.section not in ('ingreso','fijo','variable','ahorro','deuda','transferencia')
union all
select p.user_id,p.revision,'invalid_week','txns',p.record_id,'warning'
from public.panel_records p
where p.collection='txns' and p.data ? 'week' and jsonb_typeof(p.data->'week') <> 'null'
  and (jsonb_typeof(p.data->'week') <> 'number'
    or (p.data->>'week')::numeric not between 1 and 6
    or trunc((p.data->>'week')::numeric) <> (p.data->>'week')::numeric);

-- Additive guard for the rollout of partial-payment evidence. Old browser
-- builds must not turn an original planned amount into a second full payment
-- or silently remove its links when saving an otherwise current household.
-- No backfill, destructive change, credential, or new table.
create function panel_private.protect_partial_evidence_on_write()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  plan jsonb;
  prior jsonb;
  links jsonb;
  previous_links jsonb;
  item record;
  entry jsonb;
  active boolean;
  prior_active boolean;
begin
  for plan in select value from jsonb_array_elements(
    case when jsonb_typeof(new.model->'plans')='array' then new.model->'plans' else '[]'::jsonb end)
  loop
    links := plan->'partialLinks';
    if links is not null and links <> 'null'::jsonb and jsonb_typeof(links) is distinct from 'object' then
      raise exception 'panel_plan_evidence_update_required' using errcode='23514';
    end if;
    if jsonb_typeof(links) is distinct from 'object' then links := '{}'::jsonb; end if;
    for item in select key,value from jsonb_each(links) loop
      if item.key !~ '^[a-f0-9]{32}$' or jsonb_typeof(item.value) is distinct from 'object'
        or jsonb_typeof(item.value->'cents') is distinct from 'number'
        or (case when jsonb_typeof(item.value->'cents')='number' then
            (item.value->>'cents')::numeric <= 0
            or (item.value->>'cents')::numeric > 10000000000
            or trunc((item.value->>'cents')::numeric) <> (item.value->>'cents')::numeric
          else false end)
        or (item.value ? 'revoked' and jsonb_typeof(item.value->'revoked') is distinct from 'boolean')
        or (item.value ? 'invalidated' and jsonb_typeof(item.value->'invalidated') is distinct from 'boolean') then
        raise exception 'panel_plan_evidence_update_required' using errcode='23514';
      end if;
    end loop;
    active := exists(select 1 from jsonb_each(links) e where e.value->'revoked' is distinct from 'true'::jsonb);
    -- This is always an incompatible confirmation, even for a first insert.
    if active and plan->>'paidTxnId' is not null then
      raise exception 'panel_plan_evidence_update_required' using errcode='23514';
    end if;
    if tg_op = 'UPDATE' then
      select p.value into prior from jsonb_array_elements(
        case when jsonb_typeof(old.model->'plans')='array' then old.model->'plans' else '[]'::jsonb end) p
      where p.value->'id'=plan->'id'
      and (p.value->>'creationId' is null or plan->>'creationId' is null or p.value->>'creationId'=plan->>'creationId');
      previous_links:=prior->'partialLinks';
      if jsonb_typeof(previous_links)='object' then
        prior_active:=exists(select 1 from jsonb_each(previous_links) e where e.value->'revoked' is distinct from 'true'::jsonb);
        -- A same-identity operation is append-only; revocation/invalidation
        -- are explicit and sticky. Numeric IDs may be rekeyed by sync.
        for item in select key,value from jsonb_each(previous_links) loop
          entry:=links->item.key;
          if entry is null
            or (item.value - array['txnId','accountId','revoked','invalidated']) is distinct from
                (entry - array['txnId','accountId','revoked','invalidated'])
            or (item.value->'revoked'='true'::jsonb and entry->'revoked' is distinct from 'true'::jsonb)
            or (item.value->'invalidated'='true'::jsonb and entry->'invalidated' is distinct from 'true'::jsonb) then
            raise exception 'panel_plan_evidence_update_required' using errcode='23514';
          end if;
        end loop;
        if prior_active and active and (
          prior->'amount' is distinct from plan->'amount' or prior->'section' is distinct from plan->'section'
          or prior->>'name' is distinct from plan->>'name' or prior->>'category' is distinct from plan->>'category') then
          raise exception 'panel_plan_evidence_update_required' using errcode='23514';
        end if;
      end if;
    end if;
  end loop;
  return new;
end; $$;
revoke all on function panel_private.protect_partial_evidence_on_write() from public, anon, authenticated;
create trigger protect_panel_partial_evidence_before_write before insert or update of model
  on public.panel_state for each row execute function panel_private.protect_partial_evidence_on_write();

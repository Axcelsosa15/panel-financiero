-- Proposed hosted migration. Requires Supabase approval and verification.
-- Depends on panel_revisions and panel_state_sync migrations.
-- Harden sync while preserving the existing API and data.
-- Keep the pre-existing 10-snapshot retention trigger.
alter table public.panel_state
  add constraint panel_state_revision_positive check (rev > 0),
  add constraint panel_state_model_valid check
    (jsonb_typeof(model) = 'object' and octet_length(model::text) <= 4000000);

alter table public.panel_revisions alter column revision type bigint;

-- RLS protects individual rows; table privileges also prevent TRUNCATE.
revoke all on table public.panel_state from public, anon, authenticated;
grant select, insert, update on table public.panel_state to authenticated;
revoke all on table public.panel_revisions from public, anon, authenticated;
grant select on table public.panel_revisions to authenticated;
drop policy if exists own_writes on public.panel_revisions;

-- Enforce the client optimistic-locking contract and timestamp on the server.
create function panel_private.validate_panel_state()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if TG_OP = 'INSERT' then
    if new.rev <> 1 then
      raise exception 'Initial revision must be 1' using errcode = '23514';
    end if;
  else
    if new.user_id is distinct from old.user_id then
      raise exception 'Panel owner cannot be changed' using errcode = '23514';
    end if;
    if new.rev is distinct from old.rev + 1 then
      raise exception 'Revision must advance by exactly one' using errcode = '23514';
    end if;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
revoke all on function panel_private.validate_panel_state() from public, anon, authenticated;
create trigger validate_panel_state_before_write
  before insert or update on public.panel_state
  for each row execute function panel_private.validate_panel_state();

-- Trigger-only, non-exposed function: the client cannot modify the history
-- table; the trigger writes an immutable snapshot in the same transaction.
create function panel_private.snapshot_panel_state()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from new.user_id then
    raise exception 'Panel owner mismatch' using errcode = '42501';
  end if;
  insert into public.panel_revisions(owner_id, revision, saved_at, model)
    values (new.user_id, new.rev, new.updated_at, new.model);
  return new;
end;
$$;
revoke all on function panel_private.snapshot_panel_state() from public, anon, authenticated;
create trigger snapshot_panel_state_after_write
  after insert or update on public.panel_state
  for each row execute function panel_private.snapshot_panel_state();

-- Seed recovery from the state already saved; do not change its model or rev.
insert into public.panel_revisions(owner_id, revision, saved_at, model)
select user_id, rev, updated_at, model from public.panel_state
on conflict (owner_id, revision) do nothing;


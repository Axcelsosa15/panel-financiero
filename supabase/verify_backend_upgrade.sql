-- The migration must preserve the prior state and its snapshot exactly.
do $$
begin
  if not exists (
    select 1 from public.panel_state s
    join public.panel_revisions h on h.owner_id=s.user_id and h.revision=s.rev
    join public.panel_change_log c on c.owner_id=s.user_id and c.revision=s.rev
    where s.user_id='30000000-0000-0000-0000-000000000003' and s.rev=1
      and s.model=h.model and s.updated_at=h.saved_at and c.saved_at=s.updated_at
      and c.operation='baseline' and c.changed_keys=array[]::text[]
  ) then raise exception 'Legacy state or snapshot changed'; end if;
end $$;
select 'PASS: additive upgrade preserves existing state and history' as result;

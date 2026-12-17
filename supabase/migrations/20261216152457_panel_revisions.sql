-- Snapshots are immutable. The unique key rejects concurrent saves based on the same revision.
create table public.panel_revisions (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  saved_at timestamptz not null default now(),
  model jsonb not null check (jsonb_typeof(model) = 'object' and octet_length(model::text) <= 4000000),
  primary key (owner_id, revision)
);
alter table public.panel_revisions enable row level security;
revoke all on public.panel_revisions from public, anon, authenticated;
grant select, insert (revision, model) on public.panel_revisions to authenticated;
create policy own_reads on public.panel_revisions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_writes on public.panel_revisions for insert to authenticated
  with check (owner_id = (select auth.uid()));

create schema if not exists panel_private;
revoke all on schema panel_private from public, anon, authenticated;
create function panel_private.keep_recent() returns trigger language plpgsql
security definer set search_path = '' as $$
begin
  delete from public.panel_revisions where owner_id = new.owner_id
    and revision < (select revision from public.panel_revisions where owner_id = new.owner_id
                    order by revision desc offset 9 limit 1);
  return new;
end;
$$;
revoke all on function panel_private.keep_recent() from public, anon, authenticated;
create trigger recent_snapshots after insert on public.panel_revisions
for each row execute function panel_private.keep_recent();


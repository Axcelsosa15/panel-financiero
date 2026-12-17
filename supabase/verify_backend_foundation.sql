-- Integration test on a disposable database only. Synthetic fixtures, no secrets.
begin;
do $$
declare
  alice uuid := '10000000-0000-0000-0000-000000000001';
  bob uuid := '20000000-0000-0000-0000-000000000002';
  fixture jsonb := '{
    "household":{"id":1,"name":"Synthetic"},
    "settings":{"monthChoice":"AUTO"},
    "categories":[], "debts":[{"id":1,"name":"Test debt"}],
    "budgetLines":[], "months":[{"id":1}],
    "accounts":[{"id":1,"name":"Test bank"},{"id":2,"name":"Test card"}],
    "manualPayments":[{"id":1,"debtName":"Debt","date":"2026-12-17","amount":10}],
    "txns":[
      {"id":1,"monthId":1,"week":3,"section":"deuda","name":"Debt","amount":10,"date":"2026-12-17","accountId":1},
      {"id":2,"monthId":1,"week":3,"section":"deuda","name":"Debt","amount":10,"date":"2026-12-17","accountId":1},
      {"id":3,"monthId":1,"week":3,"section":"variable","name":"Other","amount":5,"date":"2026-12-17"},
      {"id":4,"monthId":1,"week":3,"section":"transferencia","amount":20,"accountId":1,"transferGroupId":9,"transferLeg":"out"},
      {"id":5,"monthId":1,"week":3,"section":"transferencia","amount":20,"accountId":2,"transferGroupId":9,"transferLeg":"in"},
      {"id":6,"monthId":99,"week":3,"section":"fijo","amount":8,"accountId":99},
      {"id":7,"monthId":1,"week":3,"section":"transferencia","amount":11,"accountId":1,"transferGroupId":10,"transferLeg":"out"}
    ],
    "plans":[{"id":1,"paidTxnId":999}],"journal":[],
    "futureField":{"preserved":true}
  }';
  response jsonb;
  total numeric;
  edits integer;
  i integer;
begin
  if has_function_privilege('anon','public.panel_commit(uuid,bigint,jsonb,text)','EXECUTE')
    or has_function_privilege('anon','public.panel_restore_revision(uuid,bigint,bigint,text)','EXECUTE')
    or has_table_privilege('anon','public.panel_records','SELECT')
    or has_table_privilege('authenticated','public.panel_change_log','INSERT')
    or has_table_privilege('authenticated','public.panel_change_log','DELETE')
    or has_table_privilege('authenticated','public.panel_records','UPDATE') then
    raise exception 'Unsafe public privileges';
  end if;

  perform set_config('request.jwt.claim.sub',alice::text,true);
  set local role authenticated;
  response := public.panel_commit(alice,0,fixture,'test');
  if response->>'applied' <> 'true' or response->>'revision' <> '1' then raise exception 'create failed'; end if;
  response := public.panel_commit(alice,0,fixture,'test');
  if response->>'applied' <> 'false' or response->>'revision' <> '1' then raise exception 'duplicate create failed'; end if;
  if (select count(*) from public.panel_transactions) <> 7 then raise exception 'projection failed'; end if;
  select sum(recorded_amount) into total from public.panel_weekly_activity;
  if total <> 33 then raise exception 'transfer exclusion failed: %',total; end if;
  if (select count(*) from public.panel_data_issues where code='possible_duplicate') <> 2
    or (select count(*) from public.panel_data_issues where code='possible_duplicate_debt_payment') <> 2
    or (select count(*) from public.panel_data_issues where code='missing_account') <> 1
    or (select count(*) from public.panel_data_issues where code='invalid_account') <> 1
    or (select count(*) from public.panel_data_issues where code='invalid_month') <> 1
    or (select count(*) from public.panel_data_issues where code='invalid_transfer') <> 1
    or (select count(*) from public.panel_data_issues where code='invalid_plan_payment') <> 1 then
    raise exception 'issue projection failed';
  end if;

  begin
    perform public.panel_commit(alice,1,'{}'::jsonb,'invalid');
    raise exception 'Invalid model accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.panel_commit(alice,1,jsonb_set(fixture,'{accounts}','[{"id":1},{"id":1}]'),'invalid');
    raise exception 'Duplicate IDs accepted';
  exception when check_violation then null;
  end;
  begin
    update public.panel_state set model=jsonb_set(fixture,'{accounts}','[{"id":"oops"}]'), rev=rev+1;
    raise exception 'Direct client invalid update accepted';
  exception when check_violation then null;
  end;

  response := public.panel_commit(alice,1,jsonb_set(fixture,'{settings,monthChoice}','"test"'),'test');
  if response->>'applied' <> 'true' or response->>'revision' <> '2' then raise exception 'update failed'; end if;
  response := public.panel_commit(alice,1,fixture,'stale');
  if response->>'applied' <> 'false' or response->>'revision' <> '2' then raise exception 'stale write accepted'; end if;
  if not exists (select 1 from public.panel_change_log where revision=2 and changed_keys=array['settings'] and previous_revision=1)
  then raise exception 'change log missing'; end if;
  if (select count(*) from public.panel_revisions) <> 2 then raise exception 'snapshot count'; end if;

  -- Old client direct optimistic-locking path retains compatibility and audit.
  update public.panel_state s set model=jsonb_set(s.model,'{settings,monthChoice}','"legacy"'), rev=rev+1
    where user_id=alice and rev=2;
  if not exists (select 1 from public.panel_change_log where revision=3) then raise exception 'legacy audit'; end if;
  response := public.panel_restore_revision(alice,2,1,'stale restore');
  if response->>'applied' <> 'false' then raise exception 'stale restore accepted'; end if;
  response := public.panel_restore_revision(alice,3,1,'restore');
  if response->>'applied' <> 'true' or response->>'revision' <> '4' then raise exception 'restore failed'; end if;
  if not exists (select 1 from public.panel_state s where s.model = fixture and s.rev=4)
    then raise exception 'restore mismatch'; end if;

  perform set_config('request.jwt.claim.sub',bob::text,true);
  if (select count(*) from public.panel_records)<>0 or (select count(*) from public.panel_transactions)<>0
    or (select count(*) from public.panel_weekly_activity)<>0 or (select count(*) from public.panel_data_issues)<>0
    or (select count(*) from public.panel_change_log)<>0 or (select count(*) from public.panel_revisions)<>0
    then raise exception 'Cross-user read'; end if;
  begin
    perform public.panel_commit(alice,4,fixture,'wrong');
    raise exception 'Cross-user write';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.panel_restore_revision(alice,4,1,'wrong');
    raise exception 'Cross-user restore';
  exception when insufficient_privilege then null;
  end;
  response := public.panel_commit(bob,0,fixture,'test');
  if response->>'applied' <> 'true' then raise exception 'Independent owner create failed'; end if;
  perform set_config('request.jwt.claim.sub',alice::text,true);
  if (select count(*) from public.panel_transactions) <> 7 then raise exception 'Owner isolation failed'; end if;

  -- History retention limits after many writes; neither owner affects the other.
  for i in 4..207 loop
    response := public.panel_commit(alice,i,fixture,'test');
    if response->>'applied' <> 'true' then raise exception 'Retention update failed at %',i; end if;
  end loop;
  if (select count(*) from public.panel_revisions)<>10 or (select count(*) from public.panel_change_log)<>200
    then raise exception 'Retention failed'; end if;
  if (select min(revision) from public.panel_change_log)<>9 then raise exception 'Audit ordering failed'; end if;
  begin
    perform public.panel_restore_revision(alice,208,1,'expired');
    raise exception 'Expired snapshot accepted';
  exception when no_data_found then null;
  end;
  perform set_config('request.jwt.claim.sub',bob::text,true);
  if (select count(*) from public.panel_change_log)<>1 then raise exception 'Retention leaked between users'; end if;
  reset role;
end $$;
rollback;
select 'PASS: cloud CAS, legacy compatibility, validation, RLS, restore, projections, quality, retention' as result;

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
  n integer;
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
  -- Direct table writes with someone else's id (B16): RLS hides Alice's row
  -- from Bob's update and rejects an insert in her name.
  update public.panel_state set model=jsonb_set(model,'{settings,monthChoice}','"bob"'), rev=rev+1
    where user_id=alice;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Cross-user direct update'; end if;
  begin
    insert into public.panel_state(user_id,model,rev) values (alice,fixture,1);
    raise exception 'Cross-user direct insert';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.panel_revisions(owner_id,revision,model) values (alice,99,fixture);
    raise exception 'Cross-user direct snapshot insert';
  exception when insufficient_privilege then null;
  end;
  response := public.panel_commit(bob,0,fixture,'test');
  if response->>'applied' <> 'true' then raise exception 'Independent owner create failed'; end if;
  -- Bob can't move his own row onto Alice's id either (the owner trigger or RLS stops it).
  begin
    update public.panel_state set user_id=alice, rev=rev+1 where user_id=bob;
    raise exception 'Cross-user direct reassignment';
  exception when insufficient_privilege or check_violation then null;
  end;
  perform set_config('request.jwt.claim.sub',alice::text,true);
  if (select count(*) from public.panel_transactions) <> 7 then raise exception 'Owner isolation failed'; end if;
  if not exists (select 1 from public.panel_state s where s.user_id=alice and s.model=fixture and s.rev=4)
    then raise exception 'Cross-user direct write changed the owner state'; end if;

  -- History retention limits after many writes; neither owner affects the other.
  for i in 4..207 loop
    response := public.panel_commit(alice,i,fixture,'test');
    if response->>'applied' <> 'true' then raise exception 'Retention update failed at %',i; end if;
  end loop;
  if (select count(*) from public.panel_revisions)<>20 or (select count(*) from public.panel_change_log)<>200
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

-- Duplicates excluded in Conciliación (#122) stop counting in the projections.
-- The key below is exactly what pairKey() in server/reconciliationReviews.js
-- produces for txns 1 and 2, so the SQL rules are checked against the app's.
begin;
insert into auth.users(id) values ('50000000-0000-0000-0000-000000000005');
do $$
declare
  owner uuid := '50000000-0000-0000-0000-000000000005';
  pair text := '[[1,1,3,"deuda","Debt","2026-12-17",10,1,null,null,null,false,null],[2,1,3,"deuda","Debt","2026-12-17",10,1,null,null,null,false,null]]';
  base jsonb := '{
    "household":{"id":1,"name":"Synthetic"},"settings":{},
    "categories":[],"debts":[],"budgetLines":[],"months":[{"id":1}],
    "accounts":[{"id":1,"name":"Test bank"}],"manualPayments":[],
    "txns":[
      {"id":1,"monthId":1,"week":3,"section":"deuda","name":"Debt","amount":10,"date":"2026-12-17","accountId":1},
      {"id":2,"monthId":1,"week":3,"section":"deuda","name":"Debt","amount":10,"date":"2026-12-17","accountId":1},
      {"id":3,"monthId":1,"week":3,"section":"variable","name":"Other","amount":5,"date":"2026-12-17","accountId":1}
    ],
    "plans":[],"journal":[]
  }';
  ex jsonb;
  m jsonb;
  rev bigint := 0;
  procedure_total numeric;
begin
  ex := jsonb_build_object('11111111-1111-4111-8111-111111111111', jsonb_build_object(
    'action','exclude','ids',jsonb_build_array(1,2),'key',pair,'at','2026-12-17T20:00:00.000Z',
    'keepId',1,'excludeId',2,'reason','Same charge imported twice'));
  perform set_config('request.jwt.claim.sub',owner::text,true);
  set local role authenticated;

  -- No decision: both rows count and both are flagged as possible duplicates.
  rev := (public.panel_commit(owner,rev,base,'test')->>'revision')::bigint;
  select sum(recorded_amount) into procedure_total from public.panel_weekly_activity;
  if procedure_total <> 25 then raise exception 'baseline total: %',procedure_total; end if;
  if (select count(*) from public.panel_data_issues where code='possible_duplicate') <> 2 then raise exception 'baseline duplicates'; end if;

  -- Active exclusion: the copy stops counting, the row itself is kept.
  m := jsonb_set(base,'{settings,reconciliationReviews}',ex);
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select count(*) from public.panel_transactions) <> 3 then raise exception 'excluded row was dropped'; end if;
  if (select array_agg(record_id order by record_id) from public.panel_transactions where is_excluded_duplicate) <> array['2']
    then raise exception 'wrong excluded row'; end if;
  if not exists (select 1 from public.panel_excluded_transactions where record_id='2' and keep_record_id='1'
    and reason='Same charge imported twice') then raise exception 'exclusion view'; end if;
  select sum(recorded_amount) into procedure_total from public.panel_weekly_activity;
  if procedure_total <> 15 then raise exception 'exclusion total: %',procedure_total; end if;
  if exists (select 1 from public.panel_data_issues where code='possible_duplicate') then raise exception 'excluded copy still flagged'; end if;

  -- A reopen with an invalid target is ignored, as in the app.
  m := jsonb_set(m,'{settings,reconciliationReviews,22222222-2222-4222-8222-222222222222}',
    '{"action":"reopen","targets":["not-a-uuid"],"at":"2026-12-17T21:00:00.000Z"}');
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 15 then raise exception 'invalid reopen applied'; end if;

  -- A valid reopen brings the row back.
  m := jsonb_set(m,'{settings,reconciliationReviews,22222222-2222-4222-8222-222222222222}',
    '{"action":"reopen","targets":["11111111-1111-4111-8111-111111111111"],"at":"2026-12-17T21:00:00.000Z"}');
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'reopen ignored'; end if;

  -- Stale evidence: a field changed after the decision, so both count again.
  m := jsonb_set(jsonb_set(base,'{settings,reconciliationReviews}',ex),'{txns,1,notes}','"edited later"');
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'stale exclusion applied'; end if;

  -- Conflicting decisions from two devices: nothing is excluded.
  m := jsonb_set(jsonb_set(base,'{settings,reconciliationReviews}',ex),
    '{settings,reconciliationReviews,33333333-3333-4333-8333-333333333333}',
    jsonb_build_object('action','distinct','ids',jsonb_build_array(1,2),'key',pair,'at','2026-12-17T22:00:00.000Z'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'conflict applied'; end if;

  -- A copy that confirms a plan payment is never excluded.
  m := jsonb_set(jsonb_set(base,'{settings,reconciliationReviews}',ex),'{plans}','[{"id":1,"paidTxnId":2}]');
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'plan payment excluded'; end if;

  -- Malformed evidence never breaks the views.
  m := jsonb_set(base,'{settings,reconciliationReviews}',jsonb_set(ex,'{11111111-1111-4111-8111-111111111111,key}','"[[1,"'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'malformed key applied'; end if;
  if (select count(*) from public.panel_excluded_transactions) <> 0 then raise exception 'malformed key listed'; end if;

  -- Malformed IDs, scalar keys, invalid timestamps and noncanonical key
  -- serialization must fail open, even if the rest of the evidence matches.
  m := jsonb_set(base,'{settings,reconciliationReviews}',jsonb_set(ex,'{11111111-1111-4111-8111-111111111111,ids}','["oops",2]'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'malformed IDs applied'; end if;
  m := jsonb_set(base,'{settings,reconciliationReviews}',jsonb_set(ex,'{11111111-1111-4111-8111-111111111111,key}','"17"'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'scalar key applied'; end if;
  m := jsonb_set(base,'{settings,reconciliationReviews}',jsonb_set(ex,'{11111111-1111-4111-8111-111111111111,at}','"2026-99-99T20:00:00.000Z"'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'invalid timestamp applied'; end if;
  m := jsonb_set(base,'{settings,reconciliationReviews}',jsonb_set(ex,'{11111111-1111-4111-8111-111111111111,key}',to_jsonb(' ' || pair)));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'noncanonical key applied'; end if;
  if (select count(*) from public.panel_transactions) <> 3 then raise exception 'malformed event removed records'; end if;

  -- Another owner never sees these exclusions.
  perform set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
  if (select count(*) from public.panel_excluded_transactions) <> 0 then raise exception 'Cross-user exclusions'; end if;
  reset role;

  if has_schema_privilege('anon','panel_read','USAGE')
    or has_schema_privilege('authenticated','panel_private','USAGE')
    or has_function_privilege('anon','panel_read.reconciliation_exclusions(jsonb)','EXECUTE')
    or has_table_privilege('anon','public.panel_excluded_transactions','SELECT') then
    raise exception 'Unsafe read helper privileges';
  end if;
end $$;
rollback;
-- Pairs marked "son distintos" in Conciliación stop being flagged as possible
-- duplicates, exactly like reconciliationFindings() moves them to reviewedPairs.
-- Keys are what pairKey() in server/reconciliationReviews.js produces.
begin;
insert into auth.users(id) values ('60000000-0000-0000-0000-000000000006');
do $$
declare
  owner uuid := '60000000-0000-0000-0000-000000000006';
  pair text := '[[1,1,3,"deuda","Debt","2026-12-17",10,1,null,null,null,false,null],[2,1,3,"deuda","Debt","2026-12-17",10,1,null,null,null,false,null]]';
  base jsonb := '{
    "household":{"id":1,"name":"Synthetic"},"settings":{},
    "categories":[],"debts":[],"budgetLines":[],"months":[{"id":1}],
    "accounts":[{"id":1,"name":"Test bank"}],"manualPayments":[],
    "txns":[
      {"id":1,"monthId":1,"week":3,"section":"deuda","name":"Debt","amount":10,"date":"2026-12-17","accountId":1},
      {"id":2,"monthId":1,"week":3,"section":"deuda","name":"Debt","amount":10,"date":"2026-12-17","accountId":1},
      {"id":3,"monthId":1,"week":3,"section":"variable","name":"Other","amount":5,"date":"2026-12-17","accountId":1}
    ],
    "plans":[],"journal":[]
  }';
  distinct_event jsonb;
  m jsonb;
  rev bigint := 0;
  flagged text[];
begin
  distinct_event := jsonb_build_object('44444444-4444-4444-8444-444444444444', jsonb_build_object(
    'action','distinct','ids',jsonb_build_array(1,2),'key',pair,'at','2026-12-17T20:00:00.000Z'));
  perform set_config('request.jwt.claim.sub',owner::text,true);
  set local role authenticated;

  -- Marked distinct: no longer a possible duplicate, and both still count.
  m := jsonb_set(base,'{settings,reconciliationReviews}',distinct_event);
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if exists (select 1 from public.panel_data_issues where code='possible_duplicate') then raise exception 'distinct pair still flagged'; end if;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'distinct pair changed totals'; end if;
  if exists (select 1 from public.panel_transactions where is_excluded_duplicate) then raise exception 'distinct pair excluded a row'; end if;

  -- Reopened: flagged again.
  m := jsonb_set(m,'{settings,reconciliationReviews,55555555-5555-4555-8555-555555555555}',
    '{"action":"reopen","targets":["44444444-4444-4444-8444-444444444444"],"at":"2026-12-17T21:00:00.000Z"}');
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select count(*) from public.panel_data_issues where code='possible_duplicate') <> 2 then raise exception 'reopened pair not flagged'; end if;

  -- Stale evidence: a row changed after the decision, so it is flagged again.
  m := jsonb_set(jsonb_set(base,'{settings,reconciliationReviews}',distinct_event),'{txns,1,notes}','"edited later"');
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select count(*) from public.panel_data_issues where code='possible_duplicate') <> 2 then raise exception 'stale distinct applied'; end if;

  -- Conflict with an exclusion of the same pair: both count and both are flagged.
  m := jsonb_set(jsonb_set(base,'{settings,reconciliationReviews}',distinct_event),
    '{settings,reconciliationReviews,66666666-6666-4666-8666-666666666666}',
    jsonb_build_object('action','exclude','ids',jsonb_build_array(1,2),'key',pair,'at','2026-12-17T22:00:00.000Z',
      'keepId',1,'excludeId',2,'reason','Same charge imported twice'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select count(*) from public.panel_data_issues where code='possible_duplicate') <> 2 then raise exception 'conflicting distinct applied'; end if;
  if (select sum(recorded_amount) from public.panel_weekly_activity) <> 25 then raise exception 'conflict changed totals'; end if;

  -- A third copy: dismissing 1/2 never hides 1/4 or 2/4.
  m := jsonb_set(jsonb_set(base,'{settings,reconciliationReviews}',distinct_event),'{txns,3}',
    '{"id":4,"monthId":1,"week":3,"section":"deuda","name":"Debt","amount":10,"date":"2026-12-17","accountId":1}');
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  select array_agg(record_id order by record_id) into flagged from public.panel_data_issues where code='possible_duplicate';
  if flagged is distinct from array['1','2','4'] then raise exception 'third copy: %',flagged; end if;
  -- With 1/4 also marked distinct, only 2/4 remains open.
  m := jsonb_set(m,'{settings,reconciliationReviews,77777777-7777-4777-8777-777777777777}',
    jsonb_build_object('action','distinct','ids',jsonb_build_array(1,4),'at','2026-12-17T22:30:00.000Z',
      'key','[[1,1,3,"deuda","Debt","2026-12-17",10,1,null,null,null,false,null],[4,1,3,"deuda","Debt","2026-12-17",10,1,null,null,null,false,null]]'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  select array_agg(record_id order by record_id) into flagged from public.panel_data_issues where code='possible_duplicate';
  if flagged is distinct from array['2','4'] then raise exception 'partial review: %',flagged; end if;

  -- Malformed or noncanonical keys fail open: the pair stays flagged.
  m := jsonb_set(base,'{settings,reconciliationReviews}',jsonb_set(distinct_event,'{44444444-4444-4444-8444-444444444444,key}','"[[1,"'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select count(*) from public.panel_data_issues where code='possible_duplicate') <> 2 then raise exception 'malformed distinct applied'; end if;
  m := jsonb_set(base,'{settings,reconciliationReviews}',jsonb_set(distinct_event,'{44444444-4444-4444-8444-444444444444,key}',to_jsonb(' ' || pair)));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if (select count(*) from public.panel_data_issues where code='possible_duplicate') <> 2 then raise exception 'noncanonical distinct applied'; end if;

  -- Another owner's decisions never hide this owner's candidates, and vice versa.
  m := jsonb_set(base,'{settings,reconciliationReviews}',distinct_event);
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
  if exists (select 1 from public.panel_data_issues) then raise exception 'Cross-user issues'; end if;
  reset role;

  if has_function_privilege('anon','panel_read.reconciliation_reviewed_pairs(jsonb)','EXECUTE')
    or has_function_privilege('anon','panel_read.reconciliation_decisions(jsonb)','EXECUTE')
    or not has_table_privilege('authenticated','public.panel_data_issues','SELECT')
    or has_table_privilege('anon','public.panel_data_issues','SELECT') then
    raise exception 'Unsafe reviewed-pair privileges';
  end if;
end $$;
rollback;
-- Possible duplicates follow the app's rule (reconciliationFindings): names
-- compare trimmed and case-insensitive, a row without a valid account matches
-- any account, and rows without a name are never candidates.
begin;
insert into auth.users(id) values ('60000000-0000-0000-0000-000000000007');
do $$
declare
  owner uuid := '60000000-0000-0000-0000-000000000007';
  base jsonb := '{
    "household":{"id":1,"name":"Synthetic"},"settings":{},
    "categories":[],"debts":[],"budgetLines":[],"months":[{"id":1}],
    "accounts":[{"id":1,"name":"Bank A"},{"id":2,"name":"Bank B"}],"manualPayments":[],
    "txns":[], "plans":[],"journal":[]
  }';
  a jsonb := '{"id":1,"monthId":1,"week":3,"section":"variable","name":"Uber","amount":12,"date":"2026-12-17","accountId":1}';
  m jsonb;
  rev bigint := 0;
  flagged text[];
begin
  perform set_config('request.jwt.claim.sub',owner::text,true);
  set local role authenticated;

  -- Same name with other spacing and case: flagged, like the app.
  m := jsonb_set(base,'{txns}',jsonb_build_array(a, a || '{"id":2,"name":" uber "}'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  select array_agg(record_id order by record_id) into flagged from public.panel_data_issues where code='possible_duplicate';
  if flagged is distinct from array['1','2'] then raise exception 'case/space names: %',flagged; end if;

  -- Marked "son distintos" with the app's key: no longer flagged.
  m := jsonb_set(m,'{settings,reconciliationReviews}',jsonb_build_object('88888888-8888-4888-8888-888888888888',
    jsonb_build_object('action','distinct','ids',jsonb_build_array(1,2),'at','2026-12-17T20:00:00.000Z',
      'key','[[1,1,3,"variable","Uber","2026-12-17",12,1,null,null,null,false,null],[2,1,3,"variable"," uber ","2026-12-17",12,1,null,null,null,false,null]]')));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if exists (select 1 from public.panel_data_issues where code='possible_duplicate') then raise exception 'reviewed case pair still flagged'; end if;

  -- One row without an account matches a row on a known account.
  m := jsonb_set(base,'{txns}',jsonb_build_array(a, (a || '{"id":2}'::jsonb) - 'accountId'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  select array_agg(record_id order by record_id) into flagged from public.panel_data_issues where code='possible_duplicate';
  if flagged is distinct from array['1','2'] then raise exception 'missing account: %',flagged; end if;

  -- An account id that does not exist counts as no account.
  m := jsonb_set(base,'{txns}',jsonb_build_array(a, a || '{"id":2,"accountId":99}'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  select array_agg(record_id order by record_id) into flagged from public.panel_data_issues where code='possible_duplicate';
  if flagged is distinct from array['1','2'] then raise exception 'unknown account: %',flagged; end if;

  -- Two different known accounts: not a duplicate.
  m := jsonb_set(base,'{txns}',jsonb_build_array(a, a || '{"id":2,"accountId":2}'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if exists (select 1 from public.panel_data_issues where code='possible_duplicate') then raise exception 'different accounts flagged'; end if;

  -- Blank names are never candidates.
  m := jsonb_set(base,'{txns}',jsonb_build_array(a || '{"name":"  "}', a || '{"id":2,"name":"  "}'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if exists (select 1 from public.panel_data_issues where code='possible_duplicate') then raise exception 'blank names flagged'; end if;

  -- Different names stay apart.
  m := jsonb_set(base,'{txns}',jsonb_build_array(a, a || '{"id":2,"name":"Lyft"}'));
  rev := (public.panel_commit(owner,rev,m,'test')->>'revision')::bigint;
  if exists (select 1 from public.panel_data_issues where code='possible_duplicate') then raise exception 'different names flagged'; end if;
end $$;
rollback;
-- Tablas de ritmo/push (migración 20261220033000): RLS y token del widget.
\ir verify_ritmo.sql
select 'PASS: cloud CAS, legacy compatibility, validation, RLS, restore, projections, quality, retention, duplicate exclusions, reviewed pairs, duplicate rule like the app' as result;


-- Disposable PostgreSQL only. Synthetic owners, same RPC/RLS/concurrency contract.
begin;
create function pg_temp.household(book jsonb) returns jsonb language sql as $$
  select jsonb_build_object('household','{"id":1,"name":"QA Synthetic Subscription"}'::jsonb,
    'settings',case when book is null then '{}'::jsonb else jsonb_build_object('subscriptionsV1',book) end,
    'categories','[]'::jsonb,'debts','[]'::jsonb,'budgetLines','[]'::jsonb,
    'manualPayments','[]'::jsonb,
    'months','[{"id":1,"year":2027,"month":1,"kind":"plan","label":"Ene 2027","sortOrder":1}]'::jsonb,
    'txns','[{"id":9001,"monthId":1,"week":1,"section":"variable","name":"QA unrelated ledger","amount":7.03,"date":"2027-01-01","sortOrder":1}]'::jsonb,
    'plans','[{"id":9002,"name":"QA unrelated forecast","section":"variable","amount":8.04,"dueDate":"2027-01-05","saved":0,"paidTxnId":null,"sortOrder":1}]'::jsonb,
    'journal','[]'::jsonb)
$$;
do $$
declare
 owner uuid:='50000000-0000-0000-0000-0000000000f1';
 other uuid:='50000000-0000-0000-0000-0000000000f2';
 id text:=repeat('a',32);
 c jsonb:=jsonb_build_object('creationId',repeat('a',32),'currency','USD','name','QA only',
 'anchorDate','2027-01-31','intervalUnit','month','intervalCount',1,'calendarPolicy','last-day',
 'terms','[{"effectiveFrom":"2027-01-31","amountMinor":999}]'::jsonb,'pauses','[]'::jsonb,'priority','esencial');
 original jsonb;
 current_book jsonb;
 next_book jsonb;
 invalid jsonb;
 rev bigint;
 history_count bigint;
 response jsonb;
begin
 insert into auth.users(id) values(owner),(other) on conflict do nothing;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 set local role authenticated;
 response:=public.panel_commit(owner,0,pg_temp.household(null),'legacy');
 if response->>'applied'<>'true' then raise exception 'legacy household blocked';end if;
 original:=jsonb_build_object('version',1,'contracts',jsonb_build_object(id,c));
 select s.rev into rev from public.panel_state s where user_id=owner;
 response:=public.panel_commit(owner,rev,pg_temp.household(original),'new');
 if response->>'applied'<>'true' then raise exception 'book creation blocked';end if;
 next_book:=jsonb_set(original,array['contracts',id,'terms'],
   '[{"effectiveFrom":"2027-01-31","amountMinor":999},{"effectiveFrom":"2027-03-01","amountMinor":1001}]'::jsonb);
 select s.rev into rev from public.panel_state s where user_id=owner;
 response:=public.panel_commit(owner,rev,pg_temp.household(next_book),'new');
 if response->>'applied'<>'true' then raise exception 'valid appended price blocked';end if;
 current_book:=next_book;

 -- Reject malformed or destructive changes without changing revision, row
 -- or backup history; an old client removing the namespace is one such case.
 foreach invalid in array array[
   pg_temp.household(null),
   -- A stale but otherwise well-formed writer also tries to change two
   -- unrelated financial records. Neither edit nor a new revision may land.
   jsonb_set(jsonb_set(pg_temp.household(null),'{txns,0,amount}','17.03'::jsonb),'{plans,0,amount}','18.04'::jsonb),
   pg_temp.household('null'::jsonb), pg_temp.household('{"version":1,"contracts":{}}'::jsonb),
   pg_temp.household('42'::jsonb),
   pg_temp.household(jsonb_set(current_book,array['contracts',id],'17'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'terms'],'["bad"]'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'pauses'],'[true]'::jsonb)),

   pg_temp.household(jsonb_set(current_book,'{version}','2'::jsonb)),
   pg_temp.household(original),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'anchorDate'],'"2027-02-28"'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'terms','0','amountMinor'],'1000'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'terms','0','amountMinor'],'1000.1'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'terms','1','effectiveFrom'],'"2027-02-29"'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'terms'],'[{"effectiveFrom":"2027-01-31","amountMinor":999},{"effectiveFrom":"2027-02-01","amountMinor":1000},{"effectiveFrom":"2027-03-01","amountMinor":1001}]'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'pauses'],'[{"from":"2027-03-01","until":"2027-04-01"},{"from":"2027-03-20","until":null}]'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'accountCreationId'],'123'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'trialUntil'],'"2027-02-01"'::jsonb)),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'name'],to_jsonb(chr(9)||'QA'))),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'name'],to_jsonb('QA'||chr(160)))),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'notes'],to_jsonb(chr(65279)||'QA'))),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'name'],to_jsonb(repeat(chr(128512),101)))),
   pg_temp.household(jsonb_set(current_book,array['contracts',id,'archivedAt'],'"2027-03-01"'::jsonb))
 ] loop
   select s.rev into rev from public.panel_state s where user_id=owner;
   select count(*) into history_count from public.panel_revisions where owner_id=owner;
   begin
     perform public.panel_commit(owner,rev,invalid,'old');
     raise exception 'unsafe subscription candidate accepted';
   exception when check_violation then
     if sqlerrm <> 'panel_subscription_book_update_required' then raise; end if;
   end;
   if (select s.rev from public.panel_state s where user_id=owner)<>rev
      or (select s.model from public.panel_state s where user_id=owner)<>pg_temp.household(current_book)
      or (select count(*) from public.panel_revisions where owner_id=owner)<>history_count then
     raise exception 'failed write altered the book, independent financial rows or revision history';
   end if;
 end loop;
 -- Legitimate Unicode names and append-only pauses survive; inserting an
 -- earlier historical pause cannot produce a book a client then rejects.
 next_book:=jsonb_set(jsonb_set(current_book,array['contracts',id,'name'],to_jsonb(repeat(chr(128512),100))),
  array['contracts',id,'pauses'],'[{"from":"2027-04-01","until":"2027-05-01"}]'::jsonb);
 select s.rev into rev from public.panel_state s where user_id=owner;
 if public.panel_commit(owner,rev,pg_temp.household(next_book),'new')->>'applied'<>'true' then raise exception 'valid Unicode or pause blocked';end if;
 current_book:=next_book;
 next_book:=jsonb_set(current_book,array['contracts',id,'pauses'],'[{"from":"2027-02-01","until":"2027-03-01"},{"from":"2027-04-01","until":"2027-05-01"}]'::jsonb);
 select s.rev into rev from public.panel_state s where user_id=owner;
 begin
   perform public.panel_commit(owner,rev,pg_temp.household(next_book),'old');
   raise exception 'retroactive pause inserted';
 exception when check_violation then if sqlerrm<>'panel_subscription_book_update_required' then raise;end if;end;
 if (select s.rev from public.panel_state s where user_id=owner)<>rev then raise exception 'invalid pause changed revision';end if;
 -- Valid metadata change and cancellation preserve the original term history.
 next_book:=jsonb_set(jsonb_set(current_book,array['contracts',id,'name'],'"QA renamed"'::jsonb),
   array['contracts',id,'cancelAt'],'"2027-05-01"'::jsonb);
 select s.rev into rev from public.panel_state s where user_id=owner;
 if public.panel_commit(owner,rev,pg_temp.household(next_book),'new')->>'applied'<>'true' then raise exception 'valid metadata/cancel blocked';end if;
 select s.rev into rev from public.panel_state s where user_id=owner;
 begin
   perform public.panel_commit(owner,rev,pg_temp.household(current_book),'old');
   raise exception 'cancellation erased';
 exception when check_violation then if sqlerrm<>'panel_subscription_book_update_required' then raise; end if; end;
 -- An explicitly archived cancellation cannot be removed from history.
 next_book:=jsonb_set(next_book,array['contracts',id,'archivedAt'],'"2027-05-02"'::jsonb);
 if public.panel_commit(owner,rev,pg_temp.household(next_book),'new')->>'applied'<>'true' then raise exception 'valid archive blocked';end if;
 current_book:=next_book;
 select s.rev into rev from public.panel_state s where user_id=owner;
 begin
   perform public.panel_commit(owner,rev,pg_temp.household(next_book #- array['contracts',id,'archivedAt']),'old');
   raise exception 'archive history removed';
 exception when check_violation then if sqlerrm<>'panel_subscription_book_update_required' then raise;end if;end;
 -- Same existing optimistic lock prevents a stale revision from writing.
 response:=public.panel_commit(owner,rev-1,pg_temp.household(current_book),'stale');
 if response->>'applied'<>'false' then raise exception 'stale revision accepted';end if;
 -- Other account cannot read or write this book. No new grants.
 perform set_config('request.jwt.claim.sub',other::text,true);
 if exists(select 1 from public.panel_state where user_id=owner) then raise exception 'RLS leaked another owner';end if;
 begin
   perform public.panel_commit(owner,rev,pg_temp.household(next_book),'other');
   raise exception 'cross-owner update accepted';
 exception when insufficient_privilege then null;end;
 begin
   perform public.panel_commit(other,0,pg_temp.household('{"version":1,"contracts":[]}'::jsonb),'invalid-first');
   raise exception 'invalid first book accepted';
 exception when check_violation then if sqlerrm<>'panel_subscription_book_update_required' then raise; end if;end;
 response:=public.panel_commit(other,0,pg_temp.household(null),'legacy-other');
 if response->>'applied'<>'true' then raise exception 'legacy second household blocked'; end if;
end $$;
rollback;

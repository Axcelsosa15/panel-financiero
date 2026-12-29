-- Disposable PostgreSQL only. Existing RLS and optimistic concurrency stay in place.
begin;
create function pg_temp.hogar(plan jsonb) returns jsonb language sql as $$
 select jsonb_build_object('household','{"id":1,"name":"Synthetic"}'::jsonb,'settings','{}'::jsonb,
 'categories','[]'::jsonb,'debts','[]'::jsonb,'budgetLines','[]'::jsonb,'manualPayments','[]'::jsonb,
 'months','[]'::jsonb,'txns','[]'::jsonb,'plans',jsonb_build_array(plan))
$$;
do $$
declare
 owner uuid:='50000000-0000-0000-0000-0000000000e5';
 op text:=repeat('a',32);
 plan jsonb:=jsonb_build_object('id',1,'creationId',repeat('b',32),'name','QA synthetic','section','variable','amount',100.01,'paidTxnId',null);
 ev jsonb:=jsonb_build_object('txnId',8,'txnCreationId',repeat('c',32),'cents',4001,'date','2026-12-29','section','variable','accountId',null,'name','QA synthetic','notes','','paid',null,'reviewedRemaining',10001,'acceptExcess',false);
 original jsonb;
 candidate jsonb;
 revoked jsonb;
 rev bigint;
begin
 insert into auth.users(id) values(owner) on conflict do nothing;
 insert into public.panel_state(user_id,model) values(owner,pg_temp.hogar(plan));
 perform set_config('request.jwt.claim.sub',owner::text,true);
 set local role authenticated;
 original:=plan||jsonb_build_object('partialLinks',jsonb_build_object(op,ev));
 select s.rev into rev from public.panel_state s where user_id=owner;
 if public.panel_commit(owner,rev,pg_temp.hogar(original),'new-client')->>'applied'<>'true' then raise exception 'first link blocked'; end if;
 -- Old clients see original amount, cannot confirm it again or drop links.
 foreach candidate in array array[
   original||'{"paidTxnId":9}'::jsonb,
   original-'partialLinks',
   (original-'partialLinks')||'{"paidTxnId":9}'::jsonb,
   jsonb_set(original,array['partialLinks',op,'cents'],'4002'::jsonb),
   original||'{"amount":99.99}'::jsonb
 ] loop
   select s.rev into rev from public.panel_state s where user_id=owner;
   begin
      perform public.panel_commit(owner,rev,pg_temp.hogar(candidate),'stale-client');
      raise exception 'unsafe candidate accepted';
   exception when check_violation then
      if sqlerrm <> 'panel_plan_evidence_update_required' then raise; end if;
   end;
   if (select s.model from public.panel_state s where user_id=owner) <> pg_temp.hogar(original)
    or (select s.rev from public.panel_state s where user_id=owner)<>rev then raise exception 'failed write altered state'; end if;
 end loop;
 -- Legal date edit, numeric rekey and explicit revocation all succeed.
 candidate:=jsonb_set(original,array['partialLinks',op,'txnId'],'18'::jsonb)||'{"dueDate":"2027-01-02"}'::jsonb;
 select s.rev into rev from public.panel_state s where user_id=owner;
 if public.panel_commit(owner,rev,pg_temp.hogar(candidate),'new-client')->>'applied'<>'true' then raise exception 'legal rekey blocked';end if;
 revoked:=jsonb_set(candidate,array['partialLinks',op,'revoked'],'true'::jsonb);
 select s.rev into rev from public.panel_state s where user_id=owner;
 if public.panel_commit(owner,rev,pg_temp.hogar(revoked),'new-client')->>'applied'<>'true' then raise exception 'revocation blocked';end if;
 select s.rev into rev from public.panel_state s where user_id=owner;
 begin
   perform public.panel_commit(owner,rev,pg_temp.hogar(candidate),'old-client');
   raise exception 'revocation erased';
 exception when check_violation then if sqlerrm<>'panel_plan_evidence_update_required' then raise;end if;end;
 -- A revoked link is not a booked payment; this plan can now be edited.
 candidate:=revoked||'{"amount":98.75}'::jsonb;
 if public.panel_commit(owner,rev,pg_temp.hogar(candidate),'new-client')->>'applied'<>'true' then raise exception 'reviewed change blocked';end if;
end $$;
rollback;

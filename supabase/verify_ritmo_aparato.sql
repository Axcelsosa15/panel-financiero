-- Disposable database only. Atomic per-device reservations, ownership,
-- migration fallback and permissions. No network or financial data.
begin;
insert into public.push_subscriptions (id,user_id,endpoint,p256dh,auth) values
 ('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000001','https://push.example/a','p','a'),
 ('22222222-2222-2222-2222-222222222222','10000000-0000-0000-0000-000000000001','https://push.example/b','p','a'),
 ('33333333-3333-3333-3333-333333333333','20000000-0000-0000-0000-000000000002','https://push.example/c','p','a');
insert into public.notificaciones_enviadas(user_id,regla,fecha) values
 ('10000000-0000-0000-0000-000000000001','umbral-80','2026-12-29');
do $$
begin
 if has_function_privilege('anon','public.ritmo_reservar_aviso_aparato(uuid,uuid,text,date)','execute')
 or has_function_privilege('authenticated','public.ritmo_reservar_aviso_aparato(uuid,uuid,text,date)','execute') then
  raise exception 'client roles must not reserve push claims';
 end if;
 if not has_function_privilege('service_role','public.ritmo_reservar_aviso_aparato(uuid,uuid,text,date)','execute') then
  raise exception 'service role cannot reserve';
 end if;
end $$;
set local role service_role;
do $$
declare
 u uuid := '10000000-0000-0000-0000-000000000001';
 a uuid := '11111111-1111-1111-1111-111111111111';
 b uuid := '22222222-2222-2222-2222-222222222222';
 c uuid := '33333333-3333-3333-3333-333333333333';
 d date := '2026-12-29';
 k text;
begin
 if public.ritmo_reservar_aviso_aparato(u,c,'manana',d) is not null then raise exception 'cross-owner reservation'; end if;
 if public.ritmo_reservar_aviso_aparato(u,a,'bad',d) is not null then raise exception 'arbitrary rule reserved'; end if;
 if public.ritmo_reservar_aviso_aparato(u,a,'umbral-80',d) is not null then raise exception 'legacy fallback duplicate'; end if;
 k:= public.ritmo_reservar_aviso_aparato(u,a,'manana',d);
 if k is null or k not like 'aparato:%:manana' or length(k)<>79 then raise exception 'first claim failed'; end if;
 if public.ritmo_reservar_aviso_aparato(u,a,'manana',d) is not null then raise exception 'same device duplicate'; end if;
 if public.ritmo_reservar_aviso_aparato(u,b,'manana',d) is null then raise exception 'second device blocked'; end if;
 if public.ritmo_reservar_aviso_aparato(u,a,'manana-baja',d) is null then raise exception 'third claim blocked'; end if;
 if public.ritmo_reservar_aviso_aparato(u,a,'deuda-vence',d) is not null then raise exception 'cap bypassed'; end if;
 if public.ritmo_reservar_aviso_aparato(u,b,'deuda-vence',d) is null then raise exception 'second device cap leaked'; end if;
 if public.ritmo_reservar_aviso_aparato(u,a,'manana',d+1) is null then raise exception 'new day blocked'; end if;
end $$;
reset role;
-- Re-registering the very same endpoint cannot reset its daily budget.
delete from public.push_subscriptions where id='11111111-1111-1111-1111-111111111111';
insert into public.push_subscriptions(id,user_id,endpoint,p256dh,auth) values
 ('44444444-4444-4444-4444-444444444444','10000000-0000-0000-0000-000000000001','https://push.example/a','p','a');
set local role service_role;
do $$
begin
 if public.ritmo_reservar_aviso_aparato('10000000-0000-0000-0000-000000000001','44444444-4444-4444-4444-444444444444','manana','2026-12-29') is not null then
  raise exception 'registering the same endpoint reset dedup';
 end if;
end $$;
rollback;

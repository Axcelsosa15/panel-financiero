#!/usr/bin/env bash
# Disposable PostgreSQL in CI only: competing cron and crossing claims.
set -euo pipefail
owner='50000000-0000-0000-0000-000000000005'
sub='55555555-5555-5555-5555-555555555555'
day='2026-12-29'
psql -v ON_ERROR_STOP=1 -q <<SQL
insert into auth.users(id) values ('$owner');
insert into public.push_subscriptions(id,user_id,endpoint,p256dh,auth)
 values('$sub','$owner','https://push.example/concurrency','p','a');
SQL
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
claim(){
 psql -v ON_ERROR_STOP=1 -Atq <<SQL
begin;
set local role service_role;
select public.ritmo_reservar_aviso_aparato('$owner','$sub','$1','$day') is not null;
commit;
SQL
}
pids=()
for i in $(seq 1 8);do claim manana > "$tmp/same-$i" & pids+=("$!");done
for pid in "${pids[@]}";do wait "$pid";done
test "$(grep -h -c '^t$' "$tmp"/same-* | awk '{s+=$1}END{print s}')" = "1"
pids=()
for rule in manana-baja umbral-80 umbral-100 mes-exceso deuda-vence gasto-grande meta-cerca racha-7;do
 claim "$rule" > "$tmp/distinct-$rule" & pids+=("$!");
done
for pid in "${pids[@]}";do wait "$pid";done
test "$(grep -h -c '^t$' "$tmp"/distinct-* | awk '{s+=$1}END{print s}')" = "2"
test "$(psql -Atq -c "select count(*) from public.notificaciones_enviadas where user_id='$owner' and fecha='$day'")" = "3"
echo "PASS: concurrent claims dedup and respect per-device cap"

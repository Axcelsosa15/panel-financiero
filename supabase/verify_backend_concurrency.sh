#!/usr/bin/env bash
# PostgreSQL service in CI only: two independent connections race on one revision.
set -euo pipefail
owner='40000000-0000-0000-0000-000000000004'
fixture='{"household":{"id":1,"name":"Concurrent fixture"},"settings":{},"categories":[],"debts":[],"budgetLines":[],"months":[],"txns":[],"manualPayments":[]}'
psql -v ON_ERROR_STOP=1 -q <<SQL
insert into auth.users(id) values ('$owner');
insert into public.panel_state(user_id, model) values ('$owner','$fixture'::jsonb);
SQL
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
write() {
  local device="$1"
  psql -v ON_ERROR_STOP=1 -Atq <<SQL
begin;
set local role authenticated;
set local request.jwt.claim.sub = '$owner';
select public.panel_commit('$owner',1,'$fixture'::jsonb,'$device')->>'applied';
commit;
SQL
}
write one > "$tmp/one" &
p1=$!
write two > "$tmp/two" &
p2=$!
wait "$p1"
wait "$p2"
diff -u <(printf 'false\ntrue\n') <(cat "$tmp/one" "$tmp/two" | sort)
test "$(psql -Atq -c "select rev from public.panel_state where user_id='$owner'")" = "2"
test "$(psql -Atq -c "select count(*) from public.panel_revisions where owner_id='$owner'")" = "2"
test "$(psql -Atq -c "select count(*) from public.panel_change_log where owner_id='$owner'")" = "2"
echo "PASS: racing clients have exactly one accepted write"

-- Synthetic legacy state for an upgrade test (after the original migrations).
insert into auth.users(id) values ('30000000-0000-0000-0000-000000000003');
insert into public.panel_state(user_id,model,device)
values ('30000000-0000-0000-0000-000000000003',
  '{"household":{"id":1,"name":"Legacy fixture"},"settings":{},"categories":[],"debts":[],"budgetLines":[],"months":[],"txns":[],"manualPayments":[]}',
  'legacy');

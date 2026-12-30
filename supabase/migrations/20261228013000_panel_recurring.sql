-- Recurrentes y plantillas viven en el JSON del hogar, igual que planes y diario.
-- Esta migración solo enseña a validate_model a aceptar las listas nuevas
-- (ids únicos) sin exigirlas en respaldos viejos. No borra ni cambia datos.

create or replace function panel_private.validate_model(p_model jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  k text;
  a jsonb;
begin
  if jsonb_typeof(p_model) is distinct from 'object'
     or octet_length(p_model::text) > 4000000
     or jsonb_typeof(p_model->'household') is distinct from 'object'
     or jsonb_typeof(p_model->'settings') is distinct from 'object' then
    raise exception 'Invalid panel model root' using errcode = '23514';
  end if;
  -- Core lists have existed since the original model. Newer lists are optional
  -- for older installations. Preserve extra keys for forward compatibility.
  foreach k in array array['categories','debts','budgetLines','months','txns','manualPayments',
    'accounts','propEvals','investmentAccounts','investments','investmentGoals','savings','plans','journal',
    'recurring','recurringDrafts']
  loop
    a := p_model->k;
    if a is null and k not in ('categories','debts','budgetLines','months','txns','manualPayments') then
      continue;
    end if;
    if jsonb_typeof(a) is distinct from 'array' then
      raise exception 'Invalid panel collection: %', k using errcode = '23514';
    end if;
    if exists (
      select 1 from jsonb_array_elements(a) e
      where jsonb_typeof(e) is distinct from 'object'
        or jsonb_typeof(e->'id') is distinct from 'number'
        or case when jsonb_typeof(e->'id') = 'number' then
          (e->>'id')::numeric < 1 or (e->>'id')::numeric > 9007199254740991
          or trunc((e->>'id')::numeric) <> (e->>'id')::numeric else true end
    ) or exists (
      select 1 from jsonb_array_elements(a) e group by e->'id' having count(*) > 1
    ) then
      raise exception 'Invalid or duplicate record id: %', k using errcode = '23514';
    end if;
  end loop;
end;
$$;
revoke all on function panel_private.validate_model(jsonb) from public, anon, authenticated;

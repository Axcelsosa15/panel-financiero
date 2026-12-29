-- Additive compatibility fence. No table, backfill, deletion, policy or
-- credential change. Old clients cannot erase subscription evidence when
-- replacing an otherwise current household. This trigger reads only OLD/NEW.
create function panel_private.protect_subscription_book_on_write()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  new_book jsonb;
  old_book jsonb;
  candidate jsonb;
  entry record;
  contract jsonb;
  previous jsonb;
  current_contract jsonb;
  term jsonb;
  pause jsonb;
  date_field record;
  civil date;
  literal text;
  previous_term text;
  previous_end text;
  period_open boolean;
  item record;
  unit text;
  stride numeric;
  -- ECMAScript String.trim whitespace, not just PostgreSQL's ASCII space.
  -- char_length counts Unicode scalars; the client now uses Array.from.
  trim_chars text := chr(9)||chr(10)||chr(11)||chr(12)||chr(13)||chr(32)||chr(160)||
    chr(5760)||chr(8192)||chr(8193)||chr(8194)||chr(8195)||chr(8196)||chr(8197)||chr(8198)||
    chr(8199)||chr(8200)||chr(8201)||chr(8202)||chr(8232)||chr(8233)||chr(8239)||chr(8287)||chr(12288)||chr(65279);
begin
  new_book := new.model #> '{settings,subscriptionsV1}';
  if tg_op = 'UPDATE' then old_book := old.model #> '{settings,subscriptionsV1}'; end if;

  -- A legacy household has neither namespace. Explicit JSON null is not a
  -- valid book, and an existing book cannot disappear during a blind write.
  if old_book is not null and new_book is null then
    raise exception 'panel_subscription_book_update_required' using errcode='23514';
  end if;
  if new_book is null then return new; end if;

  for candidate in select new_book union all select old_book where old_book is not null loop
    if jsonb_typeof(candidate) is distinct from 'object' then
      raise exception 'panel_subscription_book_update_required' using errcode='23514';
    end if;
    if candidate->'version' is distinct from '1'::jsonb
       or jsonb_typeof(candidate->'contracts') is distinct from 'object'
       or (candidate - array['version','contracts']) <> '{}'::jsonb
       -- JSONB text is not canonical compact JS JSON. Server envelope is
       -- wider than the client 250k-char bound, never an unbounded payload.
       or char_length(candidate::text) > 500000 then
      raise exception 'panel_subscription_book_update_required' using errcode='23514';
    end if;
    if (select count(*) from jsonb_object_keys(candidate->'contracts')) > 200 then
      raise exception 'panel_subscription_book_update_required' using errcode='23514';
    end if;

    for entry in select key,value from jsonb_each(candidate->'contracts') loop
      contract := entry.value;
      if entry.key !~ '^[a-f0-9]{32}$' or jsonb_typeof(contract) is distinct from 'object' then
        raise exception 'panel_subscription_book_update_required' using errcode='23514';
      end if;
      if contract->'creationId' is distinct from to_jsonb(entry.key)
         or contract->'currency' is distinct from '"USD"'::jsonb
         or contract->'calendarPolicy' is distinct from '"last-day"'::jsonb
         or (contract - array['creationId','currency','anchorDate','intervalUnit','intervalCount','calendarPolicy',
             'cancelAt','trialUntil','pauses','terms','name','provider','notes','category','accountCreationId','priority','archivedAt']) <> '{}'::jsonb
         or jsonb_typeof(contract->'intervalCount') is distinct from 'number'
         or jsonb_typeof(contract->'intervalUnit') is distinct from 'string'
         or jsonb_typeof(contract->'terms') is distinct from 'array'
         or jsonb_typeof(contract->'pauses') is distinct from 'array'
         or jsonb_typeof(contract->'name') is distinct from 'string'
         or char_length(btrim(contract->>'name',trim_chars)) not between 1 and 100
         or btrim(contract->>'name',trim_chars) <> contract->>'name' then
        raise exception 'panel_subscription_book_update_required' using errcode='23514';
      end if;
      stride := (contract->>'intervalCount')::numeric;
      unit := contract->>'intervalUnit';
      if unit not in ('week','month','year') or trunc(stride) <> stride
         or stride < 1 or stride > (case unit when 'week' then 52 when 'month' then 12 else 10 end)
         or jsonb_array_length(contract->'terms') > 240
         or jsonb_array_length(contract->'pauses') > 240 then
        raise exception 'panel_subscription_book_update_required' using errcode='23514';
      end if;
      for item in select key,value from jsonb_each(contract) where key in ('provider','category','notes') loop
        if item.value <> 'null'::jsonb and (
           jsonb_typeof(item.value) is distinct from 'string'
           or char_length(btrim(item.value#>>'{}',trim_chars)) not between 1 and (case when item.key='notes' then 500 else 100 end)
           or btrim(item.value#>>'{}',trim_chars) <> item.value#>>'{}') then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
      end loop;
      if (contract ? 'accountCreationId' and contract->'accountCreationId' <> 'null'::jsonb
          and (jsonb_typeof(contract->'accountCreationId') is distinct from 'string' or contract->>'accountCreationId' !~ '^[a-f0-9]{32}$'))
         or (contract ? 'priority' and contract->'priority' not in ('"esencial"'::jsonb,'"opcional"'::jsonb)) then
        raise exception 'panel_subscription_book_update_required' using errcode='23514';
      end if;

      -- All dates must be literal Gregorian civil dates. Validate one time,
      -- then lexical YYYY-MM-DD ordering is unambiguous in the permitted range.
      for date_field in
        select contract->'anchorDate' as value, true as required
        union all select contract->'cancelAt', false
        union all select contract->'trialUntil', false
        union all select contract->'archivedAt', false
        union all select t.value->'effectiveFrom', true from jsonb_array_elements(contract->'terms') t
        union all select p.value->'from', true from jsonb_array_elements(contract->'pauses') p
        union all select p.value->'until', false from jsonb_array_elements(contract->'pauses') p
      loop
        if date_field.value is null or date_field.value='null'::jsonb then
          if date_field.required then
            raise exception 'panel_subscription_book_update_required' using errcode='23514';
          end if;
          continue;
        end if;
        literal := date_field.value#>>'{}';
        if jsonb_typeof(date_field.value) is distinct from 'string'
           or literal !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
           or literal < '1900-01-01' or literal > '9998-12-31' then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
        begin
          civil := literal::date;
        exception when invalid_datetime_format or datetime_field_overflow then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end;
        if to_char(civil,'YYYY-MM-DD') <> literal then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
      end loop;
      if (contract->>'cancelAt' is not null and contract->>'cancelAt' < contract->>'anchorDate')
         or (contract->>'trialUntil' is not null and contract->>'trialUntil' < contract->>'anchorDate')
         or (contract->>'archivedAt' is not null and
             (contract->>'cancelAt' is null or contract->>'archivedAt' < contract->>'cancelAt')) then
        raise exception 'panel_subscription_book_update_required' using errcode='23514';
      end if;

      previous_term := null;
      for term in select value from jsonb_array_elements(contract->'terms') loop
        if jsonb_typeof(term) is distinct from 'object' then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
        if (term - array['effectiveFrom','amountMinor']) <> '{}'::jsonb
           or not (term ? 'amountMinor')
           or jsonb_typeof(term->'amountMinor') not in ('number','null')
           or (previous_term is not null and term->>'effectiveFrom' <= previous_term) then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
        if jsonb_typeof(term->'amountMinor')='number' then
          stride := (term->>'amountMinor')::numeric;
          if stride < 0 or stride > 10000000000 or trunc(stride)<>stride then
            raise exception 'panel_subscription_book_update_required' using errcode='23514';
          end if;
        end if;
        previous_term := term->>'effectiveFrom';
      end loop;
      previous_end := null;
      period_open := false;
      for pause in select value from jsonb_array_elements(contract->'pauses') loop
        if jsonb_typeof(pause) is distinct from 'object' then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
        if (pause - array['from','until']) <> '{}'::jsonb
           or not (pause ? 'until')
           or period_open
           or (previous_end is not null and pause->>'from' < previous_end)
           or (pause->>'until' is not null and pause->>'until' <= pause->>'from') then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
        previous_end := pause->>'until';
        period_open := previous_end is null;
      end loop;
    end loop;
  end loop;

  if old_book is not null then
    for entry in select key,value from jsonb_each(old_book->'contracts') loop
      previous := entry.value;
      current_contract := new_book->'contracts'->entry.key;
      if current_contract is null
         or previous->'anchorDate' is distinct from current_contract->'anchorDate'
         or previous->'currency' is distinct from current_contract->'currency'
         or previous->'calendarPolicy' is distinct from current_contract->'calendarPolicy'
         or previous->'intervalUnit' is distinct from current_contract->'intervalUnit'
         or previous->'intervalCount' is distinct from current_contract->'intervalCount'
         or (previous->>'cancelAt' is not null and previous->'cancelAt' is distinct from current_contract->'cancelAt')
         or previous->>'trialUntil' is distinct from current_contract->>'trialUntil'
         or (previous->>'archivedAt' is not null and previous->'archivedAt' is distinct from current_contract->'archivedAt') then
        raise exception 'panel_subscription_book_update_required' using errcode='23514';
      end if;
      -- Old price and pause histories are exact prefixes. No retrospective
      -- price insertion, data removal or unreviewed alteration of evidence.
      for item in select value,ordinality from jsonb_array_elements(previous->'terms') with ordinality loop
        if item.value is distinct from (current_contract->'terms'->((item.ordinality-1)::integer)) then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
      end loop;
      for item in select value,ordinality from jsonb_array_elements(previous->'pauses') with ordinality loop
        if item.value is distinct from (current_contract->'pauses'->((item.ordinality-1)::integer)) then
          raise exception 'panel_subscription_book_update_required' using errcode='23514';
        end if;
      end loop;
    end loop;
  end if;
  return new;
end; $$;
revoke all on function panel_private.protect_subscription_book_on_write() from public, anon, authenticated;
create trigger protect_panel_subscription_book_before_write before insert or update of model
  on public.panel_state for each row execute function panel_private.protect_subscription_book_on_write();

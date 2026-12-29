-- Logs upcoming items marked "Log it by itself on the day": paydays, rent, regular payments.
-- Runs once a day inside the database, whether or not the site is open. Run after setup.sql.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- The time after this one. Must match nextTime() in js/upcoming.js.
create function private.next_time(d date, repeat text, day int) returns date
language sql immutable set search_path = '' as $$
  with m as (select pg_catalog.date_trunc('month', d)::date as first)
  select case repeat
    when 'weeks' then d + 14
    when 'twice' then case
      when d < first + 14 then first + 14
      when d < (first + interval '1 month')::date - 1 then (first + interval '1 month')::date - 1
      else (first + interval '1 month')::date + 14 end
    when 'month' then least((first + interval '1 month')::date + coalesce(day, extract(day from d)::int) - 1, (first + interval '2 months')::date - 1)
  end from m
$$;

-- Logs everything due up to a day, lowers the debts it pays, and moves each item to its next time.
-- Running it twice changes nothing the second time.
create function private.log_due(today date default (now() at time zone 'America/Vancouver')::date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  item record; due date; sum numeric; debt text; debt_name text; made int := 0;
begin
  for item in
    select owner, id, data from public.items
    where list = 'dates' and data ->> 'auto' = 'true' and data ->> 'date' ~ '^\d{4}-\d\d-\d\d$'
      and jsonb_typeof(data -> 'amount') = 'number' and data ->> 'date' <= today::text
    for update
  loop
    due := (item.data ->> 'date')::date;
    sum := coalesce((item.data ->> 'left')::numeric, (item.data ->> 'amount')::numeric);
    debt := item.data ->> 'debt';
    while due <= today loop
      select data ->> 'name' into debt_name from public.items where owner = item.owner and list = 'debts' and id = debt;
      insert into public.items (owner, list, id, data) values (item.owner, 'money', 'auto-' || item.id || '-' || due,
        jsonb_build_object('date', due::text, 'amount', sum, 'auto', true,
          'kind', case when item.data ->> 'income' = 'true' then 'in' when debt_name is not null then 'debt' else 'out' end,
          'note', case when debt_name is null then item.data ->> 'name' else 'Logged by itself' end)
        || case when debt_name is null then '{}'::jsonb else jsonb_build_object('debt', debt, 'name', debt_name) end)
      on conflict do nothing;
      if found then
        made := made + 1;
        update public.items set data = data || jsonb_build_object('owed', greatest(0, (data ->> 'owed')::numeric - sum)), updated_at = now()
          where owner = item.owner and list = 'debts' and id = debt and jsonb_typeof(data -> 'owed') = 'number';
      end if;
      due := private.next_time(due, item.data ->> 'repeat', (item.data ->> 'day')::int);
      sum := (item.data ->> 'amount')::numeric;
      exit when due is null;
    end loop;
    if due is null then
      delete from public.items where owner = item.owner and list = 'dates' and id = item.id;
    else
      update public.items set data = data || jsonb_build_object('date', due::text, 'left', null), updated_at = now()
        where owner = item.owner and list = 'dates' and id = item.id;
    end if;
  end loop;
  return made;
end $$;
revoke all on function private.next_time(date, text, int), private.log_due(date) from public, anon, authenticated;

-- Every day at 08:30 UTC, just after midnight in Vancouver.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('log-due', '30 8 * * *', 'select private.log_due()');

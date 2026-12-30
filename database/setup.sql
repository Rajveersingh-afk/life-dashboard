-- The one table behind the GitHub version of the dashboard. Run once, in the Supabase SQL editor.
-- Every row belongs to the person who saved it, and nobody else can read or change it.

create table public.items (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  list text not null check (list in ('debts', 'dates', 'activities', 'days', 'money', 'spending')),
  id text not null check (length(id) between 1 and 100),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, list, id),
  -- a month of bank lines is one row, so those may be bigger
  constraint items_data_check check (jsonb_typeof(data) = 'object' and pg_column_size(data) < case when list = 'spending' then 300000 else 20000 end)
);

-- Every change is stamped, so your other devices can tell with one small question that something is new.
create function public.stamp_item() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = clock_timestamp(); return new; end $$;
revoke all on function public.stamp_item() from public, anon, authenticated;
create trigger stamp before insert or update on public.items for each row execute function public.stamp_item();

-- Signed-out visitors get nothing at all.
revoke all on public.items from public, anon, authenticated;
grant select, insert, update, delete on public.items to authenticated;

-- Signed-in people reach only their own rows.
alter table public.items enable row level security;
create policy "only your own rows" on public.items for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- Changes some fields and leaves the rest, in one step, so two devices can't overwrite each other's ticks.
create function public.merge_item(p_list text, p_id text, p_data jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.items as i (list, id, data) values (p_list, p_id, p_data)
  on conflict (owner, list, id) do update set
    data = i.data || p_data || case when p_data ? 'done'
      then jsonb_build_object('done', coalesce(i.data -> 'done', '{}'::jsonb) || (p_data -> 'done')) else '{}'::jsonb end,
    updated_at = now();
$$;
revoke all on function public.merge_item(text, text, jsonb) from public, anon;
grant execute on function public.merge_item(text, text, jsonb) to authenticated;

-- Onedesk cloud sync and premium: run this once in your Supabase project's SQL editor.
-- It is safe to run again.
--
-- Every task, note, history entry and the synced settings live as one row each.
-- Rows are never deleted: a permanent delete becomes deleted = true, so every
-- device hears about it. Row-level security keeps each user to their own rows.

create table if not exists public.daybook_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('task', 'note', 'activity', 'settings', 'secret')),
  id text not null,
  data jsonb,
  modified_at timestamptz not null,          -- when the row last changed on a device (last writer wins)
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(), -- what devices pull by
  primary key (user_id, kind, id)
);

create index if not exists daybook_records_pull on public.daybook_records (user_id, server_updated_at);

alter table public.daybook_records enable row level security;

-- Newer Supabase projects no longer give API roles access to new tables by
-- default. Signed-in users get exactly what sync needs; the policies below still
-- limit them to their own rows. Signed-out visitors get nothing.
revoke all on public.daybook_records from anon;
grant select, insert, update on public.daybook_records to authenticated;

drop policy if exists "own rows: read" on public.daybook_records;
create policy "own rows: read" on public.daybook_records
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "own rows: add" on public.daybook_records;
create policy "own rows: add" on public.daybook_records
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "own rows: change" on public.daybook_records;
create policy "own rows: change" on public.daybook_records
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Every write gets a fresh server time, so devices can ask for "everything since".
create or replace function public.daybook_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists daybook_touch on public.daybook_records;
create trigger daybook_touch before insert or update on public.daybook_records
  for each row execute function public.daybook_touch();

-- Push a batch of rows. A row only replaces one that is older; the function
-- returns the cloud's copy of every row it refused, so the device can merge it.
create or replace function public.daybook_push(rows jsonb)
returns setof public.daybook_records
language sql security invoker set search_path = '' as $$
  with incoming as (
    select * from jsonb_to_recordset(rows)
      as x(kind text, id text, data jsonb, modified_at timestamptz, deleted boolean)
  ),
  written as (
    insert into public.daybook_records (user_id, kind, id, data, modified_at, deleted)
    select auth.uid(), kind, id, data, modified_at, coalesce(deleted, false) from incoming
    on conflict (user_id, kind, id) do update
      set data = excluded.data, modified_at = excluded.modified_at, deleted = excluded.deleted
      where public.daybook_records.modified_at < excluded.modified_at
    returning 1
  )
  -- This reads the table as it was before the insert, which is what we want:
  -- the rows that were already newer than what this device sent.
  select r.* from public.daybook_records r
  join incoming i on r.kind = i.kind and r.id = i.id
  where r.user_id = auth.uid() and r.modified_at > i.modified_at;
$$;

revoke all on function public.daybook_push(jsonb) from public, anon;
grant execute on function public.daybook_push(jsonb) to authenticated;

-- Live updates: devices that are open hear about changes straight away.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daybook_records'
  ) then
    alter publication supabase_realtime add table public.daybook_records;
  end if;
end;
$$;

-- Documents files (Onedesk 1.10.1 and later). Each account keeps its files in a private bucket,
-- in a folder named by its user id; nobody else can read or change them. Up to 25 MB a file.
insert into storage.buckets (id, name, public, file_size_limit)
values ('onedesk-files', 'onedesk-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists "own files: read" on storage.objects;
create policy "own files: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own files: add" on storage.objects;
create policy "own files: add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own files: change" on storage.objects;
create policy "own files: change" on storage.objects
  for update to authenticated
  using (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own files: delete" on storage.objects;
create policy "own files: delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Passwords (Onedesk 1.11.0 and later) sync as kind 'secret'. Only scrambled text reaches the cloud: the logins
-- are sealed on the device with a key that only the master password (or the recovery key) opens.
alter table public.daybook_records drop constraint if exists daybook_records_kind_check;
alter table public.daybook_records add constraint daybook_records_kind_check
  check (kind in ('task', 'note', 'activity', 'settings', 'secret'));

-- ───────────────────────────────────────────────────────────────────────────────
-- Premium (Onedesk 1.31.0 and later): Meetings, Tickets and the Excel features need premium. Premium comes from a
-- Razorpay subscription (supabase/functions/premium, razorpay-webhook) or is given by the super admin.
-- Devices can only read these tables; payments are recorded by the server functions, which use the service key.

-- The one super admin: always premium, sets the prices and gives or removes premium. Make yourself the admin once,
-- in the SQL editor, with your own email (see supabase/PREMIUM.md):
--   insert into public.onedesk_admins (user_id) select id from auth.users where email = 'you@example.com';
create table if not exists public.onedesk_admins (
  only_one boolean primary key default true check (only_one), -- a second row can't be added: there is one admin
  user_id uuid not null unique references auth.users (id) on delete cascade
);
alter table public.onedesk_admins enable row level security;
revoke all on public.onedesk_admins from anon, authenticated;

create or replace function public.onedesk_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.onedesk_admins where user_id = (select auth.uid()));
$$;
revoke all on function public.onedesk_is_admin() from public, anon;
grant execute on function public.onedesk_is_admin() to authenticated;

-- The prices, in paise (9900 = ₹99). The admin changes them in the app (Admin page); a new price applies to new
-- subscriptions, while people already subscribed keep theirs.
create table if not exists public.onedesk_plans (
  id text primary key check (id in ('monthly', 'yearly')),
  name text not null,
  amount integer not null check (amount >= 100),
  currency text not null default 'INR',
  active boolean not null default true,
  razorpay_plan_id text,        -- the Razorpay plan made for this price (by the premium function)
  razorpay_plan_amount integer, -- the price that plan was made for: a new price makes a new plan
  updated_at timestamptz not null default now()
);
insert into public.onedesk_plans (id, name, amount) values ('monthly', 'Monthly', 9900), ('yearly', 'Yearly', 99900)
on conflict (id) do nothing;
alter table public.onedesk_plans enable row level security;
revoke all on public.onedesk_plans from anon, authenticated;
grant select on public.onedesk_plans to authenticated;
grant update (name, amount, active, updated_at) on public.onedesk_plans to authenticated;

drop policy if exists "plans: everyone reads" on public.onedesk_plans;
create policy "plans: everyone reads" on public.onedesk_plans for select to authenticated using (true);
drop policy if exists "plans: admin changes" on public.onedesk_plans;
create policy "plans: admin changes" on public.onedesk_plans
  for update to authenticated using ((select public.onedesk_is_admin())) with check ((select public.onedesk_is_admin()));

-- Who has premium. status: pending (checkout started), active (paid), cancelling (paid until current_end, won't
-- renew), granted (given by the admin, until current_end or for good), ended.
create table if not exists public.onedesk_premium (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'cancelling', 'granted', 'ended')),
  plan text,
  current_end timestamptz,
  razorpay_subscription_id text unique,
  updated_at timestamptz not null default now()
);
alter table public.onedesk_premium enable row level security;
revoke all on public.onedesk_premium from anon, authenticated;
grant select on public.onedesk_premium to authenticated;

drop policy if exists "premium: own row" on public.onedesk_premium;
create policy "premium: own row" on public.onedesk_premium
  for select to authenticated using (user_id = (select auth.uid()) or (select public.onedesk_is_admin()));

-- What a device asks: am I premium, am I the admin, and the details for Settings.
create or replace function public.onedesk_my_premium() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'admin', public.onedesk_is_admin(),
    'premium', public.onedesk_is_admin() or coalesce(
      p.status in ('active', 'cancelling', 'granted') and (p.current_end is null or p.current_end > now()), false),
    'status', p.status,
    'plan', p.plan,
    'current_end', p.current_end
  )
  from (select 1) one
  left join public.onedesk_premium p on p.user_id = (select auth.uid());
$$;
revoke all on function public.onedesk_my_premium() from public, anon;
grant execute on function public.onedesk_my_premium() to authenticated;

-- Admin: every account with its premium status.
create or replace function public.onedesk_admin_accounts() returns table (
  user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, status text, plan text, current_end timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.onedesk_is_admin() then raise exception 'Only the admin can see the accounts.'; end if;
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, p.status, p.plan, p.current_end
    from auth.users u left join public.onedesk_premium p on p.user_id = u.id
    order by u.created_at desc;
end;
$$;
revoke all on function public.onedesk_admin_accounts() from public, anon;
grant execute on function public.onedesk_admin_accounts() to authenticated;

-- Admin: give premium (until a date, or for good when it is null) or take it away. A paid subscription is left to
-- Razorpay: taking premium away from a payer ends it here, but the admin should cancel it in Razorpay too.
create or replace function public.onedesk_admin_set_premium(target uuid, give boolean, until timestamptz default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.onedesk_is_admin() then raise exception 'Only the admin can change premium.'; end if;
  if give then
    insert into public.onedesk_premium (user_id, status, plan, current_end, updated_at)
    values (target, 'granted', 'granted', until, now())
    on conflict (user_id) do update set status = 'granted', plan = 'granted', current_end = until, updated_at = now();
  else
    update public.onedesk_premium set status = 'ended', current_end = now(), updated_at = now() where user_id = target;
  end if;
end;
$$;
revoke all on function public.onedesk_admin_set_premium(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.onedesk_admin_set_premium(uuid, boolean, timestamptz) to authenticated;

-- The premium and razorpay-webhook server functions use the service role. Newer Supabase projects don't give it
-- access to new tables by default, so without these the payment step says "This plan is not offered right now".
grant select, insert, update, delete on public.onedesk_plans to service_role;
grant select, insert, update, delete on public.onedesk_premium to service_role;
grant select on public.onedesk_admins to service_role;

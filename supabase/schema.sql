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

-- ───────────────────────────────────────────────────────────────────────────────
-- Admin, part 2 (Onedesk 1.30.16 and later): settings (free trial, which features need Premium), coupons,
-- announcements, payments, devices and the admin's activity log. Safe to run again.

-- Small helpers: the admin's activity log, and "is this account blocked".
create table if not exists public.onedesk_admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null,
  target_email text,
  details jsonb
);
alter table public.onedesk_admin_log enable row level security;
revoke all on public.onedesk_admin_log from anon, authenticated;
grant select, insert on public.onedesk_admin_log to service_role;

create or replace function public.onedesk_log(p_action text, p_target uuid, p_details jsonb default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.onedesk_admin_log (action, target_email, details)
  values (p_action, (select email::text from auth.users where id = p_target), p_details);
$$;
revoke all on function public.onedesk_log(text, uuid, jsonb) from public, anon, authenticated;

-- One row of settings: the free trial for new accounts (0 = none) and which features need Premium.
create table if not exists public.onedesk_settings (
  only_one boolean primary key default true check (only_one),
  trial_days integer not null default 0 check (trial_days between 0 and 365),
  premium_features text[] not null default array['meetings', 'tickets', 'excel']
);
insert into public.onedesk_settings (only_one) values (true) on conflict do nothing;
alter table public.onedesk_settings enable row level security;
revoke all on public.onedesk_settings from anon, authenticated;
grant select on public.onedesk_settings to service_role;

-- Premium rows remember when a paid subscription started and ended (for the Overview), and a coupon used.
alter table public.onedesk_premium add column if not exists started_at timestamptz;
alter table public.onedesk_premium add column if not exists ended_at timestamptz;
alter table public.onedesk_premium add column if not exists coupon text;

create or replace function public.onedesk_premium_dates() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') and new.started_at is null then
    new.started_at := now();
  end if;
  if new.status = 'ended' and (tg_op = 'INSERT' or old.status is distinct from 'ended') then
    new.ended_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists onedesk_premium_dates on public.onedesk_premium;
create trigger onedesk_premium_dates before insert or update on public.onedesk_premium
  for each row execute function public.onedesk_premium_dates();

-- Payments, as Razorpay reports them (the webhook writes them; the admin's refunds update them). Kept when an
-- account is deleted, as payment records.
create table if not exists public.onedesk_payments (
  id text primary key,                 -- Razorpay payment id
  user_id uuid references auth.users (id) on delete set null,
  email text,
  subscription_id text,
  amount integer not null,             -- paise
  refunded integer not null default 0, -- paise
  status text not null,                -- captured, failed, refunded, …
  method text,
  created_at timestamptz not null default now()
);
create index if not exists onedesk_payments_user on public.onedesk_payments (user_id, created_at desc);
alter table public.onedesk_payments enable row level security;
revoke all on public.onedesk_payments from anon, authenticated;
grant select, insert, update, delete on public.onedesk_payments to service_role;

-- Razorpay plans made for each price (a coupon's price gets its own plan).
create table if not exists public.onedesk_rzp_plans (
  period text not null,
  amount integer not null,
  plan_id text not null,
  primary key (period, amount)
);
alter table public.onedesk_rzp_plans enable row level security;
revoke all on public.onedesk_rzp_plans from anon, authenticated;
grant select, insert, update, delete on public.onedesk_rzp_plans to service_role;

-- Coupons: 'percent' off a subscription (for as long as it lasts), or 'months' of free Premium.
create table if not exists public.onedesk_coupons (
  code text primary key check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  kind text not null check (kind in ('percent', 'months')),
  value integer not null check (value > 0),
  plans text[] not null default array['monthly', 'yearly'], -- for 'percent': which plans it works on
  max_uses integer,                                         -- null: no limit
  used integer not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value between 1 and 90)
);
create table if not exists public.onedesk_coupon_uses (
  code text not null references public.onedesk_coupons (code) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (code, user_id)
);
alter table public.onedesk_coupons enable row level security;
alter table public.onedesk_coupon_uses enable row level security;
revoke all on public.onedesk_coupons, public.onedesk_coupon_uses from anon, authenticated;
grant select, insert, update, delete on public.onedesk_coupons, public.onedesk_coupon_uses to service_role;

-- Announcements shown at the top of Onedesk, to everyone, free accounts or Premium accounts.
create table if not exists public.onedesk_announcements (
  id bigint generated always as identity primary key,
  message text not null check (length(message) between 1 and 400),
  link text,
  audience text not null default 'all' check (audience in ('all', 'free', 'premium')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.onedesk_announcements enable row level security;
revoke all on public.onedesk_announcements from anon, authenticated;

-- Which kinds of device each account uses, and when last seen. No content, no device names.
create table if not exists public.onedesk_devices (
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('web', 'electron', 'android', 'ios', 'excel')),
  app_version text,
  last_seen timestamptz not null default now(),
  primary key (user_id, platform)
);
alter table public.onedesk_devices enable row level security;
revoke all on public.onedesk_devices from anon, authenticated;

create or replace function public.onedesk_touch_device(p_platform text, p_version text) returns void
language sql security definer set search_path = '' as $$
  insert into public.onedesk_devices (user_id, platform, app_version, last_seen)
  values ((select auth.uid()), p_platform, left(p_version, 20), now())
  on conflict (user_id, platform) do update set app_version = excluded.app_version, last_seen = now();
$$;
revoke all on function public.onedesk_touch_device(text, text) from public, anon;
grant execute on function public.onedesk_touch_device(text, text) to authenticated;

-- Plans: log price changes.
create or replace function public.onedesk_plans_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.amount is distinct from old.amount or new.active is distinct from old.active then
    insert into public.onedesk_admin_log (action, details)
    values ('Price changed', jsonb_build_object('plan', new.id, 'from', old.amount, 'to', new.amount, 'on_sale', new.active));
  end if;
  return new;
end;
$$;
drop trigger if exists onedesk_plans_log on public.onedesk_plans;
create trigger onedesk_plans_log after update on public.onedesk_plans for each row execute function public.onedesk_plans_log();

-- What a device asks, now with the trial, which features need Premium and whether the account is blocked.
create or replace function public.onedesk_my_premium() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  admin boolean := public.onedesk_is_admin();
  s public.onedesk_settings;
  p public.onedesk_premium;
  u auth.users;
  paid boolean;
  trial_end timestamptz;
begin
  select * into s from public.onedesk_settings limit 1;
  select * into p from public.onedesk_premium where user_id = me;
  select * into u from auth.users where id = me;
  paid := coalesce(p.status in ('active', 'cancelling', 'granted') and (p.current_end is null or p.current_end > now()), false);
  if not paid and not admin and coalesce(s.trial_days, 0) > 0 and (p.user_id is null or p.status = 'pending') then
    trial_end := u.created_at + make_interval(days => s.trial_days);
    if trial_end <= now() then trial_end := null; end if;
  end if;
  return jsonb_build_object(
    'admin', admin,
    'premium', admin or paid or trial_end is not null,
    'status', case when trial_end is not null then 'trial' else p.status end,
    'plan', p.plan,
    'current_end', coalesce(trial_end, p.current_end),
    'locked', to_jsonb(coalesce(s.premium_features, array['meetings', 'tickets', 'excel'])),
    'blocked', coalesce(u.banned_until > now(), false)
  );
end;
$$;
revoke all on function public.onedesk_my_premium() from public, anon;
grant execute on function public.onedesk_my_premium() to authenticated;

-- Announcements for this account.
create or replace function public.onedesk_my_announcements() returns table (id bigint, message text, link text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.message, a.link from public.onedesk_announcements a
  where a.active and (a.audience = 'all' or a.audience = case when (public.onedesk_my_premium() ->> 'premium')::boolean then 'premium' else 'free' end)
  order by a.created_at desc limit 3;
$$;
revoke all on function public.onedesk_my_announcements() from public, anon;
grant execute on function public.onedesk_my_announcements() to authenticated;

-- A coupon, checked: what it gives this account, or why not.
create or replace function public.onedesk_check_coupon(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.onedesk_coupons;
begin
  select * into c from public.onedesk_coupons where code = upper(trim(p_code));
  if c.code is null or not c.active then raise exception 'This code doesn''t exist.'; end if;
  if c.expires_at is not null and c.expires_at < now() then raise exception 'This code has expired.'; end if;
  if c.max_uses is not null and c.used >= c.max_uses then raise exception 'This code has been used up.'; end if;
  if exists (select 1 from public.onedesk_coupon_uses where code = c.code and user_id = (select auth.uid())) then
    raise exception 'You have already used this code.';
  end if;
  return jsonb_build_object('code', c.code, 'kind', c.kind, 'value', c.value, 'plans', to_jsonb(c.plans));
end;
$$;
revoke all on function public.onedesk_check_coupon(text) from public, anon;
grant execute on function public.onedesk_check_coupon(text) to authenticated;

-- A free-months coupon: Premium for that many months (added to Premium already given).
create or replace function public.onedesk_redeem_coupon(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c jsonb := public.onedesk_check_coupon(p_code);
  me uuid := (select auth.uid());
  p public.onedesk_premium;
  base timestamptz;
  until timestamptz;
begin
  if c ->> 'kind' <> 'months' then raise exception 'This code is a discount: choose a plan and continue to payment.'; end if;
  select * into p from public.onedesk_premium where user_id = me;
  if p.status in ('active', 'cancelling') and (p.current_end is null or p.current_end > now()) then
    raise exception 'This account already pays for Premium.';
  end if;
  base := case when p.status = 'granted' and p.current_end > now() then p.current_end else now() end;
  if p.status = 'granted' and p.current_end is null then raise exception 'This account already has Premium for good.'; end if;
  until := base + make_interval(months => (c ->> 'value')::int);
  insert into public.onedesk_premium (user_id, status, plan, current_end, coupon, updated_at)
  values (me, 'granted', 'coupon', until, c ->> 'code', now())
  on conflict (user_id) do update set status = 'granted', plan = 'coupon', current_end = until, coupon = c ->> 'code', updated_at = now();
  insert into public.onedesk_coupon_uses (code, user_id) values (c ->> 'code', me);
  update public.onedesk_coupons set used = used + 1 where code = c ->> 'code';
  perform public.onedesk_log('Coupon used', me, jsonb_build_object('code', c ->> 'code', 'until', until));
  return jsonb_build_object('until', until);
end;
$$;
revoke all on function public.onedesk_redeem_coupon(text) from public, anon;
grant execute on function public.onedesk_redeem_coupon(text) to authenticated;

-- ── Admin-only ─────────────────────────────────────────────────────────────────

create or replace function public.onedesk_admin_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.onedesk_is_admin() then raise exception 'Only the admin can do this.'; end if;
end;
$$;
revoke all on function public.onedesk_admin_only() from public, anon, authenticated;

-- Every account, with its plan and whether it is blocked (replaces the earlier version: its columns changed).
drop function if exists public.onedesk_admin_accounts();
create function public.onedesk_admin_accounts() returns table (
  user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, status text, plan text,
  current_end timestamptz, blocked boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, p.status, p.plan, p.current_end, coalesce(u.banned_until > now(), false)
    from auth.users u left join public.onedesk_premium p on p.user_id = u.id
    order by u.created_at desc;
end;
$$;
revoke all on function public.onedesk_admin_accounts() from public, anon;
grant execute on function public.onedesk_admin_accounts() to authenticated;

-- Give or remove Premium, now logged.
create or replace function public.onedesk_admin_set_premium(target uuid, give boolean, until timestamptz default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  if give then
    insert into public.onedesk_premium (user_id, status, plan, current_end, updated_at)
    values (target, 'granted', 'granted', until, now())
    on conflict (user_id) do update set status = 'granted', plan = 'granted', current_end = until, updated_at = now();
    perform public.onedesk_log('Premium given', target, jsonb_build_object('until', until));
  else
    update public.onedesk_premium set status = 'ended', current_end = now(), updated_at = now() where user_id = target;
    perform public.onedesk_log('Premium removed', target, null);
  end if;
end;
$$;

-- One account in detail: counts of what it keeps (never the content), files, devices, Premium and payments.
create or replace function public.onedesk_admin_account(target uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  return (
    select jsonb_build_object(
      'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at, 'is_me', target = (select auth.uid()),
      'blocked', coalesce(u.banned_until > now(), false),
      'items', coalesce((select jsonb_object_agg(kind, n) from (
        select kind, count(*) n from public.daybook_records where user_id = target and not deleted and kind <> 'settings' group by kind) k), '{}'::jsonb),
      'files', (select jsonb_build_object('count', count(*), 'bytes', coalesce(sum((metadata ->> 'size')::bigint), 0))
        from storage.objects where bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = target::text),
      -- Devices: what Onedesk reports (1.30.16 and later), and before that, the sign-ins Supabase keeps.
      'devices', coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'version', version, 'last_seen', last_seen) order by last_seen desc)
        from (
          select platform, (array_agg(version order by version is null, last_seen desc))[1] version, max(last_seen) last_seen
          from (
            select platform, app_version version, last_seen from public.onedesk_devices where user_id = target
            union all
            select case
                     when s.ua ilike '%electron%' then 'electron'
                     when s.ua ilike '%android%' then 'android'
                     when s.ua ~* 'iphone|ipad' then 'ios'
                     else 'web' end,
                   null, s.seen
            from (select to_jsonb(x) ->> 'user_agent' ua,
                         coalesce((to_jsonb(x) ->> 'refreshed_at')::timestamptz, (to_jsonb(x) ->> 'updated_at')::timestamptz, (to_jsonb(x) ->> 'created_at')::timestamptz) seen
                  from auth.sessions x where x.user_id = target) s
            where s.ua is not null
          ) d group by platform
        ) g), '[]'::jsonb),
      'premium', (select to_jsonb(p) - 'user_id' from public.onedesk_premium p where p.user_id = target),
      'payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from public.onedesk_payments x where x.user_id = target), '[]'::jsonb),
      'coupons', coalesce((select jsonb_agg(code) from public.onedesk_coupon_uses where user_id = target), '[]'::jsonb)
    )
    from auth.users u where u.id = target
  );
end;
$$;
revoke all on function public.onedesk_admin_account(uuid) from public, anon;
grant execute on function public.onedesk_admin_account(uuid) to authenticated;

-- The Overview: paying accounts, income, new and ended subscriptions.
create or replace function public.onedesk_admin_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare month_start timestamptz := date_trunc('month', now()); last_start timestamptz := date_trunc('month', now()) - interval '1 month';
begin
  perform public.onedesk_admin_only();
  return jsonb_build_object(
    'accounts', (select count(*) from auth.users),
    'new_accounts_month', (select count(*) from auth.users where created_at >= month_start),
    'paying', (select count(*) from public.onedesk_premium where status in ('active', 'cancelling') and (current_end is null or current_end > now())),
    'paying_monthly', (select count(*) from public.onedesk_premium where status in ('active', 'cancelling') and plan = 'monthly' and (current_end is null or current_end > now())),
    'paying_yearly', (select count(*) from public.onedesk_premium where status in ('active', 'cancelling') and plan = 'yearly' and (current_end is null or current_end > now())),
    'stopping', (select count(*) from public.onedesk_premium where status = 'cancelling' and current_end > now()),
    'given', (select count(*) from public.onedesk_premium where status = 'granted' and (current_end is null or current_end > now())),
    'income_month', (select coalesce(sum(amount - refunded), 0) from public.onedesk_payments where status in ('captured', 'refunded') and created_at >= month_start),
    'income_last_month', (select coalesce(sum(amount - refunded), 0) from public.onedesk_payments where status in ('captured', 'refunded') and created_at >= last_start and created_at < month_start),
    'income_total', (select coalesce(sum(amount - refunded), 0) from public.onedesk_payments where status in ('captured', 'refunded')),
    'failed_month', (select count(*) from public.onedesk_payments where status = 'failed' and created_at >= month_start),
    'new_subs_month', (select count(*) from public.onedesk_premium where started_at >= month_start),
    'ended_subs_month', (select count(*) from public.onedesk_premium where ended_at >= month_start and plan in ('monthly', 'yearly'))
  );
end;
$$;
revoke all on function public.onedesk_admin_summary() from public, anon;
grant execute on function public.onedesk_admin_summary() to authenticated;

-- Settings, coupons, announcements and the log, for the admin.
create or replace function public.onedesk_admin_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'only_one' from public.onedesk_settings s limit 1),
    'coupons', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at desc) from public.onedesk_coupons c), '[]'::jsonb),
    'announcements', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from public.onedesk_announcements a), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.onedesk_admin_settings() from public, anon;
grant execute on function public.onedesk_admin_settings() to authenticated;

create or replace function public.onedesk_admin_save_settings(p_trial_days integer, p_premium_features text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  if exists (select 1 from unnest(p_premium_features) f where f not in ('meetings', 'tickets', 'excel')) then
    raise exception 'Unknown feature.';
  end if;
  update public.onedesk_settings set trial_days = p_trial_days, premium_features = p_premium_features where only_one;
  insert into public.onedesk_admin_log (action, details)
  values ('Offers changed', jsonb_build_object('trial_days', p_trial_days, 'premium_features', p_premium_features));
end;
$$;
revoke all on function public.onedesk_admin_save_settings(integer, text[]) from public, anon;
grant execute on function public.onedesk_admin_save_settings(integer, text[]) to authenticated;

create or replace function public.onedesk_admin_save_coupon(p_code text, p_kind text, p_value integer, p_plans text[],
  p_max_uses integer, p_expires_at timestamptz, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  insert into public.onedesk_coupons (code, kind, value, plans, max_uses, expires_at, active)
  values (upper(trim(p_code)), p_kind, p_value, p_plans, p_max_uses, p_expires_at, p_active)
  on conflict (code) do update set kind = excluded.kind, value = excluded.value, plans = excluded.plans,
    max_uses = excluded.max_uses, expires_at = excluded.expires_at, active = excluded.active;
  insert into public.onedesk_admin_log (action, details)
  values ('Coupon saved', jsonb_build_object('code', upper(trim(p_code)), 'kind', p_kind, 'value', p_value, 'active', p_active));
end;
$$;
revoke all on function public.onedesk_admin_save_coupon(text, text, integer, text[], integer, timestamptz, boolean) from public, anon;
grant execute on function public.onedesk_admin_save_coupon(text, text, integer, text[], integer, timestamptz, boolean) to authenticated;

create or replace function public.onedesk_admin_delete_coupon(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  delete from public.onedesk_coupons where code = p_code;
  insert into public.onedesk_admin_log (action, details) values ('Coupon deleted', jsonb_build_object('code', p_code));
end;
$$;
revoke all on function public.onedesk_admin_delete_coupon(text) from public, anon;
grant execute on function public.onedesk_admin_delete_coupon(text) to authenticated;

create or replace function public.onedesk_admin_save_announcement(p_id bigint, p_message text, p_link text, p_audience text, p_active boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  if p_id is null then
    insert into public.onedesk_announcements (message, link, audience, active) values (trim(p_message), nullif(trim(p_link), ''), p_audience, p_active);
  else
    update public.onedesk_announcements set message = trim(p_message), link = nullif(trim(p_link), ''), audience = p_audience, active = p_active where id = p_id;
  end if;
  insert into public.onedesk_admin_log (action, details)
  values (case when p_id is null then 'Announcement added' else 'Announcement changed' end, jsonb_build_object('message', left(p_message, 80), 'audience', p_audience, 'active', p_active));
end;
$$;
revoke all on function public.onedesk_admin_save_announcement(bigint, text, text, text, boolean) from public, anon;
grant execute on function public.onedesk_admin_save_announcement(bigint, text, text, text, boolean) to authenticated;

create or replace function public.onedesk_admin_delete_announcement(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  delete from public.onedesk_announcements where id = p_id;
  insert into public.onedesk_admin_log (action, details) values ('Announcement deleted', jsonb_build_object('id', p_id));
end;
$$;
revoke all on function public.onedesk_admin_delete_announcement(bigint) from public, anon;
grant execute on function public.onedesk_admin_delete_announcement(bigint) to authenticated;

create or replace function public.onedesk_admin_activity() returns setof public.onedesk_admin_log
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  return query select * from public.onedesk_admin_log order by at desc limit 200;
end;
$$;
revoke all on function public.onedesk_admin_activity() from public, anon;
grant execute on function public.onedesk_admin_activity() to authenticated;


-- Onedesk 1.30.16: a blocked account is shut out at once, not when its sign-in runs out.
create or replace function public.onedesk_is_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select banned_until > now() from auth.users where id = (select auth.uid())), false);
$$;
revoke all on function public.onedesk_is_blocked() from public, anon;
grant execute on function public.onedesk_is_blocked() to authenticated;

drop policy if exists "blocked accounts: nothing" on public.daybook_records;
create policy "blocked accounts: nothing" on public.daybook_records as restrictive for all to authenticated
  using (not public.onedesk_is_blocked()) with check (not public.onedesk_is_blocked());

drop policy if exists "blocked accounts: no files" on storage.objects;
create policy "blocked accounts: no files" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'onedesk-files' or not public.onedesk_is_blocked())
  with check (bucket_id <> 'onedesk-files' or not public.onedesk_is_blocked());

-- Ends every sign-in of an account (the admin function calls it when blocking).
create or replace function public.onedesk_end_sessions(target uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = target;
$$;
revoke all on function public.onedesk_end_sessions(uuid) from public, anon, authenticated;
grant execute on function public.onedesk_end_sessions(uuid) to service_role;

-- ───────────────────────────────────────────────────────────────────────────────
-- Admin, part 3 (Onedesk 1.30.17 and later): any button in Onedesk can need Premium. The admin picks them in the
-- app; each is kept as "page::label" (for example "notes::Share"). Safe to run again.
alter table public.onedesk_settings add column if not exists premium_buttons text[] not null default '{}';

create or replace function public.onedesk_my_premium() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  admin boolean := public.onedesk_is_admin();
  s public.onedesk_settings;
  p public.onedesk_premium;
  u auth.users;
  paid boolean;
  trial_end timestamptz;
begin
  select * into s from public.onedesk_settings limit 1;
  select * into p from public.onedesk_premium where user_id = me;
  select * into u from auth.users where id = me;
  paid := coalesce(p.status in ('active', 'cancelling', 'granted') and (p.current_end is null or p.current_end > now()), false);
  if not paid and not admin and coalesce(s.trial_days, 0) > 0 and (p.user_id is null or p.status = 'pending') then
    trial_end := u.created_at + make_interval(days => s.trial_days);
    if trial_end <= now() then trial_end := null; end if;
  end if;
  return jsonb_build_object(
    'admin', admin,
    'premium', admin or paid or trial_end is not null,
    'status', case when trial_end is not null then 'trial' else p.status end,
    'plan', p.plan,
    'current_end', coalesce(trial_end, p.current_end),
    'locked', to_jsonb(coalesce(s.premium_features, array['meetings', 'tickets', 'excel'])),
    'locked_buttons', to_jsonb(coalesce(s.premium_buttons, '{}'::text[])),
    'blocked', coalesce(u.banned_until > now(), false)
  );
end;
$$;
revoke all on function public.onedesk_my_premium() from public, anon;
grant execute on function public.onedesk_my_premium() to authenticated;

-- Lock or unlock one button.
create or replace function public.onedesk_admin_lock_button(p_button text, p_lock boolean) returns text[]
language plpgsql security definer set search_path = '' as $$
declare result text[];
begin
  perform public.onedesk_admin_only();
  if p_button !~ '^[a-z-]+::.{1,80}$' then raise exception 'Not a button.'; end if;
  update public.onedesk_settings
     set premium_buttons = case when p_lock then array(select distinct unnest(premium_buttons || p_button))
                                else array_remove(premium_buttons, p_button) end
   where only_one
  returning premium_buttons into result;
  insert into public.onedesk_admin_log (action, details)
  values (case when p_lock then 'Button needs Premium' else 'Button made free' end, jsonb_build_object('button', p_button));
  return result;
end;
$$;
revoke all on function public.onedesk_admin_lock_button(text, boolean) from public, anon;
grant execute on function public.onedesk_admin_lock_button(text, boolean) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────────
-- Admin, part 4 (Onedesk 1.30.19 and later): pay once. A month or a year of Premium paid with one ordinary Razorpay
-- payment, no auto-renew (status 'paid'); paying again adds the time on. The admin chooses which ways to pay are
-- offered. Safe to run again.
alter table public.onedesk_premium drop constraint if exists onedesk_premium_status_check;
alter table public.onedesk_premium add constraint onedesk_premium_status_check
  check (status in ('pending', 'active', 'cancelling', 'granted', 'ended', 'paid'));

alter table public.onedesk_settings add column if not exists payment_modes text[] not null default array['once', 'subscription'];

-- One-time orders, made when someone chooses Pay once; 'paid' once Razorpay confirms the payment.
create table if not exists public.onedesk_orders (
  id text primary key,                 -- Razorpay order id
  user_id uuid references auth.users (id) on delete set null,
  plan text not null check (plan in ('monthly', 'yearly')),
  amount integer not null,
  coupon text,
  status text not null default 'created' check (status in ('created', 'paid')),
  payment_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists onedesk_orders_user on public.onedesk_orders (user_id, created_at desc);
alter table public.onedesk_orders enable row level security;
revoke all on public.onedesk_orders from anon, authenticated;
grant select, insert, update, delete on public.onedesk_orders to service_role;

-- A paid order turns Premium on (or adds its time on). Runs once per order, however often it is called; the
-- server functions call it after checking Razorpay's signature. Returns the new end, or null if already done.
create or replace function public.onedesk_order_paid(p_order text, p_payment text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  o public.onedesk_orders;
  p public.onedesk_premium;
  base timestamptz;
  until timestamptz;
begin
  update public.onedesk_orders set status = 'paid', payment_id = p_payment, paid_at = now()
   where id = p_order and status = 'created'
  returning * into o;
  if o.id is null or o.user_id is null then return null; end if;
  select * into p from public.onedesk_premium where user_id = o.user_id;
  -- Time already paid for, or given, counts on.
  base := case when p.status in ('paid', 'granted', 'cancelling') and p.current_end > now() then p.current_end else now() end;
  until := base + case when o.plan = 'yearly' then interval '1 year' else interval '1 month' end;
  insert into public.onedesk_premium (user_id, status, plan, current_end, coupon, razorpay_subscription_id, updated_at)
  values (o.user_id, 'paid', o.plan, until, o.coupon, null, now())
  on conflict (user_id) do update
    set status = case when public.onedesk_premium.status = 'granted' and public.onedesk_premium.current_end is null then 'granted' else 'paid' end,
        plan = case when public.onedesk_premium.status = 'granted' and public.onedesk_premium.current_end is null then public.onedesk_premium.plan else o.plan end,
        current_end = case when public.onedesk_premium.status = 'granted' and public.onedesk_premium.current_end is null then null else until end,
        coupon = coalesce(o.coupon, public.onedesk_premium.coupon),
        razorpay_subscription_id = null, -- a stopped subscription's last 'cancelled' event must not end the time paid for here
        updated_at = now();
  if o.coupon is not null then
    insert into public.onedesk_coupon_uses (code, user_id) values (o.coupon, o.user_id) on conflict do nothing;
    if found then update public.onedesk_coupons set used = used + 1 where code = o.coupon; end if;
  end if;
  return until;
end;
$$;
revoke all on function public.onedesk_order_paid(text, text) from public, anon, authenticated;
grant execute on function public.onedesk_order_paid(text, text) to service_role;

-- 'paid' (pay once) counts as Premium, and devices learn which ways to pay are offered.
create or replace function public.onedesk_my_premium() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  admin boolean := public.onedesk_is_admin();
  s public.onedesk_settings;
  p public.onedesk_premium;
  u auth.users;
  paid boolean;
  trial_end timestamptz;
begin
  select * into s from public.onedesk_settings limit 1;
  select * into p from public.onedesk_premium where user_id = me;
  select * into u from auth.users where id = me;
  paid := coalesce(p.status in ('active', 'cancelling', 'granted', 'paid') and (p.current_end is null or p.current_end > now()), false);
  if not paid and not admin and coalesce(s.trial_days, 0) > 0 and (p.user_id is null or p.status = 'pending') then
    trial_end := u.created_at + make_interval(days => s.trial_days);
    if trial_end <= now() then trial_end := null; end if;
  end if;
  return jsonb_build_object(
    'admin', admin,
    'premium', admin or paid or trial_end is not null,
    'status', case when trial_end is not null then 'trial' else p.status end,
    'plan', p.plan,
    'current_end', coalesce(trial_end, p.current_end),
    'locked', to_jsonb(coalesce(s.premium_features, array['meetings', 'tickets', 'excel'])),
    'locked_buttons', to_jsonb(coalesce(s.premium_buttons, '{}'::text[])),
    'payment_modes', to_jsonb(coalesce(s.payment_modes, array['once', 'subscription'])),
    'blocked', coalesce(u.banned_until > now(), false)
  );
end;
$$;
revoke all on function public.onedesk_my_premium() from public, anon;
grant execute on function public.onedesk_my_premium() to authenticated;

-- The Overview counts pay-once accounts too.
create or replace function public.onedesk_admin_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare month_start timestamptz := date_trunc('month', now()); last_start timestamptz := date_trunc('month', now()) - interval '1 month';
begin
  perform public.onedesk_admin_only();
  return jsonb_build_object(
    'accounts', (select count(*) from auth.users),
    'new_accounts_month', (select count(*) from auth.users where created_at >= month_start),
    'paying', (select count(*) from public.onedesk_premium where status in ('active', 'cancelling', 'paid') and (current_end is null or current_end > now())),
    'paying_monthly', (select count(*) from public.onedesk_premium where status in ('active', 'cancelling') and plan = 'monthly' and (current_end is null or current_end > now())),
    'paying_yearly', (select count(*) from public.onedesk_premium where status in ('active', 'cancelling') and plan = 'yearly' and (current_end is null or current_end > now())),
    'paying_once', (select count(*) from public.onedesk_premium where status = 'paid' and current_end > now()),
    'stopping', (select count(*) from public.onedesk_premium where status = 'cancelling' and current_end > now()),
    'given', (select count(*) from public.onedesk_premium where status = 'granted' and (current_end is null or current_end > now())),
    'income_month', (select coalesce(sum(amount - refunded), 0) from public.onedesk_payments where status in ('captured', 'refunded') and created_at >= month_start),
    'income_last_month', (select coalesce(sum(amount - refunded), 0) from public.onedesk_payments where status in ('captured', 'refunded') and created_at >= last_start and created_at < month_start),
    'income_total', (select coalesce(sum(amount - refunded), 0) from public.onedesk_payments where status in ('captured', 'refunded')),
    'failed_month', (select count(*) from public.onedesk_payments where status = 'failed' and created_at >= month_start),
    'new_subs_month', (select count(*) from public.onedesk_premium where started_at >= month_start),
    'ended_subs_month', (select count(*) from public.onedesk_premium where ended_at >= month_start and plan in ('monthly', 'yearly'))
  );
end;
$$;
revoke all on function public.onedesk_admin_summary() from public, anon;
grant execute on function public.onedesk_admin_summary() to authenticated;

-- Which ways to pay are offered: 'once', 'subscription' or both.
create or replace function public.onedesk_admin_payment_modes(p_modes text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  if coalesce(array_length(p_modes, 1), 0) = 0 or exists (select 1 from unnest(p_modes) m where m not in ('once', 'subscription')) then
    raise exception 'Choose at least one way to pay.';
  end if;
  update public.onedesk_settings set payment_modes = p_modes where only_one;
  insert into public.onedesk_admin_log (action, details) values ('Ways to pay changed', jsonb_build_object('payment_modes', p_modes));
end;
$$;
revoke all on function public.onedesk_admin_payment_modes(text[]) from public, anon;
grant execute on function public.onedesk_admin_payment_modes(text[]) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────────
-- Admin, part 5 (Onedesk 1.30.20 and later): reminders. How many days before Premium ends the app reminds the
-- account (paid once, stopped renewing, given until a date, or a trial), and how many days before an AutoPay
-- renewal it warns of the charge. 0 turns a reminder off. Safe to run again.
alter table public.onedesk_settings add column if not exists reminder_days integer not null default 7;
alter table public.onedesk_settings add column if not exists autopay_days integer not null default 3;

create or replace function public.onedesk_my_premium() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  admin boolean := public.onedesk_is_admin();
  s public.onedesk_settings;
  p public.onedesk_premium;
  u auth.users;
  paid boolean;
  trial_end timestamptz;
  renew_amount integer;
begin
  select * into s from public.onedesk_settings limit 1;
  select * into p from public.onedesk_premium where user_id = me;
  select * into u from auth.users where id = me;
  paid := coalesce(p.status in ('active', 'cancelling', 'granted', 'paid') and (p.current_end is null or p.current_end > now()), false);
  if not paid and not admin and coalesce(s.trial_days, 0) > 0 and (p.user_id is null or p.status = 'pending') then
    trial_end := u.created_at + make_interval(days => s.trial_days);
    if trial_end <= now() then trial_end := null; end if;
  end if;
  -- What the next AutoPay charge will be: the plan's price, less a percent code used when subscribing.
  if p.status = 'active' then
    select greatest(100, round(pl.amount * (100 - coalesce(c.value, 0)) / 100.0)) into renew_amount
      from public.onedesk_plans pl left join public.onedesk_coupons c on c.code = p.coupon and c.kind = 'percent'
     where pl.id = p.plan;
  end if;
  return jsonb_build_object(
    'admin', admin,
    'premium', admin or paid or trial_end is not null,
    'status', case when trial_end is not null then 'trial' else p.status end,
    'plan', p.plan,
    'current_end', coalesce(trial_end, p.current_end),
    'locked', to_jsonb(coalesce(s.premium_features, array['meetings', 'tickets', 'excel'])),
    'locked_buttons', to_jsonb(coalesce(s.premium_buttons, '{}'::text[])),
    'payment_modes', to_jsonb(coalesce(s.payment_modes, array['once', 'subscription'])),
    'reminder_days', coalesce(s.reminder_days, 7),
    'autopay_days', coalesce(s.autopay_days, 3),
    'renew_amount', renew_amount,
    'blocked', coalesce(u.banned_until > now(), false)
  );
end;
$$;
revoke all on function public.onedesk_my_premium() from public, anon;
grant execute on function public.onedesk_my_premium() to authenticated;

create or replace function public.onedesk_admin_reminder_days(p_reminder_days integer, p_autopay_days integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.onedesk_admin_only();
  if p_reminder_days not between 0 and 60 or p_autopay_days not between 0 and 30 then
    raise exception 'Use 0 to 60 days before Premium ends, and 0 to 30 before AutoPay.';
  end if;
  update public.onedesk_settings set reminder_days = p_reminder_days, autopay_days = p_autopay_days where only_one;
  insert into public.onedesk_admin_log (action, details)
  values ('Reminders changed', jsonb_build_object('reminder_days', p_reminder_days, 'autopay_days', p_autopay_days));
end;
$$;
revoke all on function public.onedesk_admin_reminder_days(integer, integer) from public, anon;
grant execute on function public.onedesk_admin_reminder_days(integer, integer) to authenticated;

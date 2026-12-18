-- Onedesk 1.30.19: admin, part 4 (pay once). Paste all of this into Supabase › SQL Editor and choose Run. Safe to run again.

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

-- Onedesk 1.30.20: admin, part 5 (reminders). Paste all of this into Supabase › SQL Editor and choose Run. Safe to run again.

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

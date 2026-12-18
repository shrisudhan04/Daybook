-- Onedesk 1.30.17: admin, part 3. Paste all of this into Supabase › SQL Editor and choose Run. Safe to run again.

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

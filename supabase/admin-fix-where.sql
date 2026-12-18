-- Onedesk 1.30.17 fix: Supabase refuses an UPDATE without WHERE. Paste all of this into Supabase › SQL Editor and choose Run.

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

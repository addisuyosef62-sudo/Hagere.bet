alter table public.game_settings
  add column if not exists betting_enabled boolean not null default true,
  add column if not exists cashouts_enabled boolean not null default true;

create or replace function public.admin_update_game_controls(
  p_betting_enabled boolean,
  p_cashouts_enabled boolean
)
returns public.game_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_settings public.game_settings;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if p_betting_enabled is null or p_cashouts_enabled is null then
    raise exception 'Game control settings are required';
  end if;

  update public.game_settings
  set betting_enabled = p_betting_enabled,
      cashouts_enabled = p_cashouts_enabled,
      updated_at = now(),
      updated_by = (select auth.uid())
  where id = 1
  returning * into updated_settings;

  insert into public.admin_audit_log (admin_id, action, details)
  values (
    (select auth.uid()), 'game_controls_updated',
    jsonb_build_object(
      'betting_enabled', updated_settings.betting_enabled,
      'cashouts_enabled', updated_settings.cashouts_enabled
    )
  );

  return updated_settings;
end;
$$;

revoke all on function public.admin_update_game_controls(boolean, boolean) from public, anon;
grant execute on function public.admin_update_game_controls(boolean, boolean) to authenticated;

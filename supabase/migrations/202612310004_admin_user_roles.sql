create or replace function public.admin_update_user_role(p_user_id uuid, p_role public.player_role)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_user_id = (select auth.uid()) and p_role <> 'admin' then
    raise exception 'You cannot remove your own admin role';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
  if not found then raise exception 'User not found'; end if;
  insert into public.admin_audit_log (admin_id, action, target_user_id, details)
  values ((select auth.uid()), 'user_role_updated', p_user_id, jsonb_build_object('role', p_role));
end;
$$;

revoke all on function public.admin_update_user_role(uuid, public.player_role) from public, anon;
grant execute on function public.admin_update_user_role(uuid, public.player_role) to authenticated;

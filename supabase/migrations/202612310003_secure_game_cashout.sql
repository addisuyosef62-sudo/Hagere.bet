revoke all on function public.submit_game_cashout(bigint, numeric) from public, anon, authenticated;
grant execute on function public.submit_game_cashout(bigint, numeric) to service_role;

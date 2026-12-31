create or replace function public.cash_out_game_bet(p_user_id uuid, p_bet_id bigint, p_cashout_at numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  bet public.game_bets;
  limits public.game_settings;
  next_balance numeric(12, 2);
begin
  select * into limits from public.game_settings where id = 1;
  if p_cashout_at is null or p_cashout_at < 1 or p_cashout_at > limits.max_multiplier then
    raise exception 'Cashout multiplier is outside the configured game limits';
  end if;
  select * into bet
  from public.game_bets
  where id = p_bet_id and user_id = p_user_id and status = 'active'
  for update;
  if not found then raise exception 'Active bet not found'; end if;
  update public.game_bets
  set status = 'cashed_out',
      cashout_at = round(p_cashout_at, 2),
      payout = round(bet.bet_amount * p_cashout_at, 2)
  where id = p_bet_id;
  update public.profiles
  set balance = balance + round(bet.bet_amount * p_cashout_at, 2)
  where id = p_user_id
  returning balance into next_balance;
  if not found then raise exception 'Player profile not found'; end if;
  insert into public.wallet_transactions (user_id, type, amount, metadata)
  values (
    p_user_id,
    'cashout',
    round(bet.bet_amount * p_cashout_at, 2),
    jsonb_build_object('game_bet_id', p_bet_id, 'cashout_at', round(p_cashout_at, 2))
  );
  return jsonb_build_object('balance', next_balance, 'payout', round(bet.bet_amount * p_cashout_at, 2));
end;
$$;

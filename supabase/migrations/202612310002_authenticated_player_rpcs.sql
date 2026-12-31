create or replace function public.submit_demo_deposit(
  p_amount numeric,
  p_payment_method text,
  p_receipt_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return public.request_demo_deposit(auth.uid(), p_amount, p_payment_method, p_receipt_reference);
end;
$$;

create or replace function public.submit_demo_withdrawal(
  p_amount numeric,
  p_method text,
  p_destination text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return public.request_demo_withdrawal(auth.uid(), p_amount, p_method, p_destination);
end;
$$;

create or replace function public.submit_game_bet(
  p_round_id text,
  p_side text,
  p_amount numeric,
  p_target numeric,
  p_auto boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return public.place_game_bet(auth.uid(), p_round_id, p_side, p_amount, p_target, p_auto);
end;
$$;

create or replace function public.submit_game_cashout(p_bet_id bigint, p_cashout_at numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return public.cash_out_game_bet(auth.uid(), p_bet_id, p_cashout_at);
end;
$$;

create or replace function public.submit_game_loss(p_bet_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform public.mark_game_bet_lost(auth.uid(), p_bet_id);
end;
$$;

revoke all on function public.submit_demo_deposit(numeric, text, text) from public, anon;
revoke all on function public.submit_demo_withdrawal(numeric, text, text) from public, anon;
revoke all on function public.submit_game_bet(text, text, numeric, numeric, boolean) from public, anon;
revoke all on function public.submit_game_cashout(bigint, numeric) from public, anon;
revoke all on function public.submit_game_loss(bigint) from public, anon;
grant execute on function public.submit_demo_deposit(numeric, text, text) to authenticated;
grant execute on function public.submit_demo_withdrawal(numeric, text, text) to authenticated;
grant execute on function public.submit_game_bet(text, text, numeric, numeric, boolean) to authenticated;
grant execute on function public.submit_game_loss(bigint) to authenticated;

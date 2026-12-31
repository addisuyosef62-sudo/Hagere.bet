create extension if not exists pgcrypto;

create type public.player_role as enum ('player', 'admin');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  role public.player_role not null default 'player',
  balance numeric(12, 2) not null default 0 check (balance >= 0),
  created_at timestamptz not null default now()
);

create unique index profiles_username_lower_idx
  on public.profiles (lower(username));

create table public.wallet_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('deposit', 'withdrawal', 'bet', 'cashout', 'adjustment')),
  amount numeric(12, 2) not null,
  status text not null default 'completed' check (status in ('pending', 'completed', 'rejected')),
  payment_method text,
  receipt_reference text,
  destination text,
  metadata jsonb not null default '{}'::jsonb,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now()
);

create unique index wallet_receipt_reference_lower_idx
  on public.wallet_transactions (lower(receipt_reference))
  where receipt_reference is not null;

create index wallet_transactions_user_created_idx
  on public.wallet_transactions (user_id, created_at desc);

create table public.game_bets (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  round_id text not null,
  side text not null check (side in ('f', 's')),
  bet_amount numeric(12, 2) not null check (bet_amount > 0),
  target numeric(8, 2) not null default 2,
  auto boolean not null default false,
  cashout_at numeric(8, 2),
  payout numeric(12, 2) not null default 0,
  status text not null default 'active' check (status in ('active', 'cashed_out', 'lost')),
  created_at timestamptz not null default now()
);

create unique index game_bets_round_side_unique_idx
  on public.game_bets (user_id, round_id, side);

create index game_bets_user_created_idx
  on public.game_bets (user_id, created_at desc);

create table public.game_settings (
  id integer primary key check (id = 1),
  min_bet numeric(12, 2) not null default 1 check (min_bet > 0),
  max_bet numeric(12, 2) not null default 1000 check (max_bet >= min_bet),
  max_multiplier numeric(8, 2) not null default 20 check (max_multiplier >= 1.01),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

insert into public.game_settings (id) values (1);

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid not null references public.profiles (id),
  action text not null,
  target_user_id uuid references public.profiles (id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
begin
  candidate := nullif(trim(new.raw_user_meta_data ->> 'username'), '');
  if candidate is null then
    candidate := nullif(split_part(coalesce(new.email, ''), '@', 1), '');
  end if;
  if candidate is null then
    candidate := 'player-' || left(new.id::text, 8);
  end if;
  if exists (select 1 from public.profiles where lower(username) = lower(candidate)) then
    candidate := candidate || '-' || left(new.id::text, 6);
  end if;

  insert into public.profiles (id, username)
  values (new.id, candidate);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

alter table public.profiles enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.game_bets enable row level security;
alter table public.game_settings enable row level security;
alter table public.admin_audit_log enable row level security;

create policy "Profiles are visible to their owner and admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());

create policy "Players and admins can read wallet history"
  on public.wallet_transactions for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "Players and admins can read game history"
  on public.game_bets for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create policy "Game settings are readable"
  on public.game_settings for select to anon, authenticated
  using (true);

create policy "Admins can read audit history"
  on public.admin_audit_log for select to authenticated
  using (public.is_admin());

grant select on public.profiles, public.wallet_transactions, public.game_bets, public.admin_audit_log to authenticated;
grant select on public.game_settings to anon, authenticated;

create or replace function public.request_demo_deposit(
  p_user_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_receipt_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  created_transaction public.wallet_transactions;
begin
  if p_amount < 10 or p_amount > 100000 then
    raise exception 'Deposit amount must be between 10 and 100000';
  end if;
  if p_payment_method is null or p_payment_method not in ('upi_demo', 'bank_demo', 'card_demo') then
    raise exception 'Unsupported demo payment method';
  end if;
  if length(trim(coalesce(p_receipt_reference, ''))) < 1
     or length(p_receipt_reference) > 100 then
    raise exception 'A valid demo receipt reference is required';
  end if;

  insert into public.wallet_transactions (
    user_id, type, amount, status, payment_method, receipt_reference
  ) values (
    p_user_id, 'deposit', round(p_amount, 2), 'pending',
    p_payment_method, trim(p_receipt_reference)
  )
  returning * into created_transaction;

  return jsonb_build_object(
    'id', created_transaction.id,
    'status', created_transaction.status,
    'amount', created_transaction.amount
  );
end;
$$;

create or replace function public.request_demo_withdrawal(
  p_user_id uuid,
  p_amount numeric,
  p_method text,
  p_destination text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_balance numeric(12, 2);
  created_transaction public.wallet_transactions;
begin
  if p_amount < 10 then
    raise exception 'Withdrawal amount must be at least 10';
  end if;
  if p_method is null or p_method not in ('upi', 'bank')
     or length(trim(coalesce(p_destination, ''))) < 1
     or length(p_destination) > 120 then
    raise exception 'A valid demo payout destination is required';
  end if;

  select balance into current_balance
  from public.profiles
  where id = p_user_id
  for update;
  if not found or current_balance < p_amount then
    raise exception 'Insufficient balance';
  end if;

  update public.profiles
  set balance = balance - round(p_amount, 2)
  where id = p_user_id;

  insert into public.wallet_transactions (
    user_id, type, amount, status, destination, metadata
  ) values (
    p_user_id, 'withdrawal', -round(p_amount, 2), 'pending',
    trim(p_destination), jsonb_build_object('method', p_method)
  )
  returning * into created_transaction;

  return jsonb_build_object(
    'id', created_transaction.id,
    'status', created_transaction.status,
    'amount', created_transaction.amount,
    'balance', current_balance - round(p_amount, 2)
  );
end;
$$;

create or replace function public.place_game_bet(
  p_user_id uuid,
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
declare
  current_balance numeric(12, 2);
  limits public.game_settings;
  created_bet public.game_bets;
begin
  if p_side is null or p_side not in ('f', 's') then
    raise exception 'Invalid bet side';
  end if;
  select * into limits from public.game_settings where id = 1;
  if p_amount < limits.min_bet or p_amount > limits.max_bet then
    raise exception 'Bet amount is outside the configured limits';
  end if;

  select balance into current_balance
  from public.profiles
  where id = p_user_id
  for update;
  if not found or current_balance < p_amount then
    raise exception 'Insufficient balance';
  end if;

  update public.profiles
  set balance = balance - round(p_amount, 2)
  where id = p_user_id;

  insert into public.game_bets (
    user_id, round_id, side, bet_amount, target, auto
  ) values (
    p_user_id, p_round_id, p_side, round(p_amount, 2), greatest(p_target, 1.01), coalesce(p_auto, false)
  )
  returning * into created_bet;

  insert into public.wallet_transactions (user_id, type, amount, metadata)
  values (
    p_user_id, 'bet', -round(p_amount, 2),
    jsonb_build_object('game_bet_id', created_bet.id, 'round_id', p_round_id)
  );

  return jsonb_build_object(
    'id', created_bet.id,
    'balance', current_balance - round(p_amount, 2)
  );
end;
$$;

create or replace function public.cash_out_game_bet(
  p_user_id uuid,
  p_bet_id bigint,
  p_cashout_at numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  bet public.game_bets;
  next_balance numeric(12, 2);
begin
  select * into bet
  from public.game_bets
  where id = p_bet_id and user_id = p_user_id and status = 'active'
  for update;
  if not found then
    raise exception 'Active bet not found';
  end if;

  update public.game_bets
  set status = 'cashed_out',
      cashout_at = round(p_cashout_at, 2),
      payout = round(bet.bet_amount * p_cashout_at, 2)
  where id = p_bet_id;

  update public.profiles
  set balance = balance + round(bet.bet_amount * p_cashout_at, 2)
  where id = p_user_id
  returning balance into next_balance;

  insert into public.wallet_transactions (user_id, type, amount, metadata)
  values (
    p_user_id, 'cashout', round(bet.bet_amount * p_cashout_at, 2),
    jsonb_build_object('game_bet_id', p_bet_id, 'cashout_at', round(p_cashout_at, 2))
  );

  return jsonb_build_object(
    'balance', next_balance,
    'payout', round(bet.bet_amount * p_cashout_at, 2)
  );
end;
$$;

create or replace function public.mark_game_bet_lost(p_user_id uuid, p_bet_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
  update public.game_bets
  set status = 'lost'
  where id = p_bet_id and user_id = p_user_id and status = 'active';
$$;

create or replace function public.admin_review_wallet_request(
  p_transaction_id bigint,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  request public.wallet_transactions;
  next_balance numeric(12, 2);
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if p_decision not in ('approve', 'reject') then
    raise exception 'Invalid review decision';
  end if;

  select * into request
  from public.wallet_transactions
  where id = p_transaction_id
    and type in ('deposit', 'withdrawal')
    and status = 'pending'
  for update;
  if not found then
    raise exception 'Pending wallet request not found';
  end if;

  if request.type = 'deposit' and p_decision = 'approve' then
    update public.profiles
    set balance = balance + request.amount
    where id = request.user_id
    returning balance into next_balance;
  elsif request.type = 'withdrawal' and p_decision = 'reject' then
    update public.profiles
    set balance = balance - request.amount
    where id = request.user_id
    returning balance into next_balance;
  else
    select balance into next_balance from public.profiles where id = request.user_id;
  end if;

  update public.wallet_transactions
  set status = case when p_decision = 'approve' then 'completed' else 'rejected' end,
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      admin_note = nullif(trim(coalesce(p_note, '')), '')
  where id = p_transaction_id;

  insert into public.admin_audit_log (admin_id, action, target_user_id, details)
  values (
    (select auth.uid()),
    'wallet_request_' || p_decision,
    request.user_id,
    jsonb_build_object('transaction_id', p_transaction_id, 'type', request.type, 'note', p_note)
  );

  return jsonb_build_object('status', p_decision, 'balance', next_balance);
end;
$$;

create or replace function public.admin_adjust_balance(
  p_user_id uuid,
  p_delta numeric,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  next_balance numeric(12, 2);
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if p_delta = 0 or length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'A nonzero adjustment and note are required';
  end if;

  update public.profiles
  set balance = balance + round(p_delta, 2)
  where id = p_user_id and balance + round(p_delta, 2) >= 0
  returning balance into next_balance;
  if not found then
    raise exception 'User not found or adjustment would make balance negative';
  end if;

  insert into public.wallet_transactions (user_id, type, amount, metadata)
  values (p_user_id, 'adjustment', round(p_delta, 2), jsonb_build_object('note', p_note));
  insert into public.admin_audit_log (admin_id, action, target_user_id, details)
  values (
    (select auth.uid()), 'balance_adjustment', p_user_id,
    jsonb_build_object('delta', round(p_delta, 2), 'note', p_note)
  );

  return jsonb_build_object('balance', next_balance);
end;
$$;

create or replace function public.admin_update_game_settings(
  p_min_bet numeric,
  p_max_bet numeric,
  p_max_multiplier numeric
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
  if p_min_bet <= 0 or p_max_bet < p_min_bet or p_max_multiplier < 1.01 then
    raise exception 'Invalid game settings';
  end if;

  update public.game_settings
  set min_bet = round(p_min_bet, 2),
      max_bet = round(p_max_bet, 2),
      max_multiplier = round(p_max_multiplier, 2),
      updated_at = now(),
      updated_by = (select auth.uid())
  where id = 1
  returning * into updated_settings;

  insert into public.admin_audit_log (admin_id, action, details)
  values (
    (select auth.uid()), 'game_settings_updated',
    jsonb_build_object(
      'min_bet', updated_settings.min_bet,
      'max_bet', updated_settings.max_bet,
      'max_multiplier', updated_settings.max_multiplier
    )
  );

  return updated_settings;
end;
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke all on function public.request_demo_deposit(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.request_demo_withdrawal(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.place_game_bet(uuid, text, text, numeric, numeric, boolean) from public, anon, authenticated;
revoke all on function public.cash_out_game_bet(uuid, bigint, numeric) from public, anon, authenticated;
revoke all on function public.mark_game_bet_lost(uuid, bigint) from public, anon, authenticated;
revoke all on function public.admin_review_wallet_request(bigint, text, text) from public, anon;
revoke all on function public.admin_adjust_balance(uuid, numeric, text) from public, anon;
revoke all on function public.admin_update_game_settings(numeric, numeric, numeric) from public, anon;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.request_demo_deposit(uuid, numeric, text, text) to service_role;
grant execute on function public.request_demo_withdrawal(uuid, numeric, text, text) to service_role;
grant execute on function public.place_game_bet(uuid, text, text, numeric, numeric, boolean) to service_role;
grant execute on function public.cash_out_game_bet(uuid, bigint, numeric) to service_role;
grant execute on function public.mark_game_bet_lost(uuid, bigint) to service_role;
grant execute on function public.admin_review_wallet_request(bigint, text, text) to authenticated;
grant execute on function public.admin_adjust_balance(uuid, numeric, text) to authenticated;
grant execute on function public.admin_update_game_settings(numeric, numeric, numeric) to authenticated;

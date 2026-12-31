create table public.coupons (
  code text primary key check (code ~ '^[0-9]{6}$'),
  amount numeric(12, 2) not null check (amount >= 1 and amount <= 100000),
  redemption_limit integer not null check (redemption_limit between 1 and 10000),
  redemption_count integer not null default 0,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  check (redemption_count >= 0 and redemption_count <= redemption_limit)
);

create table public.coupon_redemptions (
  id bigint generated always as identity primary key,
  code text not null references public.coupons (code),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  redeemed_at timestamptz not null default now(),
  unique (code, user_id)
);

create table public.coupon_attempt_limits (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0
);

create table public.game_rounds (
  round_id text primary key,
  nonce bigint not null check (nonce > 0),
  server_seed_hash text not null check (server_seed_hash ~ '^[0-9a-f]{64}$'),
  max_multiplier numeric(8, 2) not null check (max_multiplier between 1.01 and 20),
  server_seed text check (server_seed is null or server_seed ~ '^[0-9a-f]{64}$'),
  crash_point numeric(8, 2) check (crash_point is null or crash_point between 1 and 20),
  committed_at timestamptz not null default now(),
  revealed_at timestamptz,
  check (
    (server_seed is null and crash_point is null and revealed_at is null)
    or (server_seed is not null and crash_point is not null and revealed_at is not null)
  )
);

update public.game_settings
set max_multiplier = 20
where max_multiplier <> 20;
alter table public.game_settings
  add constraint game_settings_max_multiplier_fairness check (max_multiplier = 20);

alter table public.wallet_transactions
  drop constraint wallet_transactions_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_type_check
  check (type in ('deposit', 'withdrawal', 'bet', 'cashout', 'adjustment', 'coupon'));

alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.coupon_attempt_limits enable row level security;
alter table public.game_rounds enable row level security;

create policy "Admins can read coupons"
  on public.coupons for select to authenticated
  using (public.is_admin());
create policy "Admins can read coupon redemptions"
  on public.coupon_redemptions for select to authenticated
  using (public.is_admin());

revoke all on public.coupons, public.coupon_redemptions, public.coupon_attempt_limits, public.game_rounds
  from public, anon, authenticated;
grant select on public.coupons, public.coupon_redemptions to authenticated;
grant all on public.coupons, public.coupon_redemptions, public.coupon_attempt_limits, public.game_rounds
  to service_role;

create function public.admin_create_coupon(p_amount numeric, p_redemption_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  random_bytes bytea;
  random_value bigint;
  new_code text;
  attempt integer;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 100000 then
    raise exception 'Coupon amount must be between 1 and 100000';
  end if;
  if p_redemption_limit is null or p_redemption_limit < 1 or p_redemption_limit > 10000 then
    raise exception 'Coupon redemptions must be between 1 and 10000';
  end if;

  for attempt in 1..50 loop
    random_bytes := pg_catalog.decode(
      substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8),
      'hex'
    );
    random_value :=
      get_byte(random_bytes, 0)::bigint * 16777216
      + get_byte(random_bytes, 1)::bigint * 65536
      + get_byte(random_bytes, 2)::bigint * 256
      + get_byte(random_bytes, 3)::bigint;
    new_code := lpad((random_value % 1000000)::text, 6, '0');
    begin
      insert into public.coupons (code, amount, redemption_limit, created_by)
      values (new_code, round(p_amount, 2), p_redemption_limit, auth.uid());
      insert into public.admin_audit_log (admin_id, action, details)
      values (
        auth.uid(),
        'coupon_created',
        jsonb_build_object('code', new_code, 'amount', round(p_amount, 2), 'redemption_limit', p_redemption_limit)
      );
      return jsonb_build_object('code', new_code, 'amount', round(p_amount, 2), 'redemption_limit', p_redemption_limit);
    exception when unique_violation then
      continue;
    end;
  end loop;

  raise exception 'Unable to generate a unique coupon. Try again.';
end;
$$;

create function public.redeem_coupon(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  attempt_limit public.coupon_attempt_limits;
  coupon public.coupons;
  next_balance numeric(12, 2);
  normalized_code text := upper(trim(coalesce(p_code, '')));
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.coupon_attempt_limits (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  select * into attempt_limit
  from public.coupon_attempt_limits
  where user_id = current_user_id
  for update;

  if attempt_limit.window_started_at <= now() - interval '15 minutes' then
    update public.coupon_attempt_limits
    set window_started_at = now(), attempt_count = 1
    where user_id = current_user_id;
  elsif attempt_limit.attempt_count >= 10 then
    return jsonb_build_object('success', false, 'message', 'Too many code attempts. Try again in 15 minutes.');
  else
    update public.coupon_attempt_limits
    set attempt_count = attempt_count + 1
    where user_id = current_user_id;
  end if;

  if normalized_code !~ '^[0-9]{6}$' then
    return jsonb_build_object('success', false, 'message', 'That coupon is invalid, expired, or fully redeemed.');
  end if;

  select * into coupon
  from public.coupons
  where code = normalized_code
  for update;
  if not found
     or coupon.redemption_count >= coupon.redemption_limit
     or exists (
       select 1
       from public.coupon_redemptions
       where code = normalized_code and user_id = current_user_id
     ) then
    return jsonb_build_object('success', false, 'message', 'That coupon is invalid, expired, or fully redeemed.');
  end if;

  update public.profiles
  set balance = balance + coupon.amount
  where id = current_user_id
  returning balance into next_balance;
  if not found then
    return jsonb_build_object('success', false, 'message', 'Your player account is unavailable.');
  end if;

  insert into public.coupon_redemptions (code, user_id, amount)
  values (normalized_code, current_user_id, coupon.amount);
  update public.coupons
  set redemption_count = redemption_count + 1
  where code = normalized_code;
  insert into public.wallet_transactions (user_id, type, amount, metadata)
  values (
    current_user_id,
    'coupon',
    coupon.amount,
    jsonb_build_object('coupon_code', normalized_code)
  );

  return jsonb_build_object(
    'success', true,
    'amount', coupon.amount,
    'balance', next_balance
  );
end;
$$;

revoke all on function public.admin_create_coupon(numeric, integer) from public, anon;
revoke all on function public.redeem_coupon(text) from public, anon;
grant execute on function public.admin_create_coupon(numeric, integer) to authenticated;
grant execute on function public.redeem_coupon(text) to authenticated;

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
  if p_min_bet is null
     or p_max_bet is null
     or p_min_bet <= 0
     or p_max_bet < p_min_bet
     or p_max_multiplier is distinct from 20 then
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

notify pgrst, 'reload schema';

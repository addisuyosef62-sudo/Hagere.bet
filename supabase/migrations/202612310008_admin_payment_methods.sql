create table public.wallet_payment_methods (
  id uuid primary key default gen_random_uuid(),
  method_type text not null check (method_type in ('deposit', 'withdrawal')),
  name text not null check (length(trim(name)) between 2 and 60),
  destination text not null default '' check (length(destination) <= 180),
  instructions text not null default '' check (length(instructions) <= 300),
  enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (method_type <> 'deposit' or length(trim(destination)) > 0)
);

insert into public.wallet_payment_methods
  (method_type, name, destination, instructions, enabled, sort_order)
values
  ('deposit', 'Bank transfer (Demo)', 'DEMO ACCOUNT — NOT CONNECTED',
   'Placeholder method. The administrator must configure a valid destination before accepting real payments.', true, 0),
  ('withdrawal', 'UPI payout (Demo)', '',
   'Demo request only. Enter the payout destination for administrator review.', true, 0),
  ('withdrawal', 'Bank transfer (Demo)', '',
   'Demo request only. Enter the payout destination for administrator review.', true, 1);

alter table public.wallet_payment_methods enable row level security;

create policy "Enabled payment methods are visible to players"
  on public.wallet_payment_methods for select to authenticated
  using (enabled or public.is_admin());

create policy "Admins can add payment methods"
  on public.wallet_payment_methods for insert to authenticated
  with check (public.is_admin());

create policy "Admins can update payment methods"
  on public.wallet_payment_methods for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins can delete payment methods"
  on public.wallet_payment_methods for delete to authenticated
  using (public.is_admin());

grant select, insert, update, delete on public.wallet_payment_methods to authenticated;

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
  if p_amount is null or p_amount < 10 or p_amount > 100000 then
    raise exception 'Deposit amount must be between 10 and 100000';
  end if;
  if p_payment_method is null
     or p_payment_method !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Choose an available deposit payment method';
  end if;

  perform 1
  from public.wallet_payment_methods
  where id = p_payment_method::uuid
    and method_type = 'deposit'
    and enabled
  for share;
  if not found then
    raise exception 'This deposit payment method is unavailable';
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
  if p_amount is null or p_amount < 10 then
    raise exception 'Withdrawal amount must be at least 10';
  end if;
  if p_method is null
     or p_method !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Choose an available withdrawal method';
  end if;

  perform 1
  from public.wallet_payment_methods
  where id = p_method::uuid
    and method_type = 'withdrawal'
    and enabled
  for share;
  if not found then
    raise exception 'This withdrawal method is unavailable';
  end if;

  if length(trim(coalesce(p_destination, ''))) < 1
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
    user_id, type, amount, status, payment_method, destination, metadata
  ) values (
    p_user_id, 'withdrawal', -round(p_amount, 2), 'pending',
    p_method, trim(p_destination), jsonb_build_object('method', p_method)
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

revoke all on function public.request_demo_deposit(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.request_demo_withdrawal(uuid, numeric, text, text) from public, anon, authenticated;
grant execute on function public.request_demo_deposit(uuid, numeric, text, text) to service_role;
grant execute on function public.request_demo_withdrawal(uuid, numeric, text, text) to service_role;

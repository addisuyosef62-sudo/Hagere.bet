update public.wallet_payment_methods
set name = 'Telebirr',
    destination = 'Configure the Telebirr account in Admin before enabling',
    instructions = 'Transfer to the configured Telebirr account and submit the receipt reference for administrator review.',
    enabled = false
where method_type = 'deposit'
  and name = 'Bank transfer (Demo)'
  and destination = 'DEMO ACCOUNT — NOT CONNECTED';

insert into public.wallet_payment_methods
  (method_type, name, destination, instructions, enabled, sort_order)
select
  'deposit',
  'CBE',
  'Configure the CBE account in Admin before enabling',
  'Transfer to the configured CBE account and submit the receipt reference for administrator review.',
  false,
  1
where not exists (
  select 1
  from public.wallet_payment_methods
  where method_type = 'deposit'
    and lower(name) in ('cbe', 'commercial bank of ethiopia')
);

update public.wallet_payment_methods
set name = 'Telebirr',
    instructions = 'Provide your Telebirr account details. Approved payouts are processed manually by an administrator.'
where method_type = 'withdrawal'
  and name = 'UPI payout (Demo)';

update public.wallet_payment_methods
set name = 'CBE',
    instructions = 'Provide your CBE account details. Approved payouts are processed manually by an administrator.'
where method_type = 'withdrawal'
  and name = 'Bank transfer (Demo)';

create function public.request_wallet_deposit(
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
    raise exception 'A valid receipt reference is required';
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

create function public.request_wallet_withdrawal(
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
    raise exception 'A valid payout destination is required';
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

create function public.submit_wallet_deposit(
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
  return public.request_wallet_deposit(auth.uid(), p_amount, p_payment_method, p_receipt_reference);
end;
$$;

create function public.submit_wallet_withdrawal(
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
  return public.request_wallet_withdrawal(auth.uid(), p_amount, p_method, p_destination);
end;
$$;

revoke all on function public.request_wallet_deposit(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.request_wallet_withdrawal(uuid, numeric, text, text) from public, anon, authenticated;
grant execute on function public.request_wallet_deposit(uuid, numeric, text, text) to service_role;
grant execute on function public.request_wallet_withdrawal(uuid, numeric, text, text) to service_role;
revoke all on function public.submit_wallet_deposit(numeric, text, text) from public, anon;
revoke all on function public.submit_wallet_withdrawal(numeric, text, text) from public, anon;
grant execute on function public.submit_wallet_deposit(numeric, text, text) to authenticated;
grant execute on function public.submit_wallet_withdrawal(numeric, text, text) to authenticated;

notify pgrst, 'reload schema';

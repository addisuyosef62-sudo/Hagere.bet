insert into public.wallet_payment_methods
  (method_type, name, destination, instructions, enabled, sort_order)
select
  'deposit',
  'Telebirr',
  'Configure the Telebirr account in Admin before enabling',
  'Transfer to the configured Telebirr account and submit the receipt reference for administrator review.',
  false,
  0
where not exists (
  select 1
  from public.wallet_payment_methods
  where method_type = 'deposit'
    and lower(name) = 'telebirr'
);

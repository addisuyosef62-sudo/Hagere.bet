create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
begin
  candidate := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');
  if candidate is null then
    candidate := nullif(trim(new.phone), '');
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

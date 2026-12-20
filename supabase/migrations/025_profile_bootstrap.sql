-- Fixes new accounts that could not finish onboarding because the profile row
-- was never created: the auth trigger was missing when the user signed up, so
-- save_onboarding failed with "profile not found".
-- Idempotent: (re)creates the trigger and backfills every auth user that has
-- no profile row. Safe to run multiple times.

begin;

-- 1. Auto-create a profile for every new sign-up (same shape as schema.sql).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, avatar_url, native_language)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url',
    coalesce(new.raw_user_meta_data->>'native_language', 'ro')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Backfill profiles for users created while the trigger was missing.
insert into public.profiles (id, full_name, avatar_url, native_language)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
  u.raw_user_meta_data->>'avatar_url',
  coalesce(u.raw_user_meta_data->>'native_language', 'ro')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

commit;

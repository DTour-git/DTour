-- A bio is one line: 200 characters, as the website's profile editor already allowed. Onboarding said
-- 160 and the app had no limit, and nothing stopped a longer one through the API.
--
-- A trigger rather than a CHECK constraint: Postgres tests a CHECK on every update of the row, and
-- the karma and count triggers update profiles all the time, so a member whose bio is already longer
-- would suddenly break votes on their posts. This only looks at a bio that is being set or changed.
create or replace function public.tg_profile_bio_length()
returns trigger language plpgsql set search_path = '' as $$
begin
  if char_length(new.bio) > 200 and (tg_op = 'INSERT' or new.bio is distinct from old.bio) then
    raise exception 'A bio can be up to 200 characters.' using errcode = '22001';
  end if;
  return new;
end $$;
revoke execute on function public.tg_profile_bio_length() from public, anon, authenticated;

create trigger profile_bio_length before insert or update of bio on public.profiles
  for each row execute function public.tg_profile_bio_length();

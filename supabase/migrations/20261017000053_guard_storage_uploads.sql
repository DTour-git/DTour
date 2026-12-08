-- File uploads follow the same rules as posts. Until now storage.objects had no triggers, so a
-- suspended member could still upload to the library and media buckets, and nobody's uploads were
-- capped: only the library_items row (20 an hour) was.
--
-- How Storage writes: it first checks the member's upload by running the insert as `authenticated`
-- with their JWT and rolling it back, then writes the row as service_role. So these triggers act
-- during that check, and anything they write is rolled back with it. That's why the upload limit
-- counts the member's recent files instead of using the rate_limit_hits ledger.

-- Suspended members can't upload (SQLSTATE DT403). Deleting your own files is untouched.
create trigger block_suspended before insert on storage.objects
  for each row execute function public.tg_block_suspended();

-- At most 60 files an hour per member across both buckets (SQLSTATE DT429). Moderators, admins and
-- server-side writes are exempt, as with the other rate limits.
create or replace function public.tg_storage_upload_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  oldest timestamptz;
  recent int;
  mins int;
begin
  if uid is null or current_setting('role', true) is distinct from 'authenticated' or public.is_moderator() then
    return new;
  end if;
  select count(*), min(o.created_at) into recent, oldest
  from storage.objects o
  where o.owner_id = uid::text and o.created_at > now() - interval '1 hour';
  if recent >= 60 then
    mins := greatest(1, ceil(extract(epoch from (oldest + interval '1 hour' - now())) / 60)::int);
    raise exception 'Slow down a little — try again in %.', case when mins = 1 then 'a minute' else mins || ' minutes' end
      using errcode = 'DT429';
  end if;
  return new;
end $$;
revoke execute on function public.tg_storage_upload_limit() from public, anon, authenticated;

create trigger upload_limit before insert on storage.objects
  for each row execute function public.tg_storage_upload_limit();

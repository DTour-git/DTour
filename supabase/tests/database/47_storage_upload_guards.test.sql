-- Uploads to storage.objects: suspended members are refused, and members get 60 files an hour
-- (20261017000053). Storage runs the member's insert as `authenticated` to check it, which is
-- what try_as does here. e2e1 is a member, e2e2 the moderator.
begin;
\ir 00_helpers.sql
select plan(8);

create function pg_temp.upload(uid uuid, bucket text default 'media') returns text language sql as $$
  select pg_temp.try_as('authenticated', uid, format(
    'insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L)',
    bucket, uid || '/test-' || gen_random_uuid() || '.png', uid))
$$;

-- Start from empty budgets (Storage forbids deleting rows directly, so age them out of the window).
update storage.objects set created_at = now() - interval '2 hours'
where owner_id in ('00000000-0000-4000-8000-00000000e2e1', '00000000-0000-4000-8000-00000000e2e2');

select is(pg_temp.upload('00000000-0000-4000-8000-00000000e2e1'), 'ok', 'a member can upload to their own folder');
select is(pg_temp.upload('00000000-0000-4000-8000-00000000e2e1', 'library'), 'ok', 'in either bucket');

-- 60 an hour, counted across both buckets.
insert into storage.objects (bucket_id, name, owner_id)
select 'media', '00000000-0000-4000-8000-00000000e2e1/bulk-' || i || '.png', '00000000-0000-4000-8000-00000000e2e1'
from generate_series(1, 58) i;
select is(pg_temp.upload('00000000-0000-4000-8000-00000000e2e1', 'library'), 'DT429', 'the sixty-first file in an hour is refused');
update storage.objects set created_at = now() - interval '61 minutes'
where owner_id = '00000000-0000-4000-8000-00000000e2e1' and name like '%/bulk-%';
select is(pg_temp.upload('00000000-0000-4000-8000-00000000e2e1'), 'ok', 'files older than an hour no longer count');

-- Moderators and server-side writes are exempt.
insert into storage.objects (bucket_id, name, owner_id)
select 'media', '00000000-0000-4000-8000-00000000e2e2/bulk-' || i || '.png', '00000000-0000-4000-8000-00000000e2e2'
from generate_series(1, 60) i;
select is(pg_temp.upload('00000000-0000-4000-8000-00000000e2e2'), 'ok', 'a moderator is not limited');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id)
  select 'media', '00000000-0000-4000-8000-00000000e2e1/server-' || i || '.png', '00000000-0000-4000-8000-00000000e2e1' from generate_series(1, 70) i$$,
  'server-side writes are not limited');

-- Suspended members can't upload.
insert into public.suspensions (user_id, reason, created_by)
values ('00000000-0000-4000-8000-00000000e2e1', 'Upload test', '00000000-0000-4000-8000-00000000e2e2');
update storage.objects set created_at = now() - interval '2 hours' where owner_id = '00000000-0000-4000-8000-00000000e2e1';
select is(pg_temp.upload('00000000-0000-4000-8000-00000000e2e1'), 'DT403', 'a suspended member cannot upload');
select is(pg_temp.upload('00000000-0000-4000-8000-00000000e2e2'), 'ok', 'others still can');

select * from finish();
rollback;

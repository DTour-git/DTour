-- A bio can be up to 200 characters (20261017000058), checked only when it's set or changed, so a
-- longer bio saved before the limit doesn't break the karma and count updates on that profile.
-- e2e1 is a member.
begin;
\ir 00_helpers.sql
select plan(5);

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  format('update public.profiles set bio = %L where id = auth.uid()', repeat('a', 200))), 'ok', 'a 200-character bio is fine');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  format('update public.profiles set bio = %L where id = auth.uid()', repeat('a', 201))), '22001', 'a 201-character bio is refused');
select throws_like(format('update public.profiles set bio = %L where id = %L', repeat('a', 201), '00000000-0000-4000-8000-00000000e2e1'),
  'A bio can be up to 200 characters.', 'with a sentence the member can read');

-- A bio saved before the limit (written here with the trigger off, as old data would be).
alter table public.profiles disable trigger profile_bio_length;
update public.profiles set bio = repeat('b', 300) where id = '00000000-0000-4000-8000-00000000e2e1';
alter table public.profiles enable trigger profile_bio_length;
select lives_ok($$update public.profiles set karma = karma + 10 where id = '00000000-0000-4000-8000-00000000e2e1'$$,
  'other updates to a profile with an older, longer bio still work');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'update public.profiles set boards_seen_at = now() where id = auth.uid()'), 'ok', 'and so do the member''s own');

select * from finish();
rollback;

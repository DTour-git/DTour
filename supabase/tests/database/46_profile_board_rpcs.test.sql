-- The read RPCs behind the Boards page and profiles: board_new_counts, karma_breakdown and
-- karma_this_week, plus the rename_mentions helper a handle change uses.
-- e2e1 is a member, e2e2 the moderator; board ...201 is Campus Buzz.
begin;
\ir 00_helpers.sql
select plan(18);

create function pg_temp.as_user(uid uuid, q text) returns text language plpgsql as $$
declare r text;
begin
  if uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config('request.jwt.claims', pg_temp.claims(uid), true);
    set local role authenticated;
  end if;
  execute q into r;
  reset role;
  return r;
end $$;

-- ── board_new_counts: threads posted since you last opened the Boards page ──
-- now() is fixed for the transaction, so the threads below are newer than "a second ago" and not newer than "now".
insert into public.threads (board_id, author_id, title, body)
select b, '00000000-0000-4000-8000-00000000e2e2'::uuid, 'New since you looked', 'body'
from (values ('00000000-0000-4000-8000-000000000201'::uuid), ('00000000-0000-4000-8000-000000000201'::uuid),
             ((select id from public.boards where id <> '00000000-0000-4000-8000-000000000201' order by sort limit 1))) v(b);
-- boards_seen_at is never null: it starts at sign-up, so a new member sees what was posted since they joined.
update public.profiles set boards_seen_at = now() - interval '1 second' where id = '00000000-0000-4000-8000-00000000e2e1';
update public.profiles set boards_seen_at = now() where id = '00000000-0000-4000-8000-00000000e2e2';

select is(pg_temp.as_user(null, 'select count(*) from public.board_new_counts()'), '0', 'a visitor sees no new-thread counts');
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1',
  $$select n from public.board_new_counts() where board_id = '00000000-0000-4000-8000-000000000201'$$), '2',
  'threads posted since your last visit are counted per board');
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1', 'select sum(n) from public.board_new_counts()'), '3',
  'across every board');
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e2', 'select count(*) from public.board_new_counts()'), '0',
  'each member has their own last visit');
update public.profiles set boards_seen_at = now() where id = '00000000-0000-4000-8000-00000000e2e1';
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1', 'select count(*) from public.board_new_counts()'), '0',
  'opening the Boards page clears them');

-- ── karma_breakdown and karma_this_week ──
delete from public.karma_events where user_id in ('00000000-0000-4000-8000-00000000e2e1', '00000000-0000-4000-8000-00000000e2e2');
insert into public.karma_events (user_id, bucket, amount, reason, created_at) values
  ('00000000-0000-4000-8000-00000000e2e1', 'Campus Buzz', 10, 'upvote', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'Campus Buzz', 25, 'accepted', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'COE Sem 3', 10, 'upvote', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'Rants', 10, 'upvote', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'Rants', -10, 'upvote removed', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'Library uploads', 5, 'upload', now() - interval '8 days'),
  ('00000000-0000-4000-8000-00000000e2e1', 'E', 1, 'x', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'F', 2, 'x', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'G', 3, 'x', now()),
  ('00000000-0000-4000-8000-00000000e2e1', 'H', 4, 'x', now());

select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1',
  $$select string_agg(bucket || '=' || amount, ', ') from public.karma_breakdown('00000000-0000-4000-8000-00000000e2e1')$$),
  'Campus Buzz=35, COE Sem 3=10, Library uploads=5, H=4, G=3, F=2',
  'the breakdown sums each bucket, largest first, top six only');
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1',
  $$select count(*) from public.karma_breakdown('00000000-0000-4000-8000-00000000e2e1') where bucket = 'Rants'$$), '0',
  'a bucket that nets to zero is left out');
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1', $$select public.karma_this_week('00000000-0000-4000-8000-00000000e2e1')$$), '55',
  'this week counts only the last seven days, removals included');
select is(pg_temp.as_user(null,
  $$select string_agg(bucket || '=' || amount, ', ') from public.karma_breakdown('00000000-0000-4000-8000-00000000e2e1')$$),
  'Campus Buzz=35, COE Sem 3=10, Library uploads=5, H=4, G=3, F=2', 'visitors see the same breakdown on a public profile');
select is(pg_temp.as_user(null, $$select public.karma_this_week('00000000-0000-4000-8000-00000000e2e1')$$), '55', 'and the same weekly total');
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1',
  $$select count(*) from public.karma_breakdown('00000000-0000-4000-8000-00000000e2e2')$$), '0', 'someone with no karma has an empty breakdown');
select is(pg_temp.as_user('00000000-0000-4000-8000-00000000e2e1', $$select public.karma_this_week('00000000-0000-4000-8000-00000000e2e2')$$), '0',
  'and zero this week');

-- ── rename_mentions ──
select is(public.rename_mentions('thanks @old.name!', 'old.name', 'new'), 'thanks @new!', 'a mention followed by punctuation is renamed');
select is(public.rename_mentions('@Old.Name, see this', 'old.name', 'new'), '@new, see this', 'at the start, in any case');
select is(public.rename_mentions('@old.name and @old.name.', 'old.name', 'new'), '@new and @new.', 'every mention, including one that ends a sentence');
select is(public.rename_mentions('@old.names @old.name.x @old.name_2', 'old.name', 'new'), '@old.names @old.name.x @old.name_2',
  'longer handles that start the same are left alone');
select is(public.rename_mentions('mail x@old.name or a@@old.name', 'old.name', 'new'), 'mail x@old.name or a@@old.name',
  'so are email addresses');
select is(public.rename_mentions('@oldxname', 'old.name', 'new'), '@oldxname', 'the dot in a handle only matches a dot');

select * from finish();
rollback;

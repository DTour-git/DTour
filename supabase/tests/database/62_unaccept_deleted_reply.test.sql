-- Deleting or removing an accepted answer that stays as "[deleted]" unaccepts it and takes back the
-- +25 karma. e2e1 asks; profile 2 answers; e2e2 is the moderator.
begin;
\ir 00_helpers.sql
select plan(8);

create function pg_temp.karma(u uuid) returns bigint language sql as $$
  select coalesce(sum(amount), 0)::bigint from public.karma_events where user_id = u $$;

insert into public.threads (id, board_id, author_id, kind, title, body)
overriding system value values
  (90621, '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-00000000e2e1', 'question', 'Deleted answer', 'q'),
  (90622, '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-00000000e2e1', 'question', 'Removed answer', 'q');
insert into public.replies (id, thread_id, author_id, body, parent_id)
overriding system value values
  (90621, 90621, '00000000-0000-4000-8000-000000000002', 'answer one', null),
  (90622, 90621, '00000000-0000-4000-8000-00000000e2e1', 'thanks', 90621),
  (90623, 90622, '00000000-0000-4000-8000-000000000002', 'answer two', null),
  (90624, 90622, '00000000-0000-4000-8000-00000000e2e1', 'thanks', 90623);

select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(90621, 90621)');
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(90622, 90623)');
create temp table base as select pg_temp.karma('00000000-0000-4000-8000-000000000002') k;

-- The author deletes their accepted answer; it stays as "[deleted]" because of the comment under it.
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-000000000002', 'select public.delete_reply(90621)'),
  'ok', 'the author deletes their accepted answer');
select ok((select deleted_at is not null from public.replies where id = 90621), 'it stays as [deleted]');
select is((select accepted_reply_id from public.threads where id = 90621), null, 'and is no longer the accepted answer');
select is(pg_temp.karma('00000000-0000-4000-8000-000000000002'), (select k from base) - 25, 'the +25 is taken back');

-- A moderator removes the other one through a report.
insert into public.reports (reporter_id, reply_id, reason) values ('00000000-0000-4000-8000-00000000e2e1', 90623, 'spam');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  format('select public.resolve_report(%s, true)', (select id from public.reports where reply_id = 90623))), 'ok', 'a moderator removes it');
select is((select accepted_reply_id from public.threads where id = 90622), null, 'it is no longer the accepted answer');
select is(pg_temp.karma('00000000-0000-4000-8000-000000000002'), (select k from base) - 50, 'and that +25 is taken back too');

-- A suspended member may still delete their own posts; unaccepting doesn't stand in the way.
insert into public.replies (id, thread_id, author_id, body) overriding system value values
  (90625, 90621, '00000000-0000-4000-8000-000000000002', 'answer three'),
  (90626, 90621, '00000000-0000-4000-8000-00000000e2e1', 'and thanks');
update public.replies set parent_id = 90625 where id = 90626;
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(90621, 90625)');
insert into public.suspensions (user_id, reason) values ('00000000-0000-4000-8000-000000000002', 'Test suspension');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-000000000002', 'select public.delete_reply(90625)'),
  'ok', 'a suspended member can still delete their accepted answer');

select * from finish();
rollback;

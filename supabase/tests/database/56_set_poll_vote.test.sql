-- set_poll_vote (20261017000060) votes or moves a vote in one transaction: the counts follow the
-- vote, and a move that fails leaves the earlier vote in place. e2e1 is a member.
begin;
\ir 00_helpers.sql
select plan(7);

-- A fresh poll with two options, so seed counts don't matter.
insert into public.threads (id, board_id, author_id, kind, title, body) overriding system value
values (900001, (select id from public.boards order by sort limit 1), '00000000-0000-4000-8000-00000000e2e2', 'poll', 'pgTAP poll', 'x');
insert into public.poll_options (id, thread_id, label, sort) overriding system value values (900011, 900001, 'A', 0), (900012, 900001, 'B', 1);
-- An option of another poll, to make a move fail.
insert into public.threads (id, board_id, author_id, kind, title, body) overriding system value
values (900002, (select id from public.boards order by sort limit 1), '00000000-0000-4000-8000-00000000e2e2', 'poll', 'pgTAP other poll', 'x');
insert into public.poll_options (id, thread_id, label, sort) overriding system value values (900021, 900002, 'C', 0);

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.set_poll_vote(900001, 900011)'), 'ok', 'a member votes');
select is((select votes from public.poll_options where id = 900011), 1, 'the option counts the vote');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.set_poll_vote(900001, 900012)'), 'ok', 'and moves it');
select is((select array[(select votes from public.poll_options where id = 900011), (select votes from public.poll_options where id = 900012)]),
  array[0, 1], 'the count moves with it');

select isnt(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.set_poll_vote(900001, 900021)'), 'ok', 'an option from another poll is refused');
select is((select option_id from public.poll_votes where thread_id = 900001 and user_id = '00000000-0000-4000-8000-00000000e2e1'),
  900012::bigint, 'and the earlier vote is still there');

select is(pg_temp.try_as('anon', null, 'select public.set_poll_vote(900001, 900011)'), '42501', 'visitors cannot vote');

select * from finish();
rollback;

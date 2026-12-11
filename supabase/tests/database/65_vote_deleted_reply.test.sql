-- A deleted reply can't be voted on, and its author gets no karma for it; a vote already there can
-- still be taken back. Profile 2 answers, e2e1 votes.
begin;
\ir 00_helpers.sql
select plan(5);

create function pg_temp.karma(u uuid) returns bigint language sql as $$
  select coalesce(sum(amount), 0)::bigint from public.karma_events where user_id = u $$;

insert into public.threads (id, board_id, author_id, title, body)
overriding system value values (90651, '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-00000000e2e1', 'Votes on deleted replies', 'b');
insert into public.replies (id, thread_id, author_id, body, parent_id)
overriding system value values
  (90651, 90651, '00000000-0000-4000-8000-000000000002', 'deleted later', null),
  (90652, 90651, '00000000-0000-4000-8000-00000000e2e1', 'a comment under it', 90651),
  (90653, 90651, '00000000-0000-4000-8000-000000000002', 'voted on, then deleted', null),
  (90654, 90651, '00000000-0000-4000-8000-00000000e2e1', 'a comment under that', 90653);
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.set_reply_vote(90653, 1::smallint)');
update public.replies set deleted_at = now(), body = '[deleted]' where id in (90651, 90653);
create temp table base as select pg_temp.karma('00000000-0000-4000-8000-000000000002') k;

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.set_reply_vote(90651, 1::smallint)'), 'P0001', 'upvoting a deleted reply is refused');
select is(pg_temp.karma('00000000-0000-4000-8000-000000000002'), (select k from base), 'so its author gets no karma');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.set_reply_vote(90653, -1::smallint)'), 'P0001', 'changing a vote on a deleted reply is refused');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.set_reply_vote(90653, 0::smallint)'), 'ok', 'taking a vote back still works');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.set_reply_vote(90652, 1::smallint)'), 'ok', 'a live reply can still be voted on');

select * from finish();
rollback;

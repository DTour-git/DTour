-- accept_reply takes only a live, top-level reply by someone else. e2e1 asks, e2e2 answers.
begin;
\ir 00_helpers.sql
select plan(8);

insert into public.threads (id, board_id, author_id, kind, title, body)
overriding system value values (90611, '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-00000000e2e1', 'question', 'Accept guards', 'q');
insert into public.replies (id, thread_id, author_id, body, parent_id, deleted_at)
overriding system value values
  (90611, 90611, '00000000-0000-4000-8000-00000000e2e2', 'a good answer', null, null),
  (90612, 90611, '00000000-0000-4000-8000-00000000e2e2', 'a comment on it', 90611, null),
  (90613, 90611, '00000000-0000-4000-8000-00000000e2e2', '[removed by a moderator]', null, now());

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(90611, 90613)'),
  'P0001', 'a removed reply cannot be accepted');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(90611, 90612)'),
  'P0001', 'a comment under a reply cannot be accepted');
select is((select accepted_reply_id from public.threads where id = 90611), null, 'nothing was accepted');
select is((select count(*) from public.karma_events where user_id = '00000000-0000-4000-8000-00000000e2e2' and amount = 25 and created_at = now()),
  0::bigint, 'and no accepted-answer karma was given');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(90611, 90611)'),
  'ok', 'a live top-level answer can be accepted');
select is((select accepted_reply_id from public.threads where id = 90611), 90611::bigint, 'and is the accepted answer');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(90611, null)'),
  'ok', 'the asker can still unaccept');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2', 'select public.accept_reply(90611, 90611)'),
  'P0001', 'nobody else can accept');

select * from finish();
rollback;

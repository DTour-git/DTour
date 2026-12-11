-- A Lounge message becomes a thread once. Two calls at the same moment can't be raced inside one
-- test transaction, so this checks the function locks the message before reading it; the PR that
-- added the lock (migration 068) shows the race made two threads without it.
begin;
\ir 00_helpers.sql
select plan(4);

insert into public.lounge_messages (id, room_slug, author_id, body)
overriding system value values
  (90641, (select slug from public.lounge_rooms order by slug limit 1), '00000000-0000-4000-8000-00000000e2e1', 'make me a thread');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.promote_lounge_message(90641, ''00000000-0000-4000-8000-000000000201'', ''From the Lounge'')'),
  'ok', 'the author turns a message into a thread');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  'select public.promote_lounge_message(90641, ''00000000-0000-4000-8000-000000000201'', ''Again'')'),
  'P0001', 'doing it again is refused');
select is((select count(*)::int from public.threads where from_lounge_message_id = 90641), 1, 'so there is one thread');
select ok(pg_get_functiondef('public.promote_lounge_message(bigint, uuid, text)'::regprocedure)
  ~* 'from public\.lounge_messages where id = p_message for update',
  'the message row is locked first, so a second call at the same moment waits and is refused');

select * from finish();
rollback;

-- A report is dealt with once: acting on it again, after another moderator dismissed it or removed
-- the post, is refused and changes nothing. Profile 2 posts, e2e1 reports, e2e2 is the moderator.
begin;
\ir 00_helpers.sql
select plan(10);

insert into public.threads (id, board_id, author_id, title, body)
overriding system value values
  (90631, '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000002', 'Dismissed report', 'b'),
  (90632, '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000002', 'Removed reply', 'b');
insert into public.replies (id, thread_id, author_id, body, parent_id)
overriding system value values
  (90631, 90632, '00000000-0000-4000-8000-000000000002', 'reported reply', null),
  (90632, 90632, '00000000-0000-4000-8000-00000000e2e1', 'a comment under it', 90631);
insert into public.reports (id, reporter_id, thread_id, reply_id, reason)
overriding system value values
  (90631, '00000000-0000-4000-8000-00000000e2e1', 90631, null, 'spam'),
  (90632, '00000000-0000-4000-8000-00000000e2e1', null, 90631, 'spam');

-- One moderator dismisses the thread's report; acting on it again is refused.
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.resolve_report(90631, false)'), 'ok', 'a moderator dismisses a report');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.resolve_report(90631, true)'), 'P0001', 'removing the post afterwards is refused');
select is((select count(*)::int from public.threads where id = 90631), 1, 'so the dismissed post stays');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.resolve_report(90631, false)'), 'P0001', 'dismissing it twice is refused too');

-- A reply with a comment under it is removed in place; dismissing its report afterwards is refused.
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.resolve_report(90632, true)'), 'ok', 'a moderator removes a reported reply');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.resolve_report(90632, false)'), 'P0001', 'dismissing it afterwards is refused');
select is((select status from public.reports where id = 90632), 'removed', 'the report stays removed');

-- A report whose post was removed, and the report with it, is refused with a sentence too.
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.resolve_report(90699, false)'), 'P0001', 'a report that is gone is refused');

-- An open report still works both ways.
insert into public.reports (id, reporter_id, thread_id, reason)
overriding system value values (90633, '00000000-0000-4000-8000-00000000e2e2', 90631, 'other');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.resolve_report(90633, true)'), 'ok', 'a new report on the post can still remove it');
select is((select count(*)::int from public.threads where id = 90631), 0, 'and the post is gone');

select * from finish();
rollback;

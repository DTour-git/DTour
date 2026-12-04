-- Write guards that had no test: what an author can't change on their own
-- thread, reply or Lounge message (tg_thread_guard, tg_reply_guard,
-- tg_lounge_guard and the edit policies), and server-only tables members can't
-- write at all (sign-up domains, reserved handles, karma, downloads,
-- notifications, activity). Counters on places, uploads, guides and teams are
-- in 15, poll options in 17, society posts in 10, profiles in 32.
begin;
\ir 00_helpers.sql
select plan(36);

create function pg_temp.student(q text) returns text language sql as $$
  select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', q)
$$;
create function pg_temp.student_rows(q text) returns bigint language sql as $$
  select pg_temp.count_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', q)
$$;

insert into public.threads (id, board_id, author_id, title, body, score, reply_count, created_at)
overriding system value values
  (94401, '00000000-0000-4000-8000-000000000231', '00000000-0000-4000-8000-00000000e2e1', 'Guarded thread', 'body', 3, 0, '2026-01-01'),
  (94402, '00000000-0000-4000-8000-000000000231', '00000000-0000-4000-8000-00000000e2e2', 'Someone else''s thread', 'body', 0, 0, now());
insert into public.replies (id, thread_id, author_id, body, score, created_at)
overriding system value values
  (94411, 94401, '00000000-0000-4000-8000-00000000e2e1', 'guarded reply', 2, '2026-01-01'),
  (94412, 94401, '00000000-0000-4000-8000-00000000e2e2', 'other reply', 0, now());
insert into public.lounge_messages (id, room_slug, author_id, body, created_at)
overriding system value values (94421, 'global', '00000000-0000-4000-8000-00000000e2e1', 'guarded message', '2026-01-01');

-- ── Threads ──
select is(pg_temp.student($q$update public.threads set score = 999, reply_count = 999, accepted_reply_id = 94412,
  is_demo = true, board_id = '00000000-0000-4000-8000-000000000241', kind = 'news', created_at = '2020-01-01',
  title = 'Edited title' where id = 94401$q$), 'ok', 'an author can edit their thread');
select is((select (score, reply_count, accepted_reply_id, is_demo, board_id, kind, created_at, title)::text from public.threads where id = 94401),
  (3, 2, null::bigint, false, '00000000-0000-4000-8000-000000000231'::uuid, 'thread', '2026-01-01'::timestamptz, 'Edited title')::text,
  'but only the title changed: score, reply count (2 from the trigger), accepted answer, board, kind and date stay');
select ok((select edited_at is not null from public.threads where id = 94401), 'the edit is stamped');
select is(pg_temp.student($q$update public.threads set author_id = '00000000-0000-4000-8000-00000000e2e2' where id = 94401$q$), '42501',
  'an author cannot hand their thread to someone else');
select is(pg_temp.student_rows($q$with u as (update public.threads set author_id = '00000000-0000-4000-8000-00000000e2e1' where id = 94402 returning 1) select count(*) from u$q$), 0::bigint,
  'nor take over someone else''s');

-- ── Replies ──
select is(pg_temp.student($q$update public.replies set score = 999, thread_id = 94402, is_demo = true, created_at = '2020-01-01',
  body = 'edited reply' where id = 94411$q$), 'ok', 'an author can edit their reply');
select is((select (score, thread_id, is_demo, created_at, body)::text from public.replies where id = 94411),
  (2, 94401::bigint, false, '2026-01-01'::timestamptz, 'edited reply')::text,
  'but score, thread, demo flag and date stay');
select is(pg_temp.student($q$update public.replies set author_id = '00000000-0000-4000-8000-00000000e2e2' where id = 94411$q$), '42501',
  'an author cannot hand their reply to someone else');
select is(pg_temp.student_rows($q$with u as (update public.replies set body = 'hijacked' where id = 94412 returning 1) select count(*) from u$q$), 0::bigint,
  'nor edit someone else''s');

-- ── Lounge ──
select is(pg_temp.student($q$update public.lounge_messages set promoted_thread_id = 94402, is_demo = true, room_slug = 'coe-28',
  created_at = '2020-01-01', body = 'edited message' where id = 94421$q$), 'ok', 'an author can edit their Lounge message');
select is((select (promoted_thread_id, is_demo, room_slug, created_at, body)::text from public.lounge_messages where id = 94421),
  (null::bigint, false, 'global', '2026-01-01'::timestamptz, 'edited message')::text,
  'but the promotion link, demo flag, room and date stay');
select is(pg_temp.student($q$update public.lounge_messages set author_id = '00000000-0000-4000-8000-00000000e2e2' where id = 94421$q$), '42501',
  'an author cannot hand their message to someone else');
select is(pg_temp.student($q$insert into public.lounge_messages (room_slug, author_id, body, promoted_thread_id)
  values ('global', '00000000-0000-4000-8000-00000000e2e1', 'fake promotion', 94402)$q$), '42501',
  'a new message cannot claim it was promoted to a thread');

-- ── Server-set times on new rows (migration 51) ──
-- 05 covers threads and replies, 10 society posts, 15 places, uploads, guides and teams.
-- Every other table a member inserts into takes its time from the server too, so nobody
-- can date a message into the future to pin it to the end of the Lounge, or reorder the
-- moderator queue, a talk page or a team's requests. Review fields start empty.
insert into public.teams (id, owner_id, category, event_name, title)
overriding system value values (94431, '00000000-0000-4000-8000-00000000e2e2', 'hackathon', 'Guard hackathon', 'Guard team');

select is(pg_temp.student($q$insert into public.lounge_messages (room_slug, author_id, body, created_at, is_demo)
  values ('global', '00000000-0000-4000-8000-00000000e2e1', 'from the future', '2099-01-01', true)$q$), 'ok', 'a member can post in the Lounge');
select is(pg_temp.student($q$insert into public.wiki_talk (article_id, author_id, body, created_at)
  values ((select id from public.wiki_articles where status = 'published' limit 1), '00000000-0000-4000-8000-00000000e2e1', 'talk from the future', '2099-01-01')$q$), 'ok', 'a member can post on a talk page');
select is(pg_temp.student($q$insert into public.reports (reporter_id, thread_id, reason, created_at, reviewed_at)
  values ('00000000-0000-4000-8000-00000000e2e1', 94402, 'spam', '2099-01-01', '2099-01-01')$q$), 'ok', 'a member can file a report');
select is(pg_temp.student($q$insert into public.wiki_revisions (article_id, editor_id, summary, body, status, created_at, reviewed_at, review_note, ai_verdict)
  values ((select id from public.wiki_articles where status = 'published' limit 1), '00000000-0000-4000-8000-00000000e2e1',
          'edit from the future', 'text', 'suggested', '2099-01-01', '2099-01-01', 'looks fine', '{"ok": true}')$q$), 'ok', 'a member can suggest a wiki edit');
select is(pg_temp.student($q$insert into public.team_requests (team_id, user_id, created_at)
  values (94431, '00000000-0000-4000-8000-00000000e2e1', '2000-01-01')$q$), 'ok', 'a member can ask to join a team');
select is(pg_temp.student($q$insert into public.saves (thread_id, user_id, created_at)
  values (94402, '00000000-0000-4000-8000-00000000e2e1', '2099-01-01')$q$), 'ok', 'a member can save a thread');
select is(pg_temp.student($q$insert into public.rsvps (post_id, user_id, created_at)
  values ((select id from public.society_posts p where not exists (select 1 from public.rsvps r
            where r.post_id = p.id and r.user_id = '00000000-0000-4000-8000-00000000e2e1') order by id limit 1),
          '00000000-0000-4000-8000-00000000e2e1', '2099-01-01')$q$), 'ok', 'a member can RSVP');
select is(pg_temp.student($q$insert into public.board_members (board_id, user_id, created_at)
  values ((select id from public.boards b where not exists (select 1 from public.board_members m
            where m.board_id = b.id and m.user_id = '00000000-0000-4000-8000-00000000e2e1') order by id limit 1),
          '00000000-0000-4000-8000-00000000e2e1', '2099-01-01')$q$), 'ok', 'a member can join a board');

select is((select created_at from public.lounge_messages where body = 'from the future'), now(),
  'the server sets a Lounge message''s time');
select ok((select not is_demo from public.lounge_messages where body = 'from the future'),
  'a member cannot mark a Lounge message as demo content');
select is((select created_at from public.wiki_talk where body = 'talk from the future'), now(),
  'the server sets a talk post''s time');
select is((select (created_at, reviewed_at)::text from public.reports where thread_id = 94402),
  (now(), null::timestamptz)::text, 'the server sets a report''s time, and it starts unreviewed');
select is((select (created_at, reviewed_at, review_note, ai_verdict)::text from public.wiki_revisions where summary = 'edit from the future'),
  (now(), null::timestamptz, null::text, null::jsonb)::text, 'the server sets a suggested edit''s time, and review fields start empty');
select is((select created_at from public.team_requests where team_id = 94431), now(),
  'the server sets a team request''s time');
select is((select created_at from public.saves where thread_id = 94402 and user_id = '00000000-0000-4000-8000-00000000e2e1'), now(),
  'the server sets a save''s time');
select is((select max(created_at) from public.rsvps where user_id = '00000000-0000-4000-8000-00000000e2e1'), now(),
  'the server sets an RSVP''s time, not one in the future');
select is((select max(created_at) from public.board_members where user_id = '00000000-0000-4000-8000-00000000e2e1'), now(),
  'the server sets a board join''s time, not one in the future');

-- ── Server-only tables ──
select is(pg_temp.student($q$insert into public.allowed_email_domains (domain) values ('gmail.com')$q$), '42501',
  'a member cannot allow another email domain');
select is(pg_temp.try_as('anon', null, $q$insert into public.allowed_email_domains (domain) values ('gmail.com')$q$), '42501',
  'nor can a visitor');
select is(pg_temp.student_rows($q$with d as (delete from public.reserved_handles returning 1) select count(*) from d$q$), 0::bigint,
  'a member cannot free a reserved handle');
select is(pg_temp.student($q$insert into public.karma_events (user_id, bucket, amount, reason)
  values ('00000000-0000-4000-8000-00000000e2e1', 'answers', 1000, 'free karma')$q$), '42501',
  'a member cannot give themselves karma');
select is(pg_temp.student($q$insert into public.notifications (user_id, kind, text, route)
  values ('00000000-0000-4000-8000-00000000e2e2', 'reply', 'phish', 'https://example.com')$q$), '42501',
  'a member cannot send someone a notification');
select is(pg_temp.student($q$insert into public.activities (user_id, kind, kicker, title, route)
  values ('00000000-0000-4000-8000-00000000e2e2', 'thread', 'x', 'fake activity', '/')$q$), '42501',
  'a member cannot write someone''s activity feed');

select * from finish();
rollback;

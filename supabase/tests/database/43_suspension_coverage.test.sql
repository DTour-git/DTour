-- Suspension coverage. The catalog half checks every table members can write
-- against the block_suspended / block_suspended_delete trigger lists, so a new
-- table fails here until it is added to a trigger or, for private housekeeping,
-- to the allowlist below. The behaviour half covers write paths 37/38 don't:
-- the security definer RPCs (they bypass RLS, so only the trigger stops them)
-- and the rest of the interaction tables.
begin;
\ir 00_helpers.sql
select plan(22);

-- ── Catalog ──
create temp view member_writes as
  select distinct tablename::text as t, cmd from pg_policies
  where schemaname = 'public' and roles && array['authenticated', 'public']::name[] and cmd <> 'SELECT';

-- Private housekeeping a suspension allows (AGENTS.md → Suspensions). board_members is joining or
-- leaving a board: it isn't in the documented list, so it's flagged in the PR rather than decided here.
select set_eq($q$
  select t from member_writes where cmd in ('INSERT', 'UPDATE', 'ALL')
  except
  select c.relname::text from pg_trigger g join pg_class c on c.oid = g.tgrelid where tgname = 'block_suspended' and not tgisinternal
  $q$, array['board_members', 'device_push_tokens', 'drafts', 'notifications', 'saves'],
  'every table members insert into or update has block_suspended, except housekeeping');

-- Tables whose delete policy reaches other people's rows must have block_suspended_delete.
-- The rest may only delete the member's own rows, which a suspension allows.
select set_eq($q$
  select t from member_writes where cmd in ('DELETE', 'ALL')
  except
  select c.relname::text from pg_trigger g join pg_class c on c.oid = g.tgrelid where tgname = 'block_suspended_delete' and not tgisinternal
  $q$, array['board_members', 'device_push_tokens', 'drafts', 'place_hearts',
             'poll_votes', 'reply_votes', 'rsvps', 'saves', 'team_requests',
             'thread_votes', 'wiki_feedback'],
  'every table where members delete has block_suspended_delete, except owner-only rows');

select is_empty($q$
  select tablename || ' ' || policyname || ': ' || coalesce(qual, '') from pg_policies
  where schemaname = 'public' and cmd in ('DELETE', 'ALL')
    and tablename in ('board_members', 'device_push_tokens', 'drafts', 'place_hearts', 'poll_votes', 'reply_votes',
                      'rsvps', 'saves', 'team_requests', 'thread_votes', 'wiki_feedback')
    -- auth.uid() bare or wrapped as (select auth.uid()), which Postgres shows as ( SELECT auth.uid() AS uid).
    and qual !~ '^\(*user_id = (auth\.uid\(\)|\( SELECT auth\.uid\(\) AS uid\))\)'
  $q$, 'and those tables really only let members delete their own rows');

-- The delete trigger's argument names a real owner column (empty = moderator-only tables).
select is_empty($q$
  select tgrelid::regclass::text from pg_trigger t
  where tgname = 'block_suspended_delete' and tgnargs > 0
    and not exists (select 1 from pg_attribute a where a.attrelid = t.tgrelid and not a.attisdropped
                    and a.attname = split_part(encode(t.tgargs, 'escape'), '\000', 1))
  $q$, 'block_suspended_delete names an owner column that exists');

-- ── Setup: e2e2 owns a thread, team and guide; e2e1 is then suspended ──
insert into public.threads (id, board_id, author_id, title, body, kind)
overriding system value values
  (94301, '00000000-0000-4000-8000-000000000231', '00000000-0000-4000-8000-00000000e2e1', 'Suspended author thread', 'body', 'thread'),
  (94302, '00000000-0000-4000-8000-000000000231', '00000000-0000-4000-8000-00000000e2e2', 'Other thread', 'body', 'poll');
insert into public.replies (id, thread_id, author_id, body)
overriding system value values (94311, 94301, '00000000-0000-4000-8000-00000000e2e2', 'an answer');
insert into public.poll_options (id, thread_id, label)
overriding system value values (94321, 94302, 'Option A');
insert into public.teams (id, owner_id, category, event_name, title)
overriding system value values (94331, '00000000-0000-4000-8000-00000000e2e1', 'hackathon', 'Test hackathon', 'Suspended owner team');
insert into public.team_requests (team_id, user_id) values (94331, '00000000-0000-4000-8000-00000000e2e2');
insert into public.lounge_messages (id, room_slug, author_id, body)
overriding system value values (94341, 'global', '00000000-0000-4000-8000-00000000e2e1', 'promote this');
insert into public.library_items (id, subject_code, kind, title, uploader_id)
overriding system value values (94351, (select code from public.subjects limit 1), 'notes', 'Suspension test notes', '00000000-0000-4000-8000-00000000e2e2');

insert into public.suspensions (user_id, reason) values ('00000000-0000-4000-8000-00000000e2e1', 'Coverage test');

create function pg_temp.student(q text) returns text language sql as $$
  select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', q)
$$;

-- ── Security definer RPCs: RLS doesn't stop these, the trigger must ──
select is(pg_temp.student('select public.accept_reply(94301, 94311)'), 'DT403',
  'a suspended member cannot accept an answer');
select is(pg_temp.student($q$select public.review_team_request(94331, '00000000-0000-4000-8000-00000000e2e2', true, null)$q$), 'DT403',
  'a suspended owner cannot accept a team request');
select is((select status from public.team_requests where team_id = 94331), 'pending',
  'the request is still pending');
select is(pg_temp.student($q$select public.promote_lounge_message(94341, '00000000-0000-4000-8000-000000000231', 'Promoted')$q$), 'DT403',
  'a suspended member cannot turn a Lounge message into a thread');

-- ── Interaction tables 37 doesn't cover ──
select is(pg_temp.student('select public.toggle_rsvp(1)'), 'DT403', 'cannot RSVP');
select is(pg_temp.student($q$insert into public.poll_votes (thread_id, option_id, user_id) values (94302, 94321, '00000000-0000-4000-8000-00000000e2e1')$q$), 'DT403',
  'cannot vote in a poll');
select is(pg_temp.student($q$insert into public.reports (reporter_id, thread_id, reason) values ('00000000-0000-4000-8000-00000000e2e1', 94302, 'spam')$q$), 'DT403',
  'cannot file a report');
select is(pg_temp.student($q$insert into public.wiki_talk (article_id, author_id, body) values ((select id from public.wiki_articles where status = 'published' limit 1), '00000000-0000-4000-8000-00000000e2e1', 'talk')$q$), 'DT403',
  'cannot post on a guide''s talk page');
select is(pg_temp.student($q$insert into public.wiki_feedback (article_id, user_id, useful) values ((select id from public.wiki_articles where status = 'published' limit 1), '00000000-0000-4000-8000-00000000e2e1', true)$q$), 'DT403',
  'cannot mark a guide useful');
select is(pg_temp.student($q$insert into public.places (author_id, name, category) values ('00000000-0000-4000-8000-00000000e2e1', 'Suspended place', 'canteen')$q$), 'DT403',
  'cannot recommend a place');
select is(pg_temp.student($q$insert into public.library_items (subject_code, kind, title, uploader_id) values ((select code from public.subjects limit 1), 'notes', 'x', '00000000-0000-4000-8000-00000000e2e1')$q$), 'DT403',
  'cannot upload to the library');
select is(pg_temp.student($q$update public.teams set title = 'Renamed' where id = 94331$q$), 'DT403',
  'cannot edit a team they own');

-- ── Housekeeping still works ──
select is(pg_temp.student($q$insert into public.drafts (user_id, kind, title) values ('00000000-0000-4000-8000-00000000e2e1', 'thread', 'later')$q$), 'ok',
  'they can still keep a draft');
select is(pg_temp.student($q$select public.register_push_token('ExponentPushToken[suspension-coverage]', 'android')$q$), 'ok',
  'they can still register their phone');
select is(pg_temp.student('select public.record_download(94351)'), 'ok',
  'they can still download from the library');
select is(pg_temp.student($q$delete from public.team_requests where user_id = '00000000-0000-4000-8000-00000000e2e1'$q$), 'ok',
  'they can still withdraw their own request');
select is(pg_temp.student('select public.export_my_data()'), 'ok',
  'they can still export their data');

-- Lifting the suspension restores RPC writes.
update public.suspensions set lifted_at = now() where user_id = '00000000-0000-4000-8000-00000000e2e1';
select is(pg_temp.student('select public.accept_reply(94301, 94311)'), 'ok',
  'once lifted, they can accept an answer again');

select * from finish();
rollback;

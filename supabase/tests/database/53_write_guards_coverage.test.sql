-- Two catalog checks that keep new tables and views honest:
-- 1. Every table members can insert into either has a rate_limit trigger (AGENTS.md → Rate limits)
--    or is listed below with the reason it doesn't need one. A new table fails until it's one or
--    the other.
-- 2. Every view in public runs with the caller's rights (security_invoker), so it can't read past
--    the row level security of the tables under it.
begin;
\ir 00_helpers.sql
select plan(3);

create temp view member_inserts as
  select distinct tablename::text as t from pg_policies
  where schemaname = 'public' and cmd in ('INSERT', 'ALL') and roles && array['authenticated', 'public']::name[];
create temp view rate_limited as
  select distinct c.relname::text as t from pg_trigger g join pg_class c on c.oid = g.tgrelid
  where c.relnamespace = 'public'::regnamespace and g.tgfoid = 'public.tg_rate_limit'::regproc and not g.tgisinternal;

-- The table in AGENTS.md → Rate limits.
select set_eq('select t from rate_limited',
  array['library_items', 'lounge_messages', 'places', 'replies', 'reports', 'society_posts', 'team_requests',
        'teams', 'threads', 'wiki_articles', 'wiki_revisions', 'wiki_talk'],
  'the rate-limited tables are the ones AGENTS.md lists');

select set_eq('select t from member_inserts except select t from rate_limited',
  array[
    -- One row per member per thing (a vote, a save, a heart, an RSVP, joining or following).
    'board_members', 'place_hearts', 'poll_votes', 'reply_votes', 'rsvps', 'saves', 'thread_votes',
    'wiki_feedback', 'team_members',
    -- Moderators, admins or society leads only.
    'campus_events', 'deadlines', 'exam_windows', 'lounge_rooms', 'societies', 'society_members',
    -- Private housekeeping, never shown to anyone else.
    'device_push_tokens', 'drafts',
    -- Parts of the member's own poll or team, which is itself rate-limited.
    'poll_options', 'team_roles'],
  'every other table members insert into is listed with a reason');

select is_empty($q$
  select c.relname::text from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
    and not coalesce(c.reloptions @> array['security_invoker=on'] or c.reloptions @> array['security_invoker=true'], false)
$q$, 'every public view runs with the caller''s rights');

select * from finish();
rollback;

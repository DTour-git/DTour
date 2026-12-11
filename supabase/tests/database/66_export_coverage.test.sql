-- "Download my data" covers every table that belongs to a member, and only the member's own rows.
-- A new table with a reference to profiles has to be exported by that column, or listed below
-- with the reason it is left out.
begin;
\ir 00_helpers.sql
select plan(6);

create temp table exported(ref text) on commit drop;
insert into exported values
  ('threads.author_id'), ('replies.author_id'), ('thread_votes.user_id'), ('reply_votes.user_id'),
  ('poll_votes.user_id'), ('suspensions.user_id'), ('lounge_messages.author_id'), ('wiki_articles.started_by'),
  ('wiki_revisions.editor_id'), ('wiki_talk.author_id'), ('wiki_feedback.user_id'), ('society_posts.author_id'),
  ('society_members.user_id'), ('rsvps.user_id'), ('places.author_id'), ('place_hearts.user_id'),
  ('library_items.uploader_id'), ('library_downloads.user_id'), ('teams.owner_id'), ('team_members.user_id'),
  ('team_requests.user_id'), ('saves.user_id'), ('drafts.user_id'), ('board_members.user_id'),
  ('notifications.user_id'), ('karma_events.user_id'), ('badges.user_id'), ('handle_history.user_id'),
  ('activities.user_id'), ('reports.reporter_id');
create temp table left_out(ref text) on commit drop;
insert into left_out values
  ('device_push_tokens.user_id'),          -- device secrets
  ('rate_limit_hits.user_id'),             -- internal ledger
  ('event_reminder_deliveries.user_id'),   -- internal bookkeeping
  ('notification_upvoters.actor_id'),      -- other people's votes
  ('notifications.actor_id'),              -- who acted, shown inside the member's own notifications
  ('reports.reviewed_by'), ('wiki_articles.reviewed_by'), ('wiki_articles.checked_by'),
  ('wiki_revisions.reviewed_by'), ('suspensions.created_by'), ('suspensions.lifted_by'),
  ('team_roles.filled_by');                -- the team, exported through team_members, shows it

create temp table refs on commit drop as
select cl.relname || '.' || a.attname as ref
from pg_constraint c
join pg_class cl on cl.oid = c.conrelid
join pg_namespace n on n.oid = cl.relnamespace
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and n.nspname = 'public' and c.confrelid = 'public.profiles'::regclass;

select is((select array_agg(ref order by ref) from refs where ref not in (select ref from exported) and ref not in (select ref from left_out)),
  null, 'every reference to profiles is exported or listed as left out');
select is((select array_agg(e.ref order by e.ref) from exported e
           where pg_get_functiondef('public.export_my_data()'::regprocedure) !~
                 ('public\.' || split_part(e.ref, '.', 1) || ' \w+ where \w+\.' || split_part(e.ref, '.', 2) || ' = uid')),
  null, 'export_my_data reads each exported table by its owner column');

-- The member's own rows are in it, and nobody else's.
insert into public.lounge_messages (id, room_slug, author_id, body)
overriding system value values
  (90661, (select slug from public.lounge_rooms order by slug limit 1), '00000000-0000-4000-8000-00000000e2e1', 'mine to export'),
  (90662, (select slug from public.lounge_rooms order by slug limit 1), '00000000-0000-4000-8000-000000000002', 'not mine');
insert into public.drafts (user_id, kind, title, body) values ('00000000-0000-4000-8000-00000000e2e1', 'thread', 'Draft to export', 'b');

create temp table out_ on commit drop as select null::jsonb j;
grant all on out_ to authenticated;
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'update out_ set j = public.export_my_data()');
select ok((select j->'lounge_messages' @> '[{"id": 90661}]' from out_), 'the member''s Lounge message is exported');
select ok((select not (j->'lounge_messages' @> '[{"id": 90662}]') from out_), 'someone else''s is not');
select ok((select j->'drafts' @> '[{"title": "Draft to export"}]' from out_), 'drafts are exported');
select ok((select not (j->'reports_filed' ? 'reviewed_by') and jsonb_typeof(j->'reports_filed') = 'array' from out_),
  'reports filed are exported without the reviewer');

select * from finish();
rollback;

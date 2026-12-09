-- The check constraints dbErrorMessage() in packages/shared/src/api.ts words by name (CHECK_MESSAGES).
-- If one is renamed or dropped, members would get the generic "doesn't fit" line instead of the limit,
-- so each must still exist on its table. packages/shared/src/api.constraints.test.ts checks that this
-- list and CHECK_MESSAGES name the same constraints.
begin;
\ir 00_helpers.sql
select plan(7);

select ok(exists (select 1 from pg_constraint where conname = c and conrelid = t::regclass and contype = 'c'), format('%s on %s', c, t))
from (values
  ('replies_body_check', 'public.replies'),
  ('threads_title_check', 'public.threads'),
  ('lounge_messages_body_check', 'public.lounge_messages'),
  ('wiki_talk_body_length', 'public.wiki_talk'),
  ('reports_details_check', 'public.reports'),
  ('suspensions_reason_check', 'public.suspensions'),
  ('society_members_role_length', 'public.society_members')
) v(c, t);

select * from finish();
rollback;

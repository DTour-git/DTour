-- Rate limits on library uploads, society posts, new teams and wiki talk (20261017000052).
-- e2e1 is a member, e2e2 the moderator. Wiki article 1 is a published guide.
begin;
\ir 00_helpers.sql
select plan(9);

delete from public.rate_limit_hits where user_id in ('00000000-0000-4000-8000-00000000e2e1', '00000000-0000-4000-8000-00000000e2e2');

-- How many of n runs of sql succeed for that user.
create function pg_temp.ok_count(uid uuid, q text, n int) returns bigint language sql as $$
  select count(*) filter (where pg_temp.try_as('authenticated', uid, q) = 'ok') from generate_series(1, n)
$$;

-- Library uploads: 20 an hour.
select is(pg_temp.ok_count('00000000-0000-4000-8000-00000000e2e1', $$insert into public.library_items (subject_code, kind, title, storage_path, uploader_id)
  values ('CO201', 'notes', 'Notes', '00000000-0000-4000-8000-00000000e2e1/CO201/' || gen_random_uuid() || '.pdf', '00000000-0000-4000-8000-00000000e2e1')$$, 21),
  20::bigint, 'twenty library uploads an hour go through, the twenty-first does not');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', $$insert into public.library_items (subject_code, kind, title, storage_path, uploader_id)
  values ('CO201', 'notes', 'Notes', '00000000-0000-4000-8000-00000000e2e1/CO201/late.pdf', '00000000-0000-4000-8000-00000000e2e1')$$),
  'DT429', 'and is refused with SQLSTATE DT429');

-- Society posts: 10 an hour, for a member who may post as the society.
insert into public.society_members (society_id, user_id, can_post)
select id, '00000000-0000-4000-8000-00000000e2e1'::uuid, true from public.societies order by slug limit 1
on conflict (society_id, user_id) do update set can_post = true;
select is(pg_temp.ok_count('00000000-0000-4000-8000-00000000e2e1', $$insert into public.society_posts (society_id, author_id, kind, title, when_label)
  values ((select id from public.societies order by slug limit 1), '00000000-0000-4000-8000-00000000e2e1', 'event', 'Event', 'tonight')$$, 11),
  10::bigint, 'ten society posts an hour go through, the eleventh does not');

-- New teams: 5 an hour.
select is(pg_temp.ok_count('00000000-0000-4000-8000-00000000e2e1', $$insert into public.teams (owner_id, category, event_name, title)
  values ('00000000-0000-4000-8000-00000000e2e1', 'hackathon', 'Event', 'Team')$$, 6),
  5::bigint, 'five new teams an hour go through, the sixth does not');

-- Wiki talk: 30 per 10 minutes.
select is(pg_temp.ok_count('00000000-0000-4000-8000-00000000e2e1', $$insert into public.wiki_talk (article_id, author_id, body)
  values (1, '00000000-0000-4000-8000-00000000e2e1', 'A comment')$$, 31),
  30::bigint, 'thirty wiki talk comments in ten minutes go through, the thirty-first does not');

-- Deleting your own posts doesn't hand the budget back.
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', $$delete from public.teams where owner_id = '00000000-0000-4000-8000-00000000e2e1'$$);
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', $$insert into public.teams (owner_id, category, event_name, title)
  values ('00000000-0000-4000-8000-00000000e2e1', 'hackathon', 'Event', 'Team')$$),
  'DT429', 'deleting your teams does not reset the limit');

-- After the window it works again.
update public.rate_limit_hits set at = at - interval '2 hours' where user_id = '00000000-0000-4000-8000-00000000e2e1'::uuid and action = 'teams';
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', $$insert into public.teams (owner_id, category, event_name, title)
  values ('00000000-0000-4000-8000-00000000e2e1', 'hackathon', 'Event', 'Team')$$),
  'ok', 'a new team goes through once the hour has passed');

-- Moderators are exempt.
select is(pg_temp.ok_count('00000000-0000-4000-8000-00000000e2e2', $$insert into public.wiki_talk (article_id, author_id, body)
  values (1, '00000000-0000-4000-8000-00000000e2e2', 'A comment')$$, 35),
  35::bigint, 'a moderator is not limited');

-- Each table keeps its own budget.
select is((select count(distinct action) from public.rate_limit_hits where user_id = '00000000-0000-4000-8000-00000000e2e1'::uuid),
  4::bigint, 'uploads, society posts, teams and talk are counted separately');

select * from finish();
rollback;

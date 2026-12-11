-- create_wiki_article starts a guide and its first revision together: both or neither.
-- e2e1 is a member, e2e2 a moderator.
begin;
\ir 00_helpers.sql
select plan(10);

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  $q$select public.create_wiki_article('test-60-member', 'Member guide', 'one two three')$q$), 'ok', 'a member starts a guide');
select is((select status from public.wiki_articles where slug = 'test-60-member'), 'pending', 'it waits for review');
select is((select started_by from public.wiki_articles where slug = 'test-60-member'),
  '00000000-0000-4000-8000-00000000e2e1'::uuid, 'started by the caller');
select is((select r.status || ' ' || r.delta_words || ' ' || r.editor_id from public.wiki_revisions r join public.wiki_articles a on a.id = r.article_id where a.slug = 'test-60-member'),
  'suggested 3 00000000-0000-4000-8000-00000000e2e1', 'with its first revision, suggested');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  $q$select public.create_wiki_article('test-60-mod', 'Moderator guide', 'body')$q$), 'ok', 'a moderator starts a guide');
select is((select a.status || ' ' || r.status from public.wiki_revisions r join public.wiki_articles a on a.id = r.article_id where a.slug = 'test-60-mod'),
  'published published', 'which is published at once');

-- If the revision can't be saved, the guide isn't either.
create function pg_temp.refuse() returns trigger language plpgsql as $$ begin raise exception 'refused for the test'; end $$;
create trigger test_refuse before insert on public.wiki_revisions for each row execute function pg_temp.refuse();
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  $q$select public.create_wiki_article('test-60-half', 'Half guide', 'body')$q$), 'P0001', 'a refused revision fails the call');
select is((select count(*) from public.wiki_articles where slug = 'test-60-half'), 0::bigint, 'and leaves no guide behind');
drop trigger test_refuse on public.wiki_revisions;

select isnt(pg_temp.try_as('anon', null, $q$select public.create_wiki_article('test-60-anon', 'Anon guide', 'body')$q$), 'ok',
  'visitors cannot start a guide');
select is((select count(*) from public.wiki_articles where slug = 'test-60-anon'), 0::bigint, 'and nothing is saved');

select * from finish();
rollback;

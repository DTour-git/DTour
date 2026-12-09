-- wiki_editor_count(): distinct people with a published revision, the same for every caller.
-- e2e1 is a member.
begin;
\ir 00_helpers.sql
select plan(5);

-- What the count should become once e2e1 has published revisions: one more, unless they already had one.
create temp table expected as
select (public.wiki_editor_count()
     + case when exists (select 1 from public.wiki_revisions
                         where editor_id = '00000000-0000-4000-8000-00000000e2e1' and status = 'published')
            then 0 else 1 end)::bigint as n;

-- Two published revisions by the same editor, and a suggested one.
insert into public.wiki_revisions (article_id, editor_id, summary, body, status)
select a.id, '00000000-0000-4000-8000-00000000e2e1', 'e2e', 'body', s
from (select id from public.wiki_articles where status = 'published' order by id limit 1) a,
     (values ('published'), ('published'), ('suggested')) v(s);

select is(public.wiki_editor_count()::bigint, (select n from expected), 'two published revisions by one editor count once');
select is(pg_temp.count_as('anon', null, 'select public.wiki_editor_count()'), (select n from expected),
  'a visitor gets the same count');
select is(pg_temp.count_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.wiki_editor_count()'),
  (select n from expected), 'the editor, who can also see their suggested revision, gets the same count');
select ok(has_function_privilege('anon', 'public.wiki_editor_count()', 'execute'), 'visitors may call it');
select is(
  (select prosecdef from pg_proc where oid = 'public.wiki_editor_count()'::regprocedure), false,
  'it runs as the caller, so RLS applies'
);

select * from finish();
rollback;

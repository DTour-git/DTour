-- A suggested wiki edit is reviewed once: a second review is refused and changes nothing.
-- e2e1 writes the guide and suggests the edits, e2e2 is the moderator.
begin;
\ir 00_helpers.sql
select plan(7);

insert into public.wiki_articles (id, slug, title, body, started_by, status)
overriding system value values (90591, 'test-59-live', 'Reviewed once', 'LIVE BODY', '00000000-0000-4000-8000-00000000e2e1', 'published');
insert into public.wiki_revisions (id, article_id, editor_id, summary, body, status)
overriding system value values
  (90591, 90591, '00000000-0000-4000-8000-00000000e2e1', 'rejected edit', 'REJECTED BODY', 'suggested'),
  (90592, 90591, '00000000-0000-4000-8000-00000000e2e1', 'approved edit', 'APPROVED BODY', 'suggested');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_wiki_revision(90591, false, ''no'')'), 'ok', 'a moderator rejects an edit');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_wiki_revision(90591, true)'), 'P0001', 'approving it afterwards is refused');
select is((select status from public.wiki_revisions where id = 90591), 'rejected', 'the edit stays rejected');
select is((select body from public.wiki_articles where id = 90591), 'LIVE BODY', 'and the guide is unchanged');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_wiki_revision(90592, true)'), 'ok', 'a moderator approves an edit');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_wiki_revision(90592, false, ''changed my mind'')'), 'P0001', 'rejecting it afterwards is refused');
select is((select review_note from public.wiki_revisions where id = 90592), null, 'the approval''s note is untouched');

select * from finish();
rollback;

-- The wiki index's "N editors": people with a published revision. Counted in the database so the
-- page no longer downloads every revision row, which also stopped counting at PostgREST's 1,000-row
-- cap. Runs as the caller (security invoker), so RLS shows each person exactly the revisions they
-- could already read; the status filter keeps everyone's count the same.
create or replace function public.wiki_editor_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(distinct editor_id)::integer
  from public.wiki_revisions
  where status = 'published' and editor_id is not null;
$$;

revoke all on function public.wiki_editor_count() from public;
grant execute on function public.wiki_editor_count() to anon, authenticated;

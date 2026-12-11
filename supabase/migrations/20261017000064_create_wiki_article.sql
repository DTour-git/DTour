-- A new guide was two inserts from the client: the article, then its first revision. When the
-- second failed (a lost connection, a refusal), the guide was left without its revision, which
-- moderators then reviewed with an empty history, and its author couldn't delete it (members have
-- no delete on wiki_articles). The caller also removes the guide's cover when saving fails, which
-- then left the half-made guide with a broken image. This does both in one transaction.
-- Security invoker: RLS, the suspension guard and the rate limits apply as for the two inserts
-- (the first revision of a new guide still doesn't count against the revision limit).
create or replace function public.create_wiki_article(
  p_slug text,
  p_title text,
  p_body text,
  p_dek text default null,
  p_category integer default null,
  p_board uuid default null,
  p_cover text default null
)
returns text
language plpgsql
security invoker
set search_path to ''
as $$
declare
  words int := coalesce(array_length(regexp_split_to_array(btrim(p_body), '\s+'), 1), 0);
  mod boolean := public.is_moderator();
  aid bigint;
  s text;
begin
  if btrim(p_body) = '' then words := 0; end if;
  insert into public.wiki_articles (slug, title, body, dek, cover_path, category_id, board_id, started_by, read_minutes, status)
  values (p_slug, btrim(p_title), p_body, p_dek, p_cover, p_category, p_board, auth.uid(),
          greatest(1, round(words / 220.0)::int), case when mod then 'published' else 'pending' end)
  returning id, slug into aid, s;
  insert into public.wiki_revisions (article_id, editor_id, summary, delta_words, body, status)
  values (aid, auth.uid(), 'started the article', words, p_body, case when mod then 'published' else 'suggested' end);
  return s;
end $$;

revoke all on function public.create_wiki_article(text, text, text, text, integer, uuid, text) from public, anon;
grant execute on function public.create_wiki_article(text, text, text, text, integer, uuid, text) to authenticated;

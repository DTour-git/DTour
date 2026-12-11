-- Reviewing a suggested wiki edit that another moderator had already reviewed did nothing and said
-- nothing, so the second moderator saw "Approved" for an edit the first had rejected (or the other
-- way round). Like review_wiki_article, it now refuses with a sentence; the queue then reloads.
create or replace function public.review_wiki_revision(p_revision bigint, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not public.is_moderator() then raise exception 'Only moderators can review edits'; end if;
  -- The row lock makes a second, concurrent call wait and then find the edit no longer suggested.
  update public.wiki_revisions set status = case when p_approve then 'published' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
  where id = p_revision and status = 'suggested';
  if not found then raise exception 'This edit is not waiting for review: another moderator may have just reviewed it.'; end if;
end $$;

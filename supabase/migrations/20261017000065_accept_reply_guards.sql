-- The website and app offer "Accept answer" only on a live, top-level reply, but accept_reply checked
-- neither, so a direct call could accept a deleted or moderator-removed reply (and give its author
-- +25 karma for it) or a comment under another reply. Unaccepting (p_reply null) is unchanged.
create or replace function public.accept_reply(p_thread bigint, p_reply bigint)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare r record;
begin
  if not exists (select 1 from public.threads where id = p_thread and author_id = auth.uid()) then
    raise exception 'Only the original poster can accept an answer';
  end if;
  if p_reply is not null then
    select author_id, parent_id, deleted_at into r from public.replies where id = p_reply and thread_id = p_thread;
    if not found then raise exception 'Reply does not belong to this thread'; end if;
    if r.author_id = auth.uid() then raise exception 'You can''t accept your own answer'; end if;
    if r.deleted_at is not null then raise exception 'A deleted reply can''t be the accepted answer'; end if;
    if r.parent_id is not null then raise exception 'Only a reply to the thread itself can be the accepted answer, not a comment under one'; end if;
  end if;
  update public.threads set accepted_reply_id = p_reply where id = p_thread;
end $$;

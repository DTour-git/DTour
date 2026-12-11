-- A reply that is deleted by its author, or removed by a moderator, while it is a thread's accepted
-- answer stays in the thread as "[deleted]" when others replied under it. It stayed the accepted
-- answer too, and its author kept the +25 karma. When a reply is deleted that way it is now
-- unaccepted, which takes the karma back (tg_thread_accepted), as unaccepting by hand does.
-- (A reply deleted outright already clears accepted_reply_id through threads_accepted_fk.)
-- Security definer: the deleter is usually not the thread's author, and accept_reply() is the
-- only way members change accepted_reply_id (tg_thread_guard).
create or replace function public.tg_reply_unaccept()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.threads set accepted_reply_id = null where id = new.thread_id and accepted_reply_id = new.id;
  return null;
end $$;

revoke all on function public.tg_reply_unaccept() from public, anon, authenticated;

create trigger reply_unaccept
after update of deleted_at on public.replies
for each row when (old.deleted_at is null and new.deleted_at is not null)
execute function public.tg_reply_unaccept();

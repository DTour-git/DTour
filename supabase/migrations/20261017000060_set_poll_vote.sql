-- Votes in a poll, or moves a vote to another option, in one transaction. The clients did this as two
-- requests (delete the old vote, then insert the new one): when the insert failed (a lost connection,
-- an option deleted meanwhile, a suspension) the old vote was already gone, and two quick clicks could
-- interleave and fail on the primary key. An update can't be used instead: the vote counts on
-- poll_options move only on insert and delete (poll_bump).
--
-- security invoker: RLS, block_suspended and the identity guards apply exactly as to the two requests.
create or replace function public.set_poll_vote(p_thread bigint, p_option bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.poll_votes where thread_id = p_thread and user_id = (select auth.uid());
  insert into public.poll_votes (thread_id, option_id, user_id) values (p_thread, p_option, (select auth.uid()));
end $$;

revoke all on function public.set_poll_vote(bigint, bigint) from public, anon;
grant execute on function public.set_poll_vote(bigint, bigint) to authenticated;

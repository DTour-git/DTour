-- RSVP, heart and Team Up request take the state the member asked for, instead of flipping whatever
-- the database has. toggle_rsvp, toggle_heart and toggle_team_request flip: on a page left open, or
-- with a second tab, "I'm going" on a stale page cancelled an RSVP made elsewhere, and two quick taps
-- that reached the server out of order left the opposite of the last one. Asking for the state twice
-- does nothing. Each returns the state it leaves.
--
-- The toggle functions stay for app versions already installed. security invoker: RLS,
-- block_suspended, the rate limits and the notification triggers apply as before. "If not exists"
-- rather than "on conflict do nothing", so a request that's already there doesn't count against
-- the team_requests rate limit (a before-insert trigger) again.

create or replace function public.set_rsvp(p_post bigint, p_going boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_going then
    if not exists (select 1 from public.rsvps where post_id = p_post and user_id = (select auth.uid())) then
      insert into public.rsvps (post_id, user_id) values (p_post, (select auth.uid()));
    end if;
  else
    delete from public.rsvps where post_id = p_post and user_id = (select auth.uid());
  end if;
  return p_going;
end $$;

create or replace function public.set_heart(p_place bigint, p_hearted boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_hearted then
    if not exists (select 1 from public.place_hearts where place_id = p_place and user_id = (select auth.uid())) then
      insert into public.place_hearts (place_id, user_id) values (p_place, (select auth.uid()));
    end if;
  else
    delete from public.place_hearts where place_id = p_place and user_id = (select auth.uid());
  end if;
  return p_hearted;
end $$;

-- Sending a request that's already pending, or withdrawing one that isn't there, does nothing. One
-- the owner has answered can't be sent again or withdrawn, as with toggle_team_request.
create or replace function public.set_team_request(p_team bigint, p_requested boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare s text;
begin
  select status into s from public.team_requests where team_id = p_team and user_id = (select auth.uid());
  if s is not null and s <> 'pending' then
    raise exception 'The team owner already answered this request';
  end if;
  if p_requested and s is null then
    insert into public.team_requests (team_id, user_id) values (p_team, (select auth.uid()));
  elsif not p_requested and s = 'pending' then
    delete from public.team_requests where team_id = p_team and user_id = (select auth.uid());
  end if;
  return p_requested;
end $$;

revoke all on function public.set_rsvp(bigint, boolean) from public, anon;
revoke all on function public.set_heart(bigint, boolean) from public, anon;
revoke all on function public.set_team_request(bigint, boolean) from public, anon;
grant execute on function public.set_rsvp(bigint, boolean) to authenticated;
grant execute on function public.set_heart(bigint, boolean) to authenticated;
grant execute on function public.set_team_request(bigint, boolean) to authenticated;

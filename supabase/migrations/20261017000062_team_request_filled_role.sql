-- Accepting a request "as" a role whose place was already taken (another tab, a co-owner's quick
-- click, a stale page) accepted the student anyway and quietly left the role with whoever had it,
-- so the owner thought it was filled by the person they just accepted. A role from another team
-- was ignored the same way. Now the role is checked first, and the whole answer is refused with a
-- sentence the owner can act on; nothing changes until they choose again.
create or replace function public.review_team_request(p_team bigint, p_user uuid, p_accept boolean, p_role bigint default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare t record;
begin
  select id, owner_id, title into t from public.teams where id = p_team;
  if t is null then raise exception 'Team not found'; end if;
  if t.owner_id is distinct from auth.uid() then raise exception 'Only the team owner can review requests'; end if;
  if p_accept and p_role is not null then
    -- Locked, so two answers at once can't both take it.
    perform 1 from public.team_roles where id = p_role and team_id = p_team and not filled for update;
    if not found then raise exception 'That role has already been filled. Choose another, or accept without a role.'; end if;
  end if;
  update public.team_requests set status = case when p_accept then 'accepted' else 'declined' end
  where team_id = p_team and user_id = p_user and status = 'pending';
  if not found then raise exception 'No pending request from this student'; end if;
  if p_accept then
    insert into public.team_members (team_id, user_id) values (p_team, p_user) on conflict do nothing;
    if p_role is not null then
      update public.team_roles set filled = true, filled_by = p_user where id = p_role and team_id = p_team;
    end if;
  end if;
  perform public.notify(p_user, 'team_request', auth.uid(),
    case when p_accept then 'accepted you into “' || t.title || '”' else 'didn’t accept your request to join “' || t.title || '”' end,
    '/teams', null, null, null, null, p_team);
end $$;

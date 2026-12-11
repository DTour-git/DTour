-- "Download my data" returned the profile, threads, replies, votes and suspensions only. Everything
-- else a member writes or owns on DTour (Lounge messages, guides and edits, talk posts, places,
-- library uploads, society posts, teams, RSVPs, saves, drafts, notifications, karma, badges, …)
-- was left out. The export now covers every table that belongs to a member, by its owner column.
-- Left out on purpose: push tokens (device secrets), rate_limit_hits and event_reminder_deliveries
-- (internal bookkeeping), notification_upvoters (other people's votes), and columns recording a
-- moderator's own actions (reviewed_by, checked_by, created_by, lifted_by). Reports keep the
-- member's own fields, not who reviewed them. 66_export_coverage.test.sql fails for a new table
-- that belongs to a member and is neither exported nor listed there.
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = uid),
    'threads', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.threads t where t.author_id = uid), '[]'),
    'replies', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from public.replies r where r.author_id = uid), '[]'),
    'thread_votes', coalesce((select jsonb_agg(to_jsonb(v)) from public.thread_votes v where v.user_id = uid), '[]'),
    'reply_votes', coalesce((select jsonb_agg(to_jsonb(v)) from public.reply_votes v where v.user_id = uid), '[]'),
    'poll_votes', coalesce((select jsonb_agg(to_jsonb(v)) from public.poll_votes v where v.user_id = uid), '[]'),
    'suspensions', coalesce((select jsonb_agg(jsonb_build_object('reason', s.reason, 'ends_at', s.ends_at,
                                                                 'created_at', s.created_at, 'lifted_at', s.lifted_at)
                                              order by s.created_at)
                             from public.suspensions s where s.user_id = uid), '[]')
  ) || jsonb_build_object(
    'lounge_messages', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.lounge_messages x where x.author_id = uid), '[]'),
    'wiki_articles_started', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.wiki_articles x where x.started_by = uid), '[]'),
    'wiki_revisions', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.wiki_revisions x where x.editor_id = uid), '[]'),
    'wiki_talk', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.wiki_talk x where x.author_id = uid), '[]'),
    'wiki_feedback', coalesce((select jsonb_agg(to_jsonb(x)) from public.wiki_feedback x where x.user_id = uid), '[]'),
    'society_posts', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.society_posts x where x.author_id = uid), '[]'),
    'society_memberships', coalesce((select jsonb_agg(to_jsonb(x)) from public.society_members x where x.user_id = uid), '[]'),
    'rsvps', coalesce((select jsonb_agg(to_jsonb(x)) from public.rsvps x where x.user_id = uid), '[]'),
    'places', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.places x where x.author_id = uid), '[]'),
    'place_hearts', coalesce((select jsonb_agg(to_jsonb(x)) from public.place_hearts x where x.user_id = uid), '[]'),
    'library_uploads', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.library_items x where x.uploader_id = uid), '[]'),
    'library_downloads', coalesce((select jsonb_agg(to_jsonb(x)) from public.library_downloads x where x.user_id = uid), '[]'),
    'teams', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.teams x where x.owner_id = uid), '[]'),
    'team_memberships', coalesce((select jsonb_agg(to_jsonb(x)) from public.team_members x where x.user_id = uid), '[]'),
    'team_requests', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.team_requests x where x.user_id = uid), '[]'),
    'saves', coalesce((select jsonb_agg(to_jsonb(x)) from public.saves x where x.user_id = uid), '[]'),
    'drafts', coalesce((select jsonb_agg(to_jsonb(x)) from public.drafts x where x.user_id = uid), '[]'),
    'boards_joined', coalesce((select jsonb_agg(to_jsonb(x)) from public.board_members x where x.user_id = uid), '[]'),
    'notifications', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.notifications x where x.user_id = uid), '[]'),
    'karma_events', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.karma_events x where x.user_id = uid), '[]'),
    'badges', coalesce((select jsonb_agg(to_jsonb(x)) from public.badges x where x.user_id = uid), '[]'),
    'handle_history', coalesce((select jsonb_agg(to_jsonb(x)) from public.handle_history x where x.user_id = uid), '[]'),
    'activities', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.activities x where x.user_id = uid), '[]'),
    'reports_filed', coalesce((select jsonb_agg(jsonb_build_object('thread_id', r.thread_id, 'reply_id', r.reply_id,
                                                                   'lounge_message_id', r.lounge_message_id, 'wiki_talk_id', r.wiki_talk_id,
                                                                   'reason', r.reason, 'details', r.details, 'status', r.status,
                                                                   'created_at', r.created_at)
                                                order by r.created_at)
                               from public.reports r where r.reporter_id = uid), '[]')
  );
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

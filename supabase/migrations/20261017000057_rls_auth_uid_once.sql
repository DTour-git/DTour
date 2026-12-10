-- Row level security policies called auth.uid() once for every row they check. Written as
-- (select auth.uid()), Postgres runs it once per query (an InitPlan) and reuses the value, which is
-- Supabase's advice (database advisor: auth_rls_initplan). Same conditions, same results; only
-- faster on large scans (votes, notifications, drafts, storage objects).
--
-- Generated from the policies as of 20261017000056: each one that mentions auth.uid() is altered
-- in place with its existing condition, auth.uid() wrapped. New policies should use the wrapped form.

alter policy "own read" on public.board_members
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.board_members
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.board_members
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.board_members
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "delete own push token" on public.device_push_tokens
  using ((user_id = (select auth.uid())));
alter policy "read own push tokens" on public.device_push_tokens
  using ((user_id = (select auth.uid())));
alter policy "refresh own push token" on public.device_push_tokens
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "register own push token" on public.device_push_tokens
  with check ((user_id = (select auth.uid())));
alter policy "own drafts" on public.drafts
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own read" on public.library_downloads
  using ((user_id = (select auth.uid())));
alter policy "delete own files" on public.library_items
  using ((uploader_id = (select auth.uid())));
alter policy "upload files" on public.library_items
  with check ((uploader_id = (select auth.uid())));
alter policy "delete own messages" on public.lounge_messages
  using ((author_id = (select auth.uid())));
alter policy "edit own messages" on public.lounge_messages
  using ((author_id = (select auth.uid())))
  with check ((author_id = (select auth.uid())));
alter policy "send messages" on public.lounge_messages
  with check (((author_id = (select auth.uid())) AND (promoted_thread_id IS NULL) AND ((society_id IS NULL) OR can_post_as(society_id))));
alter policy "mark read" on public.notifications
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own notifications" on public.notifications
  using ((user_id = (select auth.uid())));
alter policy "own read" on public.place_hearts
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.place_hearts
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.place_hearts
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.place_hearts
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "delete own place, or any as a moderator" on public.places
  using (((author_id = (select auth.uid())) OR is_moderator()));
alter policy "recommend place" on public.places
  with check ((author_id = (select auth.uid())));
alter policy "poll author adds options" on public.poll_options
  with check ((EXISTS ( SELECT 1
   FROM threads t
  WHERE ((t.id = poll_options.thread_id) AND (t.author_id = (select auth.uid()))))));
alter policy "own read" on public.poll_votes
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.poll_votes
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.poll_votes
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.poll_votes
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "edit self" on public.profiles
  using ((id = (select auth.uid())))
  with check ((id = (select auth.uid())));
alter policy "delete own replies" on public.replies
  using ((author_id = (select auth.uid())));
alter policy "edit own replies" on public.replies
  using ((author_id = (select auth.uid())))
  with check ((author_id = (select auth.uid())));
alter policy "post replies" on public.replies
  with check (((author_id = (select auth.uid())) AND ((society_id IS NULL) OR can_post_as(society_id))));
alter policy "own read" on public.reply_votes
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.reply_votes
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.reply_votes
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.reply_votes
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own or mod reads reports" on public.reports
  using (((reporter_id = (select auth.uid())) OR is_moderator()));
alter policy "report content" on public.reports
  with check (((reporter_id = (select auth.uid())) AND (status = 'open'::text) AND (reviewed_by IS NULL)));
alter policy "own read" on public.rsvps
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.rsvps
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.rsvps
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.rsvps
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own read" on public.saves
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.saves
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.saves
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.saves
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "leave or remove members" on public.society_members
  using (((user_id = (select auth.uid())) OR is_society_lead(society_id) OR is_moderator()));
alter policy "edit own society posts" on public.society_posts
  using (((author_id = (select auth.uid())) AND can_post_as(society_id)))
  with check (((author_id = (select auth.uid())) AND can_post_as(society_id)));
alter policy "society posts" on public.society_posts
  with check ((can_post_as(society_id) AND (author_id = (select auth.uid()))));
alter policy "own or moderators read" on public.suspensions
  using (((user_id = (select auth.uid())) OR is_moderator()));
alter policy "members leave or are removed" on public.team_members
  using (((user_id = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = team_members.team_id) AND (t.owner_id = (select auth.uid())))))));
alter policy "owner joins own team" on public.team_members
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = team_members.team_id) AND (t.owner_id = (select auth.uid())))))));
alter policy "own read" on public.team_requests
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.team_requests
  using (((user_id = (select auth.uid())) AND (status = 'pending'::text)));
alter policy "own rows insert" on public.team_requests
  with check (((user_id = (select auth.uid())) AND (status = 'pending'::text)));
alter policy "owner reads requests" on public.team_requests
  using ((EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = team_requests.team_id) AND (t.owner_id = (select auth.uid()))))));
alter policy "owner reviews requests" on public.team_requests
  using (((status = 'pending'::text) AND (EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = team_requests.team_id) AND (t.owner_id = (select auth.uid())))))))
  with check (((status = 'declined'::text) AND (EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = team_requests.team_id) AND (t.owner_id = (select auth.uid())))))));
alter policy "team roles by owner" on public.team_roles
  using ((EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = team_roles.team_id) AND (t.owner_id = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = team_roles.team_id) AND (t.owner_id = (select auth.uid()))))));
alter policy "delete own team" on public.teams
  using ((owner_id = (select auth.uid())));
alter policy "edit own team" on public.teams
  using ((owner_id = (select auth.uid())))
  with check ((owner_id = (select auth.uid())));
alter policy "post team" on public.teams
  with check ((owner_id = (select auth.uid())));
alter policy "own read" on public.thread_votes
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.thread_votes
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.thread_votes
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.thread_votes
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "delete own threads" on public.threads
  using ((author_id = (select auth.uid())));
alter policy "edit own threads" on public.threads
  using ((author_id = (select auth.uid())))
  with check ((author_id = (select auth.uid())));
alter policy "post threads" on public.threads
  with check (((author_id = (select auth.uid())) AND ((society_id IS NULL) OR can_post_as(society_id)) AND ((NOT ( SELECT boards.verified_only
   FROM boards
  WHERE (boards.id = threads.board_id))) OR is_society_poster()) AND ((kind <> 'news'::text) OR is_society_poster())));
alter policy "public read" on public.wiki_articles
  using (((status = 'published'::text) OR (started_by = (select auth.uid())) OR is_moderator()));
alter policy "start article" on public.wiki_articles
  with check (((started_by = (select auth.uid())) AND ((status = 'pending'::text) OR is_moderator())));
alter policy "own read" on public.wiki_feedback
  using ((user_id = (select auth.uid())));
alter policy "own rows delete" on public.wiki_feedback
  using ((user_id = (select auth.uid())));
alter policy "own rows insert" on public.wiki_feedback
  with check ((user_id = (select auth.uid())));
alter policy "own rows update" on public.wiki_feedback
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "public read" on public.wiki_revisions
  using (((status = 'published'::text) OR (editor_id = (select auth.uid())) OR is_moderator()));
alter policy revise on public.wiki_revisions
  with check (((editor_id = (select auth.uid())) AND ((status = 'suggested'::text) OR is_moderator())));
alter policy "delete own talk, or any as a moderator" on public.wiki_talk
  using (((author_id = (select auth.uid())) OR is_moderator()));
alter policy talk on public.wiki_talk
  with check ((author_id = (select auth.uid())));
alter policy "delete own objects" on storage.objects
  using (((bucket_id = ANY (ARRAY['library'::text, 'media'::text])) AND ((storage.foldername(name))[1] = ((select auth.uid()))::text)));
alter policy "upload to own folder" on storage.objects
  with check (((bucket_id = ANY (ARRAY['library'::text, 'media'::text])) AND ((storage.foldername(name))[1] = ((select auth.uid()))::text)));

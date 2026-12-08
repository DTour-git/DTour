-- Indexes for foreign keys that pages filter on, or that a delete has to follow.
--
-- Postgres indexes the referenced side of a foreign key, never the referencing side. Without these:
--   * reads that filter on the column scan the whole table, e.g. every thread page looks up
--     lounge_messages by promoted_thread_id and poll_options by thread_id, a guide's Talk tab reads
--     wiki_talk by article_id, and profiles read replies, uploads and teams by their author;
--   * deleting a thread, reply, Lounge message or account makes Postgres scan each referencing
--     table (notifications, reports, votes…) to cascade or null the rows, once per deleted row.
--
-- Left out on purpose: keys into small lookup tables (branches, wiki categories, boards from
-- drafts/guides), moderator audit columns (checked_by, reviewed_by, created_by, lifted_by,
-- filled_by), and keys an existing index already leads with.

-- Read by pages.
create index if not exists poll_options_thread_id_idx            on public.poll_options (thread_id);
create index if not exists lounge_messages_promoted_thread_id_idx on public.lounge_messages (promoted_thread_id) where promoted_thread_id is not null;
create index if not exists wiki_talk_article_id_idx               on public.wiki_talk (article_id, created_at);
create index if not exists society_posts_society_id_idx           on public.society_posts (society_id);
create index if not exists replies_author_id_idx                  on public.replies (author_id, created_at desc);
create index if not exists library_items_uploader_id_idx          on public.library_items (uploader_id, created_at desc);
create index if not exists teams_owner_id_idx                     on public.teams (owner_id);
create index if not exists team_roles_team_id_idx                 on public.team_roles (team_id);
create index if not exists society_members_user_id_idx            on public.society_members (user_id);
create index if not exists drafts_user_id_idx                     on public.drafts (user_id, updated_at desc);

-- Followed when a thread, reply, Lounge message, guide or team is deleted.
create index if not exists replies_parent_id_idx                  on public.replies (parent_id) where parent_id is not null;
create index if not exists saves_thread_id_idx                    on public.saves (thread_id);
create index if not exists threads_accepted_reply_id_idx          on public.threads (accepted_reply_id) where accepted_reply_id is not null;
create index if not exists threads_from_lounge_message_id_idx     on public.threads (from_lounge_message_id) where from_lounge_message_id is not null;
create index if not exists notifications_thread_id_idx            on public.notifications (thread_id) where thread_id is not null;
create index if not exists notifications_reply_id_idx             on public.notifications (reply_id) where reply_id is not null;
create index if not exists notifications_article_id_idx           on public.notifications (article_id) where article_id is not null;
create index if not exists notifications_team_id_idx              on public.notifications (team_id) where team_id is not null;
create index if not exists notifications_lounge_message_id_idx    on public.notifications (lounge_message_id) where lounge_message_id is not null;
create index if not exists reports_thread_id_idx                  on public.reports (thread_id) where thread_id is not null;
create index if not exists reports_reply_id_idx                   on public.reports (reply_id) where reply_id is not null;
create index if not exists reports_lounge_message_id_idx          on public.reports (lounge_message_id) where lounge_message_id is not null;
create index if not exists reports_wiki_talk_id_idx               on public.reports (wiki_talk_id) where wiki_talk_id is not null;
create index if not exists campus_events_thread_id_idx            on public.campus_events (thread_id) where thread_id is not null;
create index if not exists campus_events_society_post_id_idx      on public.campus_events (society_post_id) where society_post_id is not null;
create index if not exists lounge_rooms_pinned_thread_id_idx      on public.lounge_rooms (pinned_thread_id) where pinned_thread_id is not null;

-- Followed when an account is deleted (its rows cascade, or its posts keep a null author).
create index if not exists notifications_actor_id_idx             on public.notifications (actor_id) where actor_id is not null;
create index if not exists notification_upvoters_actor_id_idx     on public.notification_upvoters (actor_id);
create index if not exists thread_votes_user_id_idx               on public.thread_votes (user_id);
create index if not exists reply_votes_user_id_idx                on public.reply_votes (user_id);
create index if not exists poll_votes_user_id_idx                 on public.poll_votes (user_id);
create index if not exists place_hearts_user_id_idx               on public.place_hearts (user_id);
create index if not exists rsvps_user_id_idx                      on public.rsvps (user_id);
create index if not exists library_downloads_user_id_idx          on public.library_downloads (user_id);
create index if not exists board_members_user_id_idx              on public.board_members (user_id);
create index if not exists team_members_user_id_idx               on public.team_members (user_id);
create index if not exists team_requests_user_id_idx              on public.team_requests (user_id);
create index if not exists wiki_feedback_user_id_idx              on public.wiki_feedback (user_id);
create index if not exists event_reminder_deliveries_user_id_idx  on public.event_reminder_deliveries (user_id);
create index if not exists lounge_messages_author_id_idx          on public.lounge_messages (author_id);
create index if not exists society_posts_author_id_idx            on public.society_posts (author_id);
create index if not exists places_author_id_idx                   on public.places (author_id);
create index if not exists wiki_revisions_editor_id_idx           on public.wiki_revisions (editor_id);
create index if not exists wiki_talk_author_id_idx                on public.wiki_talk (author_id);
create index if not exists wiki_articles_started_by_idx           on public.wiki_articles (started_by);

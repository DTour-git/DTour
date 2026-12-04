-- Server time on every member-written row (follow-up to the pgTAP gaps in #155).
--
-- Threads, replies, society posts, places, library uploads, guides and teams
-- already take created_at from now() in their guard triggers (migrations 15, 20
-- and 25). These tables still took it from the client, so a member could date a
-- row into the past or the future:
--
--   lounge_messages  pin a message to the end of a room (and flag it is_demo)
--   wiki_talk        reorder a talk page
--   reports          reorder the moderator queue
--   wiki_revisions   reorder an article's history and the review queue
--   team_requests    jump the queue a team lead sees
--   saves, rsvps,    reorder a member's own lists ("saved", "going", boards);
--   board_members    harmless today, but the same rule keeps it simple
--
-- Reports and suggested wiki edits could also arrive with review fields already
-- filled in (reviewed_at, review_note, and the ai_verdict reserved for an AI
-- pre-check), which only moderators and the review RPCs should set.
--
-- As in tg_thread_guard, current_user is 'authenticated' only for direct client
-- writes. Seed data, SECURITY DEFINER RPCs and triggers run as their owner and
-- keep the times they give. Updates are unchanged: lounge_guard already freezes
-- created_at, tg_interaction_guard and tg_team_request_guard refuse any change to
-- it, and wiki_talk, reports and wiki_revisions have no member update policy.
--
-- societies is left out on purpose: only moderators insert or edit it.
-- drafts and device_push_tokens (updated_at) are owner-only and seen by nobody
-- else, so they are left out too.

-- ── Shared: insert time is server time ──
create or replace function public.tg_server_insert_time()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.created_at := now();
  end if;
  return new;
end $$;

revoke execute on function public.tg_server_insert_time() from public, anon, authenticated;

drop trigger if exists server_insert_time on public.wiki_talk;
create trigger server_insert_time before insert on public.wiki_talk
  for each row execute function public.tg_server_insert_time();
drop trigger if exists server_insert_time on public.team_requests;
create trigger server_insert_time before insert on public.team_requests
  for each row execute function public.tg_server_insert_time();
drop trigger if exists server_insert_time on public.saves;
create trigger server_insert_time before insert on public.saves
  for each row execute function public.tg_server_insert_time();
drop trigger if exists server_insert_time on public.rsvps;
create trigger server_insert_time before insert on public.rsvps
  for each row execute function public.tg_server_insert_time();
drop trigger if exists server_insert_time on public.board_members;
create trigger server_insert_time before insert on public.board_members
  for each row execute function public.tg_server_insert_time();

-- ── Lounge: also no member-made demo content ──
create or replace function public.tg_lounge_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and tg_op = 'UPDATE' then
    new.room_slug := old.room_slug; new.society_id := old.society_id; new.created_at := old.created_at;
    new.promoted_thread_id := old.promoted_thread_id; new.is_demo := old.is_demo;
    new.edited_at := case when new.body is distinct from old.body then now() else old.edited_at end;
  elsif current_user = 'authenticated' then
    new.edited_at := null; new.is_demo := false; new.created_at := now();
  end if;
  return new;
end $$;

-- ── Reports: filed now, not yet reviewed ──
create or replace function public.tg_report_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.created_at := now(); new.reviewed_at := null;
  end if;
  return new;
end $$;

revoke execute on function public.tg_report_guard() from public, anon, authenticated;

drop trigger if exists report_guard on public.reports;
create trigger report_guard before insert on public.reports
  for each row execute function public.tg_report_guard();

-- ── Wiki revisions: written now, review fields left to the review RPCs ──
-- The status check stays in the "revise" policy (members may only suggest).
create or replace function public.tg_wiki_revision_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.created_at := now();
    new.review_note := null; new.ai_verdict := null;
    new.reviewed_by := null; new.reviewed_at := null;
  end if;
  return new;
end $$;

revoke execute on function public.tg_wiki_revision_guard() from public, anon, authenticated;

drop trigger if exists wiki_revision_guard on public.wiki_revisions;
create trigger wiki_revision_guard before insert on public.wiki_revisions
  for each row execute function public.tg_wiki_revision_guard();

-- ── Bring existing future-dated rows back into order ──
-- Only where others see the order. team_requests, saves, rsvps and
-- board_members refuse any change to created_at (their update guards), and a
-- future date there only moves a row in someone's own list or a team queue.
update public.lounge_messages set created_at = now() where not is_demo and created_at > now();
update public.wiki_talk set created_at = now() where created_at > now();
update public.reports set created_at = now() where created_at > now();
update public.wiki_revisions set created_at = now() where created_at > now();

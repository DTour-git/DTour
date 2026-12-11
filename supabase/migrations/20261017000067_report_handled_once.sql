-- A report could be acted on after another moderator had already dealt with it. "Remove" on a
-- report the first moderator had dismissed still removed the post, and "Dismiss" on one already
-- handled did nothing yet said "Report dismissed." It now refuses with a sentence, and the queue
-- reloads. The row lock makes a second, concurrent call wait for the first, then find the report
-- handled (or gone, when the first one removed the post and the report with it).
create or replace function public.resolve_report(p_report bigint, p_remove boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if not public.is_moderator() then raise exception 'Moderators only'; end if;
  select * into r from public.reports where id = p_report for update;
  if r is null or r.status <> 'open' then
    raise exception 'This report is no longer open: another moderator may have just dealt with it.';
  end if;
  if not p_remove then
    update public.reports set status = 'dismissed', reviewed_by = auth.uid(), reviewed_at = now()
    where status = 'open' and thread_id is not distinct from r.thread_id
      and reply_id is not distinct from r.reply_id and lounge_message_id is not distinct from r.lounge_message_id
      and wiki_talk_id is not distinct from r.wiki_talk_id;
    return;
  end if;
  if r.thread_id is not null then
    delete from public.threads where id = r.thread_id;
  elsif r.reply_id is not null then
    if exists (select 1 from public.replies where parent_id = r.reply_id) then
      update public.replies set body = '[removed by a moderator]', deleted_at = now() where id = r.reply_id;
      update public.reports set status = 'removed', reviewed_by = auth.uid(), reviewed_at = now()
      where reply_id = r.reply_id and status = 'open';
    else
      delete from public.replies where id = r.reply_id;
    end if;
  elsif r.wiki_talk_id is not null then
    delete from public.wiki_talk where id = r.wiki_talk_id;
  else
    delete from public.lounge_messages where id = r.lounge_message_id;
  end if;
end $$;
revoke execute on function public.resolve_report(bigint, boolean) from anon, public;

-- A deleted reply ("[deleted]", kept because of the comments under it) could still be voted on
-- through the API: the apps hide the buttons, but a vote went through and gave its author +10
-- karma. Like accepting one (20261017000065), voting on it is now refused. Taking a vote back
-- still works.
create or replace function public.tg_reply_vote_live()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.replies where id = new.reply_id and deleted_at is not null) then
    raise exception 'A deleted reply can''t be voted on.';
  end if;
  return new;
end $$;
revoke execute on function public.tg_reply_vote_live() from public, anon, authenticated;

create trigger reply_vote_live before insert or update of value on public.reply_votes
  for each row execute function public.tg_reply_vote_live();

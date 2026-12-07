-- Rate limits for the posting paths #13 left out: library uploads, society posts, new teams and
-- wiki talk. Same ledger and trigger as 20261017000039_rate_limits.sql, so moderators, admins
-- and server-side writes stay exempt, and deleting or backdating a post doesn't buy more.

create trigger rate_limit before insert on public.library_items for each row execute function public.tg_rate_limit(20, '1 hour');
create trigger rate_limit before insert on public.society_posts for each row execute function public.tg_rate_limit(10, '1 hour');
create trigger rate_limit before insert on public.teams         for each row execute function public.tg_rate_limit(5, '1 hour');
create trigger rate_limit before insert on public.wiki_talk     for each row execute function public.tg_rate_limit(30, '10 minutes');

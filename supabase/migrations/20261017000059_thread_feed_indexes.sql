-- Indexes for the feeds that sort threads from every board (the home page, Hot's two candidate lists,
-- New, Top this week): by score and by time. Until now only (board_id, created_at), (author_id, …) and
-- (kind, …) existed, so each of those requests read and sorted the whole table. With 100,000 threads
-- on the local stack the home page's queries went from 7–10 ms (parallel sequential scan) to under
-- 0.1 ms, and the gap grows with the table. A single board's Hot list uses the score index too.
create index if not exists threads_score_created_at_idx on public.threads (score desc, created_at desc);
create index if not exists threads_created_at_idx on public.threads (created_at desc);

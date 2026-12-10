-- Supabase's default privileges give anon and authenticated every table right in public, including
-- TRUNCATE, TRIGGER and REFERENCES. Nothing in DTour uses them, and TRUNCATE is not subject to row
-- level security, so drop them from every table and view, and from the defaults for tables created
-- later. PostgREST can't issue these today; this is so a future path (a new RPC, an extension) can't
-- either. SELECT/INSERT/UPDATE/DELETE stay, gated by RLS as before.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from anon, authenticated;

-- The last two functions without a fixed search_path (Supabase's "function_search_path_mutable" check).
-- Both call only built-ins, so an empty path changes nothing.
alter function public.fmt_n(bigint) set search_path = '';
alter function public.fuzzy_pattern(text) set search_path = '';

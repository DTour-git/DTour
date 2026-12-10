-- Members and visitors never get TRUNCATE, TRIGGER or REFERENCES on public tables, now or for new
-- tables (20261017000056), and the helpers fmt_n and fuzzy_pattern run with a fixed search_path.
begin;
\ir 00_helpers.sql
select plan(5);

select is(
  (select count(*) from information_schema.role_table_grants
   where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')),
  0::bigint,
  'no TRUNCATE, TRIGGER or REFERENCES on public tables for anon or authenticated');

create table public.zz_rights_probe (id int);
select is(
  (select count(*) from information_schema.role_table_grants
   where table_name = 'zz_rights_probe' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')),
  0::bigint,
  'a table created later does not get them either');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'truncate public.app_config'), '42501', 'a member cannot truncate');

select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.fmt_n(bigint)'::regprocedure), 'fmt_n has a fixed search_path');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.fuzzy_pattern(text)'::regprocedure), 'fuzzy_pattern has a fixed search_path');

select * from finish();
rollback;

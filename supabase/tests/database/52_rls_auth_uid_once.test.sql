-- Policies call auth.uid() as (select auth.uid()), so Postgres runs it once per query rather than
-- once per row (20261017000057). A policy added with the bare form fails here.
begin;
\ir 00_helpers.sql
select plan(2);

select is_empty($q$
  select schemaname || '.' || tablename || ' ' || policyname from pg_policies
  where regexp_replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''), '\( SELECT auth\.uid\(\) AS uid\)', '', 'g') ~ 'auth\.uid\(\)'
$q$, 'no policy calls auth.uid() once per row');

-- The wrapped form still means "the signed-in member": e2e1 sees only their own saves.
select is(
  pg_temp.count_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
    $$select count(*) from public.saves where user_id <> '00000000-0000-4000-8000-00000000e2e1'$$),
  0::bigint, 'a member still sees only their own rows');

select * from finish();
rollback;

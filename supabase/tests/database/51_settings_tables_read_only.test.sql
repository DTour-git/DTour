-- app_config, board_categories and wiki_categories are site settings: everyone reads them, and only
-- SQL run by a maintainer changes them. No member, not even a moderator, can add, change or remove a
-- row. e2e1 is a member, e2e2 a moderator.
begin;
\ir 00_helpers.sql
select plan(13);

-- A fingerprint of each table, to show updates and deletes changed nothing (RLS skips rows silently).
create function pg_temp.fp(t text) returns text language plpgsql as $$
declare r text;
begin
  execute format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) from %s x', ',', '', t) into r;
  return r;
end $$;

create temp table before as
select t, pg_temp.fp(t) as fp from unnest(array['public.app_config', 'public.board_categories', 'public.wiki_categories']) t;

-- Everyone can read them.
select ok(pg_temp.count_as('anon', null, 'select count(*) from public.app_config') = 1, 'a visitor reads app_config');
select ok(pg_temp.count_as('anon', null, 'select count(*) from public.board_categories') > 0, 'a visitor reads board_categories');
select ok(pg_temp.count_as('anon', null, 'select count(*) from public.wiki_categories') > 0, 'a visitor reads wiki_categories');

-- Nobody adds a row.
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  $$insert into public.board_categories (slug, name, tone) values ('zz', 'zz', 'cyan')$$), '42501', 'a member cannot add a board category');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  $$insert into public.board_categories (slug, name, tone) values ('zz', 'zz', 'cyan')$$), '42501', 'a moderator cannot add a board category');
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  $$insert into public.wiki_categories (slug, name, tone) values ('zz', 'zz', 'cyan')$$), '42501', 'a moderator cannot add a wiki category');
select is(pg_temp.try_as('anon', null,
  $$insert into public.wiki_categories (slug, name, tone) values ('zz', 'zz', 'cyan')$$), '42501', 'a visitor cannot add a wiki category');

-- Updates and deletes find no rows they may touch.
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2', $$update public.app_config set location = 'zz', record_online = 999999$$);
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', $$update public.app_config set sem_label = 'zz'$$);
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2', $$update public.board_categories set name = 'zz'$$);
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2', $$update public.wiki_categories set name = 'zz'$$);
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2', 'delete from public.app_config');
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2', 'delete from public.board_categories');
select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'delete from public.wiki_categories');
select pg_temp.try_as('anon', null, 'delete from public.board_categories');

select is(pg_temp.fp('public.app_config'), (select fp from before where t = 'public.app_config'), 'app_config is unchanged');
select is(pg_temp.fp('public.board_categories'), (select fp from before where t = 'public.board_categories'), 'board_categories is unchanged');
select is(pg_temp.fp('public.wiki_categories'), (select fp from before where t = 'public.wiki_categories'), 'wiki_categories is unchanged');

-- And the only policies on them are for reading.
select is((select count(*) from pg_policies where schemaname = 'public' and tablename = 'app_config' and cmd <> 'SELECT'), 0::bigint, 'app_config has only a read policy');
select is((select count(*) from pg_policies where schemaname = 'public' and tablename = 'board_categories' and cmd <> 'SELECT'), 0::bigint, 'board_categories has only a read policy');
select is((select count(*) from pg_policies where schemaname = 'public' and tablename = 'wiki_categories' and cmd <> 'SELECT'), 0::bigint, 'wiki_categories has only a read policy');

select * from finish();
rollback;

-- dtour_clear_demo() (#60) removes the demo content and the dev test accounts,
-- and leaves real students alone. Runs inside a transaction, so nothing is lost.
begin;
\ir 00_helpers.sql
select plan(9);

-- Every public table with an is_demo column, and how many demo rows it holds. Boards are the site's
-- structure, flagged demo in the seed but kept, so they're left out. A new table with is_demo that
-- dtour_clear_demo() forgets shows up after the cleanup below.
create function pg_temp.demo_left() returns setof text language plpgsql as $$
declare t text; n bigint;
begin
  for t in select c.relname from pg_attribute a join pg_class c on c.oid = a.attrelid
           where a.attname = 'is_demo' and not a.attisdropped and c.relkind = 'r'
             and c.relnamespace = 'public'::regnamespace and c.relname <> 'boards' order by 1 loop
    execute format('select count(*) from public.%I where is_demo', t) into n;
    if n > 0 then return next t || ': ' || n; end if;
  end loop;
end $$;

-- A real student, with a thread of their own.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000d0060', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'realstudent_2k24co060@dtu.ac.in', '', '{"provider":"email","providers":["email"]}', '{}', now(), now());
insert into public.threads (id, board_id, author_id, title, body)
overriding system value values (90601, '00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-0000000d0060', 'A real thread', 'body');

select ok((select count(*) from auth.users where email like '%@dtour.invalid') >= 2, 'the test accounts exist before the cleanup');
select is((select role from public.profiles where id = '00000000-0000-4000-8000-00000000e2e2'), 'moderator',
  'one of them is a moderator');

select isnt_empty('select * from pg_temp.demo_left()', 'the seed has demo content to remove');

select lives_ok('select public.dtour_clear_demo()', 'the cleanup runs');

select is_empty('select * from pg_temp.demo_left()', 'no demo rows are left in any table but boards');

select is((select count(*) from auth.users where email like '%@dtour.invalid'), 0::bigint, 'the test accounts are gone');
select is((select count(*) from public.profiles where role = 'moderator'
  and id in ('00000000-0000-4000-8000-00000000e2e1', '00000000-0000-4000-8000-00000000e2e2')), 0::bigint,
  'so is the test moderator''s profile');
select is((select count(*) from public.profiles where is_demo), 0::bigint, 'the demo students are gone, as before');
select is((select count(*) from public.threads where id = 90601), 1::bigint, 'a real student and their thread stay');

select * from finish();
rollback;

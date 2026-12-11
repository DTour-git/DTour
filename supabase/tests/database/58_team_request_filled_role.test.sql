-- Accepting a request "as" a role refuses a role that's taken or belongs to another team, and changes
-- nothing; an open role is filled by the accepted student. e2e2 owns the teams, e2e1 and profile 2 ask.
begin;
\ir 00_helpers.sql
select plan(11);

insert into public.teams (id, owner_id, category, event_name, title)
overriding system value values
  (90581, '00000000-0000-4000-8000-00000000e2e2', 'hackathon', 'Role test', 'Role test team'),
  (90582, '00000000-0000-4000-8000-00000000e2e2', 'project', 'Other', 'Other team');
insert into public.team_roles (id, team_id, name, filled, filled_by)
overriding system value values
  (90581, 90581, 'Designer', true, '00000000-0000-4000-8000-00000000e2e2'),
  (90582, 90581, 'Backend', false, null),
  (90583, 90582, 'Elsewhere', false, null);
insert into public.team_requests (team_id, user_id) values
  (90581, '00000000-0000-4000-8000-00000000e2e1'),
  (90581, '00000000-0000-4000-8000-000000000002');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_team_request(90581, ''00000000-0000-4000-8000-00000000e2e1'', true, 90581)'),
  'P0001', 'accepting into a filled role is refused');
select is((select status from public.team_requests where team_id = 90581 and user_id = '00000000-0000-4000-8000-00000000e2e1'),
  'pending', 'the request is still waiting');
select is((select count(*) from public.team_members where team_id = 90581 and user_id = '00000000-0000-4000-8000-00000000e2e1'),
  0::bigint, 'the student did not join');
select is((select filled_by from public.team_roles where id = 90581),
  '00000000-0000-4000-8000-00000000e2e2'::uuid, 'the role keeps whoever had it');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_team_request(90581, ''00000000-0000-4000-8000-00000000e2e1'', true, 90583)'),
  'P0001', 'a role from another team is refused');
select is((select filled from public.team_roles where id = 90583), false, 'the other team''s role is untouched');

select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_team_request(90581, ''00000000-0000-4000-8000-00000000e2e1'', true, 90582)'),
  'ok', 'accepting into an open role works');
select is((select filled_by from public.team_roles where id = 90582),
  '00000000-0000-4000-8000-00000000e2e1'::uuid, 'and the student fills it');
select is((select count(*) from public.team_members where team_id = 90581 and user_id = '00000000-0000-4000-8000-00000000e2e1'),
  1::bigint, 'and joins the team');

-- Declining ignores the role, and accepting without one still works.
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_team_request(90581, ''00000000-0000-4000-8000-000000000002'', false, 90581)'),
  'ok', 'declining with a filled role still works');
update public.team_requests set status = 'pending' where team_id = 90581 and user_id = '00000000-0000-4000-8000-000000000002';
select is(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e2',
  'select public.review_team_request(90581, ''00000000-0000-4000-8000-000000000002'', true)'),
  'ok', 'accepting without a role works');

select * from finish();
rollback;

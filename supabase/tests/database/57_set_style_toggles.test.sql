-- set_rsvp, set_heart and set_team_request (20261017000061) set the state asked for: asking twice
-- changes nothing, and asking from a stale page can't undo what was done elsewhere. e2e1 is a member.
begin;
\ir 00_helpers.sql
select plan(12);

-- A society post, a place and a team, owned by the moderator account.
insert into public.society_posts (id, society_id, author_id, kind, title, body, when_label) overriding system value
values (900101, (select id from public.societies limit 1), '00000000-0000-4000-8000-00000000e2e2', 'event', 'pgTAP event', 'x', 'soon');
insert into public.places (id, author_id, category, name, where_label, price_label) overriding system value
values (900102, '00000000-0000-4000-8000-00000000e2e2', 'canteen', 'pgTAP place', 'here', '₹');
insert into public.teams (id, owner_id, category, event_name, title, description) overriding system value
values (900103, '00000000-0000-4000-8000-00000000e2e2', 'hackathon', 'pgTAP', 'pgTAP team', 'x');

create function pg_temp.as_student(q text) returns text language sql as $$
  select pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', q)
$$;
create function pg_temp.n(q text) returns bigint language plpgsql as $$
declare c bigint; begin execute q into c; return c; end $$;

-- RSVP: twice is once, and "going" again from a stale page doesn't cancel it.
select is(pg_temp.as_student('select public.set_rsvp(900101, true)'), 'ok', 'a member RSVPs');
select is(pg_temp.as_student('select public.set_rsvp(900101, true)'), 'ok', 'and asks again');
select is(pg_temp.n('select count(*) from public.rsvps where post_id = 900101'), 1::bigint, 'one RSVP, still going');
select is((select rsvp_count from public.society_posts where id = 900101), 1, 'counted once');
select is(pg_temp.as_student('select public.set_rsvp(900101, false)'), 'ok', 'and cancels');
select is(pg_temp.n('select count(*) from public.rsvps where post_id = 900101'), 0::bigint, 'no RSVP left');

-- Heart
select is(pg_temp.as_student('select public.set_heart(900102, true); select public.set_heart(900102, true)'), 'ok', 'hearting twice is fine');
select is(pg_temp.n('select count(*) from public.place_hearts where place_id = 900102'), 1::bigint, 'one heart');

-- Team request: sending twice is one request; one the owner answered can't be changed.
select is(pg_temp.as_student('select public.set_team_request(900103, true); select public.set_team_request(900103, true)'), 'ok', 'requesting twice is fine');
select is(pg_temp.n('select count(*) from public.team_requests where team_id = 900103'), 1::bigint, 'one request');
update public.team_requests set status = 'declined' where team_id = 900103;
select isnt(pg_temp.as_student('select public.set_team_request(900103, false)'), 'ok', 'an answered request cannot be withdrawn');

select is(pg_temp.try_as('anon', null, 'select public.set_rsvp(900101, true)'), '42501', 'visitors cannot RSVP');

select * from finish();
rollback;

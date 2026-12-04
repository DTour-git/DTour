-- Catalog-wide access checks: every public table has RLS, no write policy is
-- open to visitors, and the `security definer` functions visitors and members
-- can call are exactly the ones listed here. A new security definer function
-- fails this file until it is revoked from anon/authenticated or added to the
-- right list on purpose. Trigger functions are left out: Postgres refuses to
-- call them outside a trigger.
begin;
\ir 00_helpers.sql
select plan(14);

-- ── Tables ──
select is_empty($q$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
$q$, 'every public table has row level security on');

select is_empty($q$
  select tablename || ' ' || policyname from pg_policies
  where schemaname = 'public' and cmd <> 'SELECT' and roles && array['anon', 'public']::name[]
$q$, 'no insert, update or delete policy applies to visitors');

select is_empty($q$
  select tablename || ' ' || policyname from pg_policies
  where schemaname = 'storage' and cmd <> 'SELECT' and roles && array['anon', 'public']::name[]
$q$, 'no storage write policy applies to visitors');

-- ── Security definer functions ──
create temp view sd_funcs as
  select p.oid, p.proname::text as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype;
grant select on sd_funcs to anon, authenticated;

select is_empty($q$
  select name from sd_funcs f join pg_proc p on p.oid = f.oid
  where not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false)
$q$, 'every security definer function pins its search_path');

-- Visitors: read-only lookups, plus three writers that refuse a visitor themselves (checked below).
select set_eq($q$select name from sd_funcs where has_function_privilege('anon', oid, 'execute')$q$,
  array['accept_reply', 'can_post_as', 'current_handle', 'handle_status', 'is_moderator',
        'is_society_poster', 'record_download', 'review_team_request'],
  'visitors can execute only the expected security definer functions');

select set_eq($q$select name from sd_funcs where has_function_privilege('authenticated', oid, 'execute')$q$,
  array['accept_reply', 'am_suspended', 'can_post_as', 'current_handle', 'delete_my_account',
        'export_my_data', 'handle_status', 'is_admin', 'is_moderator', 'is_society_lead',
        'is_society_poster', 'lift_suspension', 'my_unused_media', 'promote_lounge_message',
        'record_download', 'register_push_token', 'resolve_report', 'review_team_request',
        'review_wiki_article', 'review_wiki_revision', 'suspend_member'],
  'members can execute only the expected security definer functions');

select set_eq($q$select name from sd_funcs
                 where not has_function_privilege('anon', oid, 'execute')
                   and not has_function_privilege('authenticated', oid, 'execute')$q$,
  array['award_badge', 'dtour_clear_demo', 'enqueue_event_reminders', 'hook_before_user_created',
        'media_references', 'notify', 'notify_mentions', 'notify_upvote', 'prune_kept_suspensions',
        'suspension_message', 'unused_media'],
  'internal helpers are closed to visitors and members');

select ok(has_function_privilege('supabase_auth_admin', 'public.hook_before_user_created(jsonb)', 'execute'),
  'the auth service can still run the sign-up hook');

-- ── The three writers visitors can reach refuse them, and write nothing ──
insert into public.threads (id, board_id, author_id, title, body)
overriding system value values (94201, '00000000-0000-4000-8000-000000000231', '00000000-0000-4000-8000-00000000e2e2', 'Catalog test thread', 'body');
insert into public.replies (id, thread_id, author_id, body)
overriding system value values (94211, 94201, '00000000-0000-4000-8000-00000000e2e1', 'catalog test answer');
insert into public.teams (id, owner_id, category, event_name, title)
overriding system value values (94221, '00000000-0000-4000-8000-00000000e2e2', 'hackathon', 'Test hackathon', 'Catalog test team');
insert into public.team_requests (team_id, user_id) values (94221, '00000000-0000-4000-8000-00000000e2e1');
insert into public.library_items (id, subject_code, kind, title, uploader_id)
overriding system value values (94231, (select code from public.subjects limit 1), 'notes', 'Catalog test notes', '00000000-0000-4000-8000-00000000e2e2');

select isnt(pg_temp.try_as('anon', null, 'select public.accept_reply(94201, 94211)'), 'ok',
  'a visitor cannot accept an answer');
select isnt(pg_temp.try_as('anon', null,
  $q$select public.review_team_request(94221, '00000000-0000-4000-8000-00000000e2e1', true, null)$q$), 'ok',
  'a visitor cannot accept a team request');
select isnt(pg_temp.try_as('anon', null, 'select public.record_download(94231)'), 'ok',
  'a visitor cannot record a download');
select ok((select accepted_reply_id is null from public.threads where id = 94201)
          and (select status = 'pending' from public.team_requests where team_id = 94221)
          and not exists (select 1 from public.team_members where team_id = 94221 and user_id = '00000000-0000-4000-8000-00000000e2e1')
          and not exists (select 1 from public.library_downloads where item_id = 94231),
  'and nothing was written');

-- A member who isn't the owner is refused too.
select isnt(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1', 'select public.accept_reply(94201, 94211)'), 'ok',
  'only the thread author can accept an answer');
select isnt(pg_temp.try_as('authenticated', '00000000-0000-4000-8000-00000000e2e1',
  $q$select public.review_team_request(94221, '00000000-0000-4000-8000-00000000e2e1', true, null)$q$), 'ok',
  'only the team owner can accept a request, not the student who asked');

select * from finish();
rollback;

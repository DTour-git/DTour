-- The feeds sort threads from every board by score and by time (20261017000059); both need an index,
-- or each home page load reads the whole table.
begin;
\ir 00_helpers.sql
select plan(2);

select has_index('public', 'threads', 'threads_score_created_at_idx', array['score', 'created_at'], 'threads by score, then time');
select has_index('public', 'threads', 'threads_created_at_idx', array['created_at'], 'threads by time');

select * from finish();
rollback;
